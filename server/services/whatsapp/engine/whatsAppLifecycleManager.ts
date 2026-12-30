import fs from 'node:fs';
import { WHATSAPP_LIFECYCLE_SETTLE_MS } from './whatsAppLifecycleManager.constants.js';
import path from 'node:path';
import type { WhatsAppEngineCore } from './whatsAppEngineCore.js';
import type { WhatsAppEngineConfig, WhatsAppEngineStatus } from './whatsAppEngineTypes.js';
import {
  acquireSessionWriterLock,
  sanitizeSessionLocks,
} from './localAuthLockSanitizer.js';
import {
  isSovereignMasterPhone,
  isValidSessionId,
  maskSessionIdForLog,
  normalizePhoneDigits,
} from '../sessionIdCodec.fp.js';
import {
  attachFastWaWebInterception,
  probeWaWebMountWithFallback,
  type PuppeteerPageLike,
} from '../FleetBrowserLauncher.js';
import { buildHardenedPuppeteerOptions } from '../lifecycle/puppeteerLaunchConfig.fp.js';
import {
  MASTER_SESSION_KEY,
  simHydrationQueueService,
} from '../lifecycle/simHydrationQueue.service.js';
import { resolveWhatsAppTransport } from '../adapters/resolveWhatsAppTransport.fp.js';
import { BaileysSupervisor } from '../adapters/BaileysSupervisor.js';

const canaryBaileysSupervisor = new BaileysSupervisor();

export interface WhatsAppInitOptions {
  clientId: string;
  sessionPath: string;
  headless: boolean;
  autoRestart: boolean;
  maxReconnectAttempts: number;
  reconnectDelay: number;
}

const WINDOWS_BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const LINUX_BROWSER_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

/**
 * Resolve a usable Chrome/Chromium/Edge binary when Puppeteer download is skipped.
 */
export function resolvePuppeteerExecutablePath(): string | undefined {
  const configured = (process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_BIN || '').trim();
  if (configured && fs.existsSync(configured)) {
    return configured;
  }

  const candidates =
    process.platform === 'win32'
      ? WINDOWS_BROWSER_CANDIDATES
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : LINUX_BROWSER_CANDIDATES;

  return candidates.find((candidate: any) => fs.existsSync(candidate));
}

/**
 * Initialize WhatsApp connection using whatsapp-web.js LocalAuth.
 */
