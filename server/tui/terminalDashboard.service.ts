/**
 * terminalDashboard.service.ts — OOP Service (AEG-046)
 *
 * High-visibility 2-column ANSI/box-drawing Terminal Dashboard for `npm run dev`.
 * - Top Bar: Nodemon / Server / WA / DB / Tunnel / AI health
 * - Col A (Left): Interactive Terminal Inputs & Controls + DH2 Part 1 & Part 6 Funnels
 * - Col B (Right): Deduplicated Errors ([xN]) + Live Clean Output (latest 15)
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

const renderProgressBar = (sent: number, total: number, width = 16): string => {
  const pct = total > 0 ? Math.min(1, sent / total) : 0;
  const filled = Math.round(pct * width);
  return `[${ANSI.green}${'█'.repeat(filled)}${ANSI.dim}${'░'.repeat(width - filled)}${ANSI.reset}] ${Math.round(pct * 100)}%`;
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
    const termWidth = Math.max(106, process.stdout.columns || 124);
    const colAWidth = 50;
    const colBWidth = Math.max(48, termWidth - colAWidth - 7);
    const totalInnerWidth = colAWidth + colBWidth + 3;

    const headerLine = `${ANSI.cyan}${ANSI.bold}WHITE CAVES AEGIS V6.0 DEV TERMINAL${ANSI.reset} | WA:${colorStatus(engine.whatsappSocket)} | DB:${colorStatus(engine.prismaDb)} | Tunnel:${colorStatus(engine.cloudflared)} | AI:${colorStatus(engine.aiTokenGovernor)}`;

    const colA: string[] = [
      `${ANSI.yellow}${ANSI.bold}INPUTS & TERMINAL CONTROLS${ANSI.reset}`,
      `  ${ANSI.bold}[1]${ANSI.reset} Pause/Resume DH2 Part 1`,
      `  ${ANSI.bold}[6]${ANSI.reset} Pause/Resume DH2 Part 6 (Imran)`,
      `  ${ANSI.bold}[R]${ANSI.reset} Retry Failed Leads   ${ANSI.bold}[C]${ANSI.reset} Clear Errors`,
      `  ${ANSI.bold}[Q]${ANSI.reset} Graceful Shutdown`,
      `${ANSI.dim}${'─'.repeat(colAWidth)}${ANSI.reset}`,
      `${ANSI.bold}CAMPAIGN 1: ${part1.label}${ANSI.reset} [${colorStatus(part1.status)}]`,
      `  ${renderProgressBar(part1.sent, part1.total)}`,
      `  Total:${part1.total}  Queued:${part1.queued}  Sent:${part1.sent}  Deliv:${part1.delivered}`,
      `  Reply:${part1.replied}  Hot:${ANSI.cyan}${part1.hotLeads}${ANSI.reset}  Fail:${ANSI.red}${part1.failed}${ANSI.reset}  (${part1.msgPerMin}/m)`,
      `${ANSI.dim}${'─'.repeat(colAWidth)}${ANSI.reset}`,
      `${ANSI.bold}CAMPAIGN 2: ${part6.label}${ANSI.reset} [${colorStatus(part6.status)}]`,
      `  ${renderProgressBar(part6.sent, part6.total)}`,
      `  Total:${part6.total}  Queued:${part6.queued}  Sent:${part6.sent}  Deliv:${part6.delivered}`,
      `  Reply:${part6.replied}  Hot:${ANSI.cyan}${part6.hotLeads}${ANSI.reset}  Fail:${ANSI.red}${part6.failed}${ANSI.reset}  (${part6.msgPerMin}/m)`,
    ];

    const colB: string[] = [
      `${ANSI.red}${ANSI.bold}OUTPUT: DEDUPLICATED ERRORS (${errors.length})${ANSI.reset}`,
      ...(errors.length === 0
        ? [`${ANSI.dim}  (no active errors)${ANSI.reset}`]
        : errors.slice(-5).map(e =>
            `${ANSI.red}[x${e.count}]${ANSI.reset} ${ANSI.dim}${formatTime(e.latestTimestamp)}${ANSI.reset} ${ANSI.yellow}${e.errorCode}${ANSI.reset} (${e.campaignId}): ${e.normalizedMessage}`
          )),
      `${ANSI.dim}${'─'.repeat(colBWidth)}${ANSI.reset}`,
      `${ANSI.cyan}${ANSI.bold}OUTPUT: LIVE LINDA & NODEMON EVENTS (${events.length}/15)${ANSI.reset}`,
      ...(events.length === 0
        ? [`${ANSI.dim}  (waiting for live campaign & nodemon events...)${ANSI.reset}`]
        : events.slice(-15).map(ev =>
            `${ANSI.dim}${formatTime(ev.timestamp)}${ANSI.reset} [${colorStatus(ev.level)}] ${ANSI.cyan}(${ev.campaignId})${ANSI.reset} ${ev.message}`
          )),
    ];

    const topBorder = `┌${'─'.repeat(totalInnerWidth + 2)}┐`;
    const midBorder = `├${'─'.repeat(colAWidth + 2)}┬${'─'.repeat(colBWidth + 2)}┤`;
    const bottomBorder = `└${'─'.repeat(colAWidth + 2)}┴${'─'.repeat(colBWidth + 2)}┘`;
    const rows = Math.max(colA.length, colB.length);
    const lines: string[] = [
      '\x1b[2J\x1b[H',
      topBorder,
      `│ ${padVisible(headerLine, totalInnerWidth)} │`,
      midBorder,
    ];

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
