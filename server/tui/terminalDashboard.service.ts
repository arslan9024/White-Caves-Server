/**
 * terminalDashboard.service.ts — OOP Service (AEG-046)
 *
 * 3-Zone Zero-Flicker Terminal Dashboard for `npm run dev`:
 * - Top Bar: Server Port, Uptime, WA Socket, Prisma DB, Cloudflared, AI Governor
 * - Zone 1 (Left): Inputs & Terminal Controls + Interactive Command Bar
 * - Zone 2 (Middle): Campaign 1 (DH2 Part 1) & Campaign 2 (DH2 Part 6 / Imran) Funnels
 * - Zone 3 (Right): Deduplicated Errors ([xN]) + Live Clean Event Output (latest 15)
 * - Uses Alternate Screen Buffer (\x1b[?1049h) + frame diffing to eliminate duplicate prints.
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

const renderBar = (sent: number, total: number, width = 14): string => {
  const pct = total > 0 ? Math.min(1, sent / total) : 0;
  const filled = Math.round(pct * width);
  return `[${ANSI.green}${'█'.repeat(filled)}${ANSI.dim}${'░'.repeat(width - filled)}${ANSI.reset}] ${Math.round(pct * 100)}%`;
};

export class TerminalDashboardService {
  private state: TuiDashboardState = createInitialTuiState();
  private started = false;
  private startedAt = Date.now();
  private renderTimer: NodeJS.Timeout | null = null;
  private lastFrame = '';
  private commandBuffer = '';
  private logFilePath = path.resolve(process.cwd(), 'logs', 'server-dev.log');
  private options: TerminalDashboardOptions = {};
  private origConsole: Partial<Record<'log' | 'info' | 'warn' | 'error', (...args: unknown[]) => void>> = {};

  start(options: TerminalDashboardOptions = {}): void {
    if (this.started) return;
    this.started = true;
    this.startedAt = Date.now();
    this.options = options;
    if (options.logFilePath) this.logFilePath = options.logFilePath;

    this.interceptConsoleNoise();
    if (process.stdout.isTTY) {
      process.stdout.write('\x1b[?1049h\x1b[?25l');
      if (process.stdin.isTTY) this.setupHotkeys();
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
    if (process.stdout.isTTY) {
      process.stdout.write('\x1b[?25h\x1b[?1049l');
    }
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
    if (this.origConsole.log) return;
    this.origConsole = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
    };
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
    console.info = (...args: unknown[]) => writeTrace('INFO', args);
    console.warn = (...args: unknown[]) => writeTrace('WARN', args);
    console.error = (...args: unknown[]) => writeTrace('ERROR', args);
  }

  private restoreConsole(): void {
    if (this.origConsole.log) console.log = this.origConsole.log;
    if (this.origConsole.info) console.info = this.origConsole.info;
    if (this.origConsole.warn) console.warn = this.origConsole.warn;
    if (this.origConsole.error) console.error = this.origConsole.error;
    this.origConsole = {};
  }

  private executeCommand(cmd: string): void {
    const c = cmd.trim().toLowerCase();
    if (c === '1' || c === 'pause 1' || c === 'resume 1') this.options.onTogglePart1?.();
    else if (c === '6' || c === 'pause 6' || c === 'resume 6') this.options.onTogglePart6?.();
    else if (c === 'r' || c === 'retry') this.options.onRetryFailed?.();
    else if (c === 'c' || c === 'clear') this.clearErrors();
    else if (c === 'q' || c === 'quit' || c === 'exit') this.options.onShutdown?.();
  }

  private setupHotkeys(): void {
    readline.emitKeypressEvents(process.stdin);
    if (typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(true);
    }
    process.stdin.on('keypress', (str, key: { name?: string; ctrl?: boolean }) => {
      if (key?.ctrl && key.name === 'c') {
        this.options.onShutdown?.();
        return;
      }
      if (key?.name === 'return' || key?.name === 'enter') {
        if (this.commandBuffer.trim()) {
          this.executeCommand(this.commandBuffer);
          this.commandBuffer = '';
          this.scheduleRender();
        }
        return;
      }
      if (key?.name === 'backspace') {
        this.commandBuffer = this.commandBuffer.slice(0, -1);
        this.scheduleRender();
        return;
      }
      if (str && !this.commandBuffer && ['1', '6', 'r', 'c', 'q'].includes(str.toLowerCase())) {
        this.executeCommand(str);
        return;
      }
      if (str && /^[\w\s-]$/.test(str)) {
        this.commandBuffer += str;
        this.scheduleRender();
      }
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
    const termWidth = Math.max(120, process.stdout.columns || 140);
    const z1W = 30;
    const z2W = 42;
    const z3W = Math.max(38, termWidth - z1W - z2W - 10);
    const innerW = z1W + z2W + z3W + 6;
    const uptimeSec = Math.floor((Date.now() - this.startedAt) / 1000);

    const topHeader = `${ANSI.cyan}${ANSI.bold}WHITE CAVES AEGIS V6.0${ANSI.reset} | Up:${uptimeSec}s | WA:${colorStatus(engine.whatsappSocket)} | DB:${colorStatus(engine.prismaDb)} | Tunnel:${colorStatus(engine.cloudflared)} | AI:${colorStatus(engine.aiTokenGovernor)}`;

    const zone1: string[] = [
      `${ANSI.yellow}${ANSI.bold}INPUTS & CONTROLS${ANSI.reset}`,
      `${ANSI.bold}[1]${ANSI.reset} Toggle DH2 Part 1`,
      `${ANSI.bold}[6]${ANSI.reset} Toggle DH2 Part 6`,
      `${ANSI.bold}[R]${ANSI.reset} Retry Failed Leads`,
      `${ANSI.bold}[C]${ANSI.reset} Clear Errors`,
      `${ANSI.bold}[Q]${ANSI.reset} Graceful Shutdown`,
      `${ANSI.dim}${'─'.repeat(z1W)}${ANSI.reset}`,
      `${ANSI.dim}Cmd: pause 1 | retry | quit${ANSI.reset}`,
      `${ANSI.cyan}> ${this.commandBuffer}_${ANSI.reset}`,
    ];

    const zone2: string[] = [
      `${ANSI.bold}CAMPAIGN 1: ${part1.label}${ANSI.reset} [${colorStatus(part1.status)}]`,
      `${renderBar(part1.sent, part1.total)}`,
      `T:${part1.total} Q:${part1.queued} S:${part1.sent} D:${part1.delivered}`,
      `R:${part1.replied} Hot:${ANSI.cyan}${part1.hotLeads}${ANSI.reset} F:${ANSI.red}${part1.failed}${ANSI.reset} (${part1.msgPerMin}/m)`,
      `${ANSI.dim}${'─'.repeat(z2W)}${ANSI.reset}`,
      `${ANSI.bold}CAMPAIGN 2: ${part6.label}${ANSI.reset} [${colorStatus(part6.status)}]`,
      `${renderBar(part6.sent, part6.total)}`,
      `T:${part6.total} Q:${part6.queued} S:${part6.sent} D:${part6.delivered}`,
      `R:${part6.replied} Hot:${ANSI.cyan}${part6.hotLeads}${ANSI.reset} F:${ANSI.red}${part6.failed}${ANSI.reset} (${part6.msgPerMin}/m)`,
    ];

    const zone3: string[] = [
      `${ANSI.red}${ANSI.bold}ERRORS (${errors.length})${ANSI.reset}`,
      ...(errors.length === 0
        ? [`${ANSI.dim}  (none)${ANSI.reset}`]
        : errors.slice(-4).map(e => `${ANSI.red}[x${e.count}]${ANSI.reset} ${ANSI.yellow}${e.errorCode}${ANSI.reset} ${e.normalizedMessage}`)),
      `${ANSI.dim}${'─'.repeat(z3W)}${ANSI.reset}`,
      `${ANSI.cyan}${ANSI.bold}LIVE OUTPUT (${events.length}/15)${ANSI.reset}`,
      ...(events.length === 0
        ? [`${ANSI.dim}  (waiting for events...)${ANSI.reset}`]
        : events.slice(-10).map(ev => `${ANSI.dim}${formatTime(ev.timestamp)}${ANSI.reset} [${colorStatus(ev.level)}] (${ev.campaignId}) ${ev.message}`)),
    ];

    const rows = Math.max(zone1.length, zone2.length, zone3.length);
    const lines: string[] = [
      '\x1b[H',
      `┌${'─'.repeat(innerW + 2)}┐\x1b[K`,
      `│ ${padVisible(topHeader, innerW)} │\x1b[K`,
      `├${'─'.repeat(z1W + 2)}┬${'─'.repeat(z2W + 2)}┬${'─'.repeat(z3W + 2)}┤\x1b[K`,
    ];

    for (let i = 0; i < rows; i++) {
      lines.push(`│ ${padVisible(zone1[i] || '', z1W)} │ ${padVisible(zone2[i] || '', z2W)} │ ${padVisible(zone3[i] || '', z3W)} │\x1b[K`);
    }
    lines.push(`└${'─'.repeat(z1W + 2)}┴${'─'.repeat(z2W + 2)}┴${'─'.repeat(z3W + 2)}┘\x1b[K`);

    const frame = lines.join('\n') + '\n';
    if (frame !== this.lastFrame) {
      this.lastFrame = frame;
      process.stdout.write(frame);
    }
  }
}

export const terminalDashboard = new TerminalDashboardService();