export async function initializeWhatsAppClient(
  _engine: WhatsAppEngineCore,
  config: Omit<Required<WhatsAppEngineConfig>, 'pairWithPhoneNumber'> &
    Pick<WhatsAppEngineConfig, 'pairWithPhoneNumber'>,
  setStatus: (status: WhatsAppEngineStatus) => void,
  setupListeners: (client: any) => void,
  onClientCreated?: (client: any) => void
): Promise<any> {
  const maskedClientId = maskSessionIdForLog(config.clientId);
  if (!isValidSessionId(config.clientId)) {
    throw new Error(`[WhatsAppEngine:${maskedClientId}] Invalid session ID — refusing to spawn Puppeteer`);
  }
  setStatus('AUTHENTICATING' as WhatsAppEngineStatus);
  console.log(`[WhatsAppEngine] Initializing WhatsApp LocalAuth client for ${maskedClientId}...`);
  console.log(`[WhatsAppEngine] Session path: ${config.sessionPath}`);

  const isMaster =
    isSovereignMasterPhone(config.clientId) ||
    config.clientId === MASTER_SESSION_KEY;
  const queuePhoneDigits = isMaster
    ? MASTER_SESSION_KEY
    : (normalizePhoneDigits(config.clientId) ?? config.clientId);

  const transportResolution = resolveWhatsAppTransport(process.env.WA_TRANSPORT);
  const canarySimId = (process.env.WA_BAILEYS_CANARY_SIM || '').trim();
  const useBaileys =
    transportResolution.transport === 'BAILEYS' &&
    (canarySimId.length === 0 ||
      (!isMaster && (config.clientId === canarySimId || queuePhoneDigits === canarySimId)));

  if (useBaileys) {
    console.log(
      `[WhatsAppEngine:${maskedClientId}] Routing SIM to BaileysSupervisor (WA_TRANSPORT=BAILEYS)`
    );
    canaryBaileysSupervisor.onStatusChange(config.clientId, (status) => {
      if (status === 'READY') {
        setStatus('READY' as WhatsAppEngineStatus);
      } else if (status === 'DISCONNECTED' || status === 'NEEDS_PAIRING') {
        setStatus('DISCONNECTED' as WhatsAppEngineStatus);
      }
    });
    await canaryBaileysSupervisor.initialize(config.clientId);
    const clientFacade = {
      sendMessage: (jid: string, text: string) =>
        canaryBaileysSupervisor.sendMessage(config.clientId, jid, text),
      requestPairingCode: (phone: string) =>
        canaryBaileysSupervisor.requestPairingCode(config.clientId, phone),
      destroy: () => canaryBaileysSupervisor.disconnect(config.clientId),
    };
    onClientCreated?.(clientFacade);
    if (canaryBaileysSupervisor.getHealth(config.clientId).status === 'READY') {
      setStatus('READY' as WhatsAppEngineStatus);
    }
    return clientFacade;
  }

  const wwjs = await import('whatsapp-web.js');
  const { Client, LocalAuth } = wwjs.default ?? wwjs;

  if (!fs.existsSync(config.sessionPath)) {
    fs.mkdirSync(config.sessionPath, { recursive: true });
  }

  // Enforce single-writer PID lock before touching Chromium locks or launching Puppeteer
  const sessionDir = path.join(config.sessionPath, `session-${config.clientId}`);
  acquireSessionWriterLock(sessionDir);

  // Clear stale Chromium SingletonLock/Cookie/Socket files before launch
  if (fs.existsSync(sessionDir)) {
    const lockResults = sanitizeSessionLocks(sessionDir);
    const cleaned = lockResults.filter((r: any) => r.deleted);
    if (cleaned.length > 0) {
      console.log(
        `[WhatsAppEngine:${maskedClientId}] Cleaned stale lock files: ${cleaned.map((c: any) => c.file).join(', ')}`
      );
    }
    const activeLocks = lockResults.filter((r: any) => r.existed && !r.deleted && r.error);
    if (activeLocks.length > 0) {
      console.warn(
        `[WhatsAppEngine:${maskedClientId}] Active Chromium lock detected (${activeLocks.map((l: any) => l.file).join(', ')}), waiting 750ms before retry...`
      );
      await new Promise((resolve: any) => setTimeout(resolve, WHATSAPP_LIFECYCLE_SETTLE_MS));
      sanitizeSessionLocks(sessionDir);
    }
  }

  const executablePath = resolvePuppeteerExecutablePath();
  const customWaWebVersionUrl = (process.env.LINDA_WA_WEB_VERSION_URL || '').trim();
  const hardenedPuppeteer = buildHardenedPuppeteerOptions({
    executablePath,
    headless: config.headless,
  });
  const extraArgs = [
    '--disable-accelerated-2d-canvas',
    '--disable-software-rasterizer',
    '--disable-infobars',
    ...(process.platform !== 'win32' ? ['--no-zygote'] : []),
    '--disable-extensions',
    '--disable-breakpad',
    '--password-store=basic',
    '--use-mock-keychain',
    '--js-flags=--max-old-space-size=256',
    '--disable-blink-features=AutomationControlled',
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clientOptions: Record<string, any> = {
    authStrategy: new LocalAuth({
      clientId: config.clientId,
      dataPath: config.sessionPath,
    }),
    puppeteer: {
      ...hardenedPuppeteer,
      defaultViewport: { width: 1280, height: 800 },
      // Disable Puppeteer's built-in SIGINT/SIGTERM taskkill handlers so graceful
      // client.destroy() flushes Chromium IndexedDB/LocalStorage auth tokens cleanly.
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      args: Array.from(new Set([...hardenedPuppeteer.args, ...extraArgs])),
    },
    bypassCSP: true,
    userAgent:
      process.env.LINDA_USER_AGENT ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    authTimeoutMs: 120_000,
    restartOnAuthFail: false,
    takeoverOnConflict: true,
    ...(config.pairWithPhoneNumber ? { pairWithPhoneNumber: config.pairWithPhoneNumber } : {}),
  };

  if (customWaWebVersionUrl) {
    clientOptions.webVersionCache = {
      type: 'remote',
      remotePath: customWaWebVersionUrl,
    };
  } else {
    clientOptions.webVersionCache = {
      type: 'local',
    };
  }

  const client = new Client(clientOptions);
  onClientCreated?.(client);
  setupListeners(client);

  console.log(`[WhatsAppEngine:${maskedClientId}] Enqueueing client.initialize() (isMaster=${isMaster}, queuePhoneDigits=${maskSessionIdForLog(queuePhoneDigits)})`);
  await simHydrationQueueService.enqueue(queuePhoneDigits, isMaster ? 0 : 1, async () => {
    console.log(`[WhatsAppEngine:${maskedClientId}] Starting client.initialize()...`);
    await client.initialize();
    console.log(`[WhatsAppEngine:${maskedClientId}] client.initialize() resolved!`);
    if (isMaster) {
      simHydrationQueueService.markMasterReady();
    }
  });

  // Wire fast WA Web interception and mount probe with SW-unregister fallback
  if (client.pupPage) {
    const page = client.pupPage as unknown as PuppeteerPageLike;
    try {
      await attachFastWaWebInterception(page);
      await probeWaWebMountWithFallback(page);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[WhatsAppEngine:${maskedClientId}] WA Web mount probe warning: ${msg}`);
    }
  }

  // Attach Puppeteer page crash & browser disconnect listeners for immediate fault visibility
  client.pupPage?.on?.('crash', () => {
    console.error(`[WhatsAppEngine:${maskedClientId}] Puppeteer page crashed — triggering disconnected`);
    client.emit?.('disconnected', 'PUPPETEER_PAGE_CRASH');
  });
  client.pupBrowser?.on?.('disconnected', () => {
    console.warn(`[WhatsAppEngine:${maskedClientId}] Puppeteer browser disconnected`);
  });

  return client;
}

/**
 * Calculate reconnect back-off delay capped at 5 minutes with ±25% jitter
 * to prevent thundering-herd reconnects across the 10-SIM fleet.
 */
export function calculateReconnectDelay(baseDelay: number, attempt: number): number {
  const exponential = Math.min(baseDelay * Math.pow(2, attempt - 1), 300_000);
  const jitterFactor = 0.75 + Math.random() * 0.5; // [0.75, 1.25]
  return Math.round(exponential * jitterFactor);
}
