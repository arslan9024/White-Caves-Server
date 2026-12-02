/**
 * terminalDashboard.service.ts — OOP Service (AEG-046)
 *
 * 2-column flicker-free ANSI/box-drawing Terminal Dashboard for `npm run dev`.
 * - Col A: Engine health, Campaign 1 (DH2 Part 1), Campaign 2 (DH2 Part 6), Hotkeys
 * - Col B: Top = Deduplicated Errors ([xN]), Bottom = Live Clean Event Output (latest 15)
 * - Intercepts unstructured console.log/console.error noise into logs/server-dev.log
 * - Falls back to structured JSON lines when process.stdout.isTTY is false.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  createInitialTuiState,
  reduceCleanEvent,
  reduceDeduplicatedError,
  updateCampaignStats,
  type TuiCampaignStats,
  type TuiDashboardState,
  type TuiEngineHealth,
} from './tuiStatsReducer.fp.js';

export interface TerminalDashboardOptions {
  logFilePath?: string;
  onTogglePart1?: () => void;
  onTogglePart6?: () => void;
  onRetryFailed?: () => void;
  onShutdown?: () => void;
}

export class TerminalDashboardService {
  private state: TuiDashboardState = createInitialTuiState();
  private started = false;
  private renderTimer: NodeJS.Timeout | null = null;
  private logFilePath = path.resolve(process.cwd(), 'logs', 'server-dev.log');
  private options: TerminalDashboardOptions = {};
  private origConsoleLog: typeof console.log | null = null;
  private origConsoleError: typeof console.error | null = null;

  start(options: TerminalDashboardOptions = {}): void {
    if (this.started) return;
    this.started = true;
    this.options = options;
    if (options.logFilePath) this.logFilePath = options.logFilePath;

    this.interceptConsoleNoise();
    if (process.stdout.isTTY && process.stdin.isTTY) {
      this.setupHotkeys();
    }
    this.render();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    if (this.renderTimer) {
      clearTimeout(this.renderTimer);
      this.renderTimer = null;
    }
    this.restoreConsole();
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(false);
    }
  }

  updateEngineHealth(patch: Partial<TuiEngineHealth>): void {
    this.state = { ...this.state, engine: { ...this.state.engine, ...patch } };
    this.scheduleRender();
  }

  updatePart1(patch: Partial<TuiCampaignStats>): void {
    this.state = { ...this.state, part1: updateCampaignStats(this.state.part1, patch) };
    this.scheduleRender();
  }

  updatePart6(patch: Partial<TuiCampaignStats>): void {
    this.state = { ...this.state, part6: updateCampaignStats(this.state.part6, patch) };
    this.scheduleRender();
  }

  recordError(errorCode: string, campaignId: string, message: string): void {
    this.state = {
      ...this.state,
      errors: reduceDeduplicatedError(this.state.errors, { errorCode, campaignId, message }),
    };
    if (!process.stdout.isTTY) {
      process.stdout.write(JSON.stringify({ type: 'error', errorCode, campaignId, message, ts: new Date().toISOString() }) + '\n');
      return;
    }
    this.scheduleRender();
  }

  recordEvent(campaignId: string, level: 'INFO' | 'WARN' | 'ERROR', message: string): void {
    this.state = {
      ...this.state,
      events: reduceCleanEvent(this.state.events, { campaignId, level, message }),
    };
    if (!process.stdout.isTTY) {
      process.stdout.write(JSON.stringify({ type: 'event', campaignId, level, message, ts: new Date().toISOString() }) + '\n');
      return;
    }
    this.scheduleRender();
  }

  clearErrors(): void {
    this.state = { ...this.state, errors: [] };
    this.scheduleRender();
  }

  getState(): TuiDashboardState {
    return this.state;
  }

  private interceptConsoleNoise(): void {
    if (this.origConsoleLog) return;
    this.origConsoleLog = console.log;
    this.origConsoleError = console.error;
    const writeTrace = (level: string, args: unknown[]) => {
      try {
        fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
        const line = `[${new Date().toISOString()}] [${level}] ${args.map(a => String(a)).join(' ')}\n`;
        fs.appendFileSync(this.logFilePath, line, 'utf8');
      } catch {
        // Ignore file write errors
      }
    };
    console.log = (...args: unknown[]) => writeTrace('INFO', args);
    console.error = (...args: unknown[]) => writeTrace('ERROR', args);
  }

  private restoreConsole(): void {
    if (this.origConsoleLog) console.log = this.origConsoleLog;
    if (this.origConsoleError) console.error = this.origConsoleError;
    this.origConsoleLog = null;
    this.origConsoleError = null;
  }

  private setupHotkeys(): void {
    readline.emitKeypressEvents(process.stdin);
    if (typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(true);
    }
    process.stdin.on('keypress', (_str, key: { name?: string; ctrl?: boolean }) => {
      if (key?.ctrl && key.name === 'c') {
        this.options.onShutdown?.();
        return;
      }
      const k = (key?.name || '').toLowerCase();
      if (k === '1') this.options.onTogglePart1?.();
      else if (k === '6') this.options.onTogglePart6?.();
      else if (k === 'r') this.options.onRetryFailed?.();
      else if (k === 'c') this.clearErrors();
      else if (k === 'q') this.options.onShutdown?.();
    });
  }

  private scheduleRender(): void {
    if (!this.started || !process.stdout.isTTY || this.renderTimer) return;
    this.renderTimer = setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 100);
  }

  render(): void {
    if (!process.stdout.isTTY) return;
    const { engine, part1, part6, errors, events } = this.state;
    const colA: string[] = [
      '=== COL A: ENGINE & CAMPAIGNS ===',
      `WA: ${engine.whatsappSocket} | DB: ${engine.prismaDb}`,
      `Tunnel: ${engine.cloudflared} | AI: ${engine.aiTokenGovernor}`,
      '---------------------------------',
      `[1] ${part1.label} [${part1.status}]`,
      `    T:${part1.total} Q:${part1.queued} S:${part1.sent} D:${part1.delivered}`,
      `    R:${part1.replied} Hot:${part1.hotLeads} F:${part1.failed} (${part1.msgPerMin}/m)`,
      `[6] ${part6.label} [${part6.status}]`,
      `    T:${part6.total} Q:${part6.queued} S:${part6.sent} D:${part6.delivered}`,
      `    R:${part6.replied} Hot:${part6.hotLeads} F:${part6.failed} (${part6.msgPerMin}/m)`,
      '---------------------------------',
      'Keys: [1] P1 [6] P6 [R] Retry [C] Clear [Q] Quit',
    ];

    const colB: string[] = [
      '=== COL B: DEDUPLICATED ERRORS ===',
      ...(errors.length === 0
        ? ['(none)']
        : errors.slice(-5).map(e => `[x${e.count}] ${e.errorCode} (${e.campaignId}): ${e.normalizedMessage}`)),
      '=== LIVE CLEAN EVENT OUTPUT ===',
      ...(events.length === 0
        ? ['(waiting for events...)']
        : events.slice(-15).map(ev => `[${ev.level}] (${ev.campaignId}) ${ev.message}`)),
    ];

    const rows = Math.max(colA.length, colB.length);
    const lines: string[] = ['\x1b[2J\x1b[H'];
    for (let i = 0; i < rows; i++) {
      const left = (colA[i] || '').padEnd(50, ' ').slice(0, 50);
      const right = colB[i] || '';
      lines.push(`${left} | ${right}`);
    }
    process.stdout.write(lines.join('\n') + '\n');
  }
}

export const terminalDashboard = new TerminalDashboardService();
