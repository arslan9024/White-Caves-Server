/**
 * Stateful OOP Teardown-First WhatsApp Pairing Service (AEG-046).
 * Guarantees prior QR pollers, timers, event listeners, and Chromium processes
 * are torn down before any new QR or 8-digit pairing code handshake.
 *
 * Fleet `whatsapp-web.js` Invariants:
 * 1. Web Version Pinning: `webVersionCache` (`WA_WEB_VERSION_URL` remote or `local`)
 *    prevents sudden breakage on Meta WhatsApp Web updates.
 * 2. Pre-Flight Validation: `validateWhatsAppRecipient` (`getNumberId` / `isRegisteredUser`)
 *    runs in `whatsAppOutboundCore.ts` before cold outreach to protect SIM reputation.
 * 3. Delivery & Read Telemetry: `message_ack` is wired in `LindaMultiSimPoolService.ts`.
 * 4. Horizontal Scaling: Currently `LocalAuth` (1 Chromium/SIM). For multi-host fleet
 *    scaling, migrate `authStrategy` to `RemoteAuth` backed by Redis/S3/DB.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { createScopedAbortError } from '../whatsapp/abortReason.fp';
import pkg from 'whatsapp-web.js';
import type { Client as WhatsAppClient } from 'whatsapp-web.js';

const { Client, LocalAuth } = pkg;
import {
  buildCleanChromiumArgs,
  formatPairingCodeDisplay,
  isStaleLockFile,
  normalizePairingPhone,
} from './pairingTeardown.fp.js';

const execAsync = promisify(exec);
const DESTROY_TIMEOUT_MS = 5_000;
const QR_TTL_MS = 20_000;
const PAIRING_CODE_COOLDOWN_MS = 60_000;

export interface PairingSocketEmitter {
  emit: (event: string, payload: Record<string, unknown>) => void;
}

export class WhatsAppPairingService {
  private readonly activeAbortControllers = new Map<string, AbortController>();
  private readonly inFlightMutex = new Map<string, Promise<void>>();
  private readonly qrTimers = new Map<string, NodeJS.Timeout>();
  private readonly activeClients = new Map<string, WhatsAppClient>();
  private readonly cachedQr = new Map<string, string>();
  private readonly cachedPairingCode = new Map<string, string>();
  private readonly pairingCooldowns = new Map<string, number>();
  private socketEmitter: PairingSocketEmitter | null = null;

  public setSocketEmitter(emitter: PairingSocketEmitter): void {
    this.socketEmitter = emitter;
  }

  private emitSocket(event: string, payload: Record<string, unknown>): void {
    try {
      this.socketEmitter?.emit(event, payload);
    } catch {
      // Non-fatal if socket emitter is not attached yet
    }
  }

  private getSessionId(normalizedPhone: string): string {
    return `session-${normalizedPhone}`;
  }

  private getUserDataDir(phoneDigits: string): string {
    return path.resolve(process.cwd(), '.wwebjs_auth', `session-${phoneDigits}`);
  }

  private async runWithMutex<T>(phone: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.inFlightMutex.get(phone) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.inFlightMutex.set(phone, next);
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.inFlightMutex.get(phone) === next) {
        this.inFlightMutex.delete(phone);
      }
    }
  }

  private async killOrphanedChromium(userDataDir: string): Promise<void> {
    try {
      if (process.platform === 'win32') {
        const escaped = userDataDir.replace(/'/g, "''");
        await execAsync(
          `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='chrome.exe' OR Name='chromium.exe'\\" | Where-Object { $_.CommandLine -like '*${escaped}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`,
        ).catch(() => undefined);
      } else {
        await execAsync(`pkill -f "${userDataDir}"`).catch(() => undefined);
      }
    } catch {
      // Best-effort orphan cleanup
    }
  }

  private async unlinkStaleLockFiles(userDataDir: string): Promise<void> {
    try {
      const entries = await fs.readdir(userDataDir).catch(() => [] as string[]);
      await Promise.all(
        entries
          .filter((name) => isStaleLockFile(name))
          .map((name) => fs.unlink(path.join(userDataDir, name)).catch(() => undefined)),
      );
    } catch {
      // Directory may not exist yet
    }
  }

  private async snapshotAuthBackup(phoneDigits: string): Promise<void> {
    try {
      const src = this.getUserDataDir(phoneDigits);
      const dest = path.resolve(process.cwd(), '.wwebjs_auth_backups', `${phoneDigits}-${Date.now()}`);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.cp(src, dest, { recursive: true, force: true }).catch(() => undefined);
    } catch {
      // Non-fatal backup
    }
  }

  public async teardownPreviousPairing(rawPhone: string): Promise<void> {
    const phone = normalizePairingPhone(rawPhone);
    const sessionId = this.getSessionId(phone);
    const userDataDir = this.getUserDataDir(phone);

    const prevController = this.activeAbortControllers.get(phone);
    if (prevController && !prevController.signal.aborted) {
      prevController.abort(createScopedAbortError('SUPERSEDED_BY_NEW_PAIRING', sessionId));
    }
    this.activeAbortControllers.delete(phone);

    const prevTimer = this.qrTimers.get(phone);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.qrTimers.delete(phone);
    }

    const existingClient = this.activeClients.get(phone);
    if (existingClient) {
      for (const evt of ['qr', 'authenticated', 'ready', 'auth_failure', 'disconnected']) {
        existingClient.removeAllListeners(evt);
      }
      await Promise.race([
        existingClient.destroy().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, DESTROY_TIMEOUT_MS)),
      ]);
      this.activeClients.delete(phone);
    }

    await this.killOrphanedChromium(userDataDir);
    await this.unlinkStaleLockFiles(userDataDir);

    this.cachedQr.delete(phone);
    this.cachedPairingCode.delete(phone);
    this.emitSocket('linda:pairing-reset', { phone });
  }

  private createFreshClient(phoneDigits: string, userDataDir: string): WhatsAppClient {
    const customWaWebVersionUrl = process.env.WA_WEB_VERSION_URL?.trim();
    return new Client({
      authStrategy: new LocalAuth({ clientId: phoneDigits, dataPath: path.dirname(userDataDir) }),
      webVersionCache: customWaWebVersionUrl
        ? { type: 'remote', remotePath: customWaWebVersionUrl }
        : { type: 'local' },
      puppeteer: {
        headless: true,
        args: buildCleanChromiumArgs(userDataDir),
      },
    });
  }

  public async startFreshQrSession(rawPhone: string): Promise<{ sessionId: string; phone: string; status: string }> {
    const phone = normalizePairingPhone(rawPhone);
    return this.runWithMutex(phone, async () => {
      await this.teardownPreviousPairing(phone);
      const sessionId = this.getSessionId(phone);
      const userDataDir = this.getUserDataDir(phone);
      const controller = new AbortController();
      this.activeAbortControllers.set(phone, controller);

      const client = this.createFreshClient(phone, userDataDir);
      this.activeClients.set(phone, client);

      client.on('qr', (qr: string) => {
        if (controller.signal.aborted) return;
        this.cachedQr.set(phone, qr);
        this.emitSocket('linda:qr', {
          sessionId,
          phone,
          qr,
          generatedAt: Date.now(),
          ttlMs: QR_TTL_MS,
        });
      });

      client.on('authenticated', () => {
        void this.snapshotAuthBackup(phone);
      });

      client.on('ready', () => {
        this.cachedQr.delete(phone);
        void this.snapshotAuthBackup(phone);
        this.emitSocket('linda:session-ready', { sessionId, phone, engineStatus: 'READY' });
      });

      void client.initialize().catch(() => undefined);
      return { sessionId, phone, status: 'INITIALIZING_QR' };
    });
  }

  private async extractPairingCodeViaDom(client: WhatsAppClient, phoneDigits: string): Promise<string> {
    const page = (client as unknown as { pupPage?: {
      evaluateOnNewDocument: (fn: () => void) => Promise<void>;
      click: (sel: string) => Promise<void>;
      waitForSelector: (sel: string, opts?: { timeout?: number }) => Promise<unknown>;
      type: (sel: string, text: string) => Promise<void>;
      $: (sel: string) => Promise<{ evaluate: <R>(fn: (el: Element) => R) => Promise<R> } | null>;
    } }).pupPage;

    if (!page) {
      throw new Error('Puppeteer page unavailable for DOM pairing fallback');
    }

    const linkBtn = '[data-testid="link-device-phone-number-entry-link"]';
    await page.waitForSelector(linkBtn, { timeout: 15_000 });
    await page.click(linkBtn);

    const inputSel = 'input[aria-label*="phone" i], input[type="text"]';
    await page.waitForSelector(inputSel, { timeout: 10_000 });
    await page.type(inputSel, phoneDigits);

    const codeSel = '[data-link-code]';
    await page.waitForSelector(codeSel, { timeout: 15_000 });
    const codeHandle = await page.$(codeSel).catch(() => null);
    const rawCode = codeHandle
      ? await codeHandle.evaluate((el: Element) => el.getAttribute('data-link-code') || el.textContent || '').catch(() => '')
      : '';
    return formatPairingCodeDisplay(rawCode);
  }

  public async requestFreshPairingCode(rawPhone: string): Promise<{ pairingCode: string; phone: string }> {
    const phone = normalizePairingPhone(rawPhone);
    const cooldownUntil = this.pairingCooldowns.get(phone) ?? 0;
    if (Date.now() < cooldownUntil) {
      const waitSec = Math.ceil((cooldownUntil - Date.now()) / 1000);
      throw new Error(`Pairing code cooldown active. Try again in ${waitSec}s.`);
    }

    return this.runWithMutex(phone, async () => {
      await this.teardownPreviousPairing(phone);
      const sessionId = this.getSessionId(phone);
      const userDataDir = this.getUserDataDir(phone);
      const controller = new AbortController();
      this.activeAbortControllers.set(phone, controller);

      const client = this.createFreshClient(phone, userDataDir);
      this.activeClients.set(phone, client);

      client.on('authenticated', () => void this.snapshotAuthBackup(phone));
      client.on('ready', () => {
        this.cachedPairingCode.delete(phone);
        void this.snapshotAuthBackup(phone);
        this.emitSocket('linda:session-ready', { sessionId, phone, engineStatus: 'READY' });
      });

      const firstQrPromise = new Promise<void>((resolve, reject) => {
        const onAbort = () => reject(new Error('SUPERSEDED_BY_NEW_PAIRING'));
        controller.signal.addEventListener('abort', onAbort, { once: true });
        client.once('qr', () => {
          controller.signal.removeEventListener('abort', onAbort);
          resolve();
        });
      });

      void client.initialize().catch(() => undefined);
      await firstQrPromise;

      const pupPage = (client as unknown as { pupPage?: { evaluateOnNewDocument: (fn: () => void) => Promise<void> } }).pupPage;
      if (pupPage) {
        await pupPage.evaluateOnNewDocument(() => {
          const w = window as unknown as Record<string, unknown>;
          if (typeof w.onCodeReceivedEvent !== 'function') {
            w.onCodeReceivedEvent = () => undefined;
          }
        }).catch(() => undefined);
      }

      let rawCode: string;
      try {
        rawCode = await (client as unknown as { requestPairingCode: (p: string) => Promise<string> }).requestPairingCode(phone);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('window.require is not a function') || msg.includes('window.onCodeReceivedEvent')) {
          rawCode = await this.extractPairingCodeViaDom(client, phone);
        } else {
          throw err;
        }
      }

      const formatted = formatPairingCodeDisplay(rawCode);
      this.cachedPairingCode.set(phone, formatted);
      this.pairingCooldowns.set(phone, Date.now() + PAIRING_CODE_COOLDOWN_MS);
      return { pairingCode: formatted, phone };
    });
  }

  /**
   * Returns active cached QR / pairing codes per phoneDigits so newly connected
   * Socket.io clients receive the active pairing state immediately on room join.
   */
  public getReplayCache(): Array<{ phoneDigits: string; sessionId: string; phone: string; qr?: string; pairingCode?: string }> {
    const phones = new Set<string>([
      ...this.cachedQr.keys(),
      ...this.cachedPairingCode.keys(),
    ]);
    const entries: Array<{ phoneDigits: string; sessionId: string; phone: string; qr?: string; pairingCode?: string }> = [];
    for (const phone of phones) {
      entries.push({
        phoneDigits: phone,
        sessionId: this.getSessionId(phone),
        phone,
        qr: this.cachedQr.get(phone),
        pairingCode: this.cachedPairingCode.get(phone),
      });
    }
    return entries;
  }
}

export const whatsappPairingService = new WhatsAppPairingService();
