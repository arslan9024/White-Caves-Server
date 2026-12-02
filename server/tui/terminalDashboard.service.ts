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

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, '');

const padVisible = (s: string, width: number): string => {
  const visibleLen = stripAnsi(s).length;
  if (visibleLen >= width) return stripAnsi(s).slice(0, width);
  return s + ' '.repeat(width - visibleLen);
};

const formatTime = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '--:--:--' : d.toTimeString().slice(0, 8);
};

const colorStatus = (status: string): string => {
  if (['CONNECTED', 'ONLINE', 'ACTIVE', 'OK', 'INFO', 'COMPLETED'].includes(status)) {
    return `${ANSI.green}${status}${ANSI.reset}`;
  }
  if (['CONNECTING', 'PAUSED', 'WARN', 'DEGRADED'].includes(status)) {
    return `${ANSI.yellow}${status}${ANSI.reset}`;
  }
  return `${ANSI.red}${status}${ANSI.reset}`;
};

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
    const termWidth = Math.max(100, process.stdout.columns || 120);
    const colAWidth = 52;
    const colBWidth = Math.max(44, termWidth - colAWidth - 7);

    const colA: string[] = [
      `${ANSI.cyan}${ANSI.bold}COL A: ENGINE & CAMPAIGN CONTROLS${ANSI.reset}`,
      `WA: ${colorStatus(engine.whatsappSocket)} | DB: ${colorStatus(engine.prismaDb)}`,
      `Tunnel: ${colorStatus(engine.cloudflared)} | AI: ${colorStatus(engine.aiTokenGovernor)}`,
      `${ANSI.dim}${'─'.repeat(colAWidth)}${ANSI.reset}`,
      `${ANSI.bold}[1] ${part1.label}${ANSI.reset} [${colorStatus(part1.status)}]`,
      `    Total:${part1.total}  Queued:${part1.queued}  Sent:${part1.sent}  Deliv:${part1.delivered}`,
      `    Reply:${part1.replied}  Hot:${ANSI.cyan}${part1.hotLeads}${ANSI.reset}  Fail:${ANSI.red}${part1.failed}${ANSI.reset}  ${part1.msgPerMin}/min`,
      `${ANSI.bold}[6] ${part6.label}${ANSI.reset} [${colorStatus(part6.status)}]`,
      `    Total:${part6.total}  Queued:${part6.queued}  Sent:${part6.sent}  Deliv:${part6.delivered}`,
      `    Reply:${part6.replied}  Hot:${ANSI.cyan}${part6.hotLeads}${ANSI.reset}  Fail:${ANSI.red}${part6.failed}${ANSI.reset}  ${part6.msgPerMin}/min`,
      `${ANSI.dim}${'─'.repeat(colAWidth)}${ANSI.reset}`,
      `${ANSI.dim}Keys: [1] P1  [6] P6  [R] Retry  [C] Clear  [Q] Quit${ANSI.reset}`,
    ];

    const colB: string[] = [
      `${ANSI.red}${ANSI.bold}COL B: DEDUPLICATED ERRORS (${errors.length})${ANSI.reset}`,
      ...(errors.length === 0
        ? [`${ANSI.dim}  (no errors)${ANSI.reset}`]
        : errors.slice(-5).map(e =>
            `${ANSI.red}[x${e.count}]${ANSI.reset} ${ANSI.dim}${formatTime(e.latestTimestamp)}${ANSI.reset} ${ANSI.yellow}${e.errorCode}${ANSI.reset} (${e.campaignId}): ${e.normalizedMessage}`
          )),
      `${ANSI.cyan}${ANSI.bold}LIVE CAMPAIGN OUTPUT & RESULTS (${events.length}/15)${ANSI.reset}`,
      ...(events.length === 0
        ? [`${ANSI.dim}  (waiting for campaign events...)${ANSI.reset}`]
        : events.slice(-15).map(ev =>
            `${ANSI.dim}${formatTime(ev.timestamp)}${ANSI.reset} [${colorStatus(ev.level)}] ${ANSI.cyan}(${ev.campaignId})${ANSI.reset} ${ev.message}`
          )),
    ];

    const topBorder = `┌${'─'.repeat(colAWidth + 2)}┬${'─'.repeat(colBWidth + 2)}┐`;
    const bottomBorder = `└${'─'.repeat(colAWidth + 2)}┴${'─'.repeat(colBWidth + 2)}┘`;
    const rows = Math.max(colA.length, colB.length);
    const lines: string[] = ['\x1b[2J\x1b[H', topBorder];

    for (let i = 0; i < rows; i++) {
      const left = padVisible(colA[i] || '', colAWidth);
      const right = padVisible(colB[i] || '', colBWidth);
      lines.push(`│ ${left} │ ${right} │`);
    }
    lines.push(bottomBorder);
    process.stdout.write(lines.join('\n') + '\n');
  }
}

export const terminalDashboard = new TerminalDashboardService();
