import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  appendDeduplicatedLog,
  formatDeduplicatedReport,
  type CliLogInput,
  type DeduplicatedCliLogEntry,
} from './cliLogDeduplicator.fp.js';
import {
  campaignTelemetryCollector,
  type CampaignPartTelemetry,
  type CampaignTelemetrySnapshot,
} from '../services/whatsapp/campaignTelemetryCollector.service.js';

export type CliFilterMode = 'ALL' | 'ERRORS' | 'PART1' | 'PART6';

export interface DevCliDashboardOptions {
  port?: number;
  dumpPath?: string;
  onRetryFailed?: () => Promise<void> | void;
}

export class DevCliDashboardService {
  private entries: DeduplicatedCliLogEntry[] = [];
  private filterMode: CliFilterMode = 'ALL';
  private port = 5000;
  private dumpPath = path.resolve(process.cwd(), 'logs', 'cli-dump.txt');
  private onRetryFailed?: () => Promise<void> | void;
  private started = false;
  private renderTimer: NodeJS.Timeout | null = null;
  private telemetryListener: ((snap: CampaignTelemetrySnapshot) => void) | null = null;

  start(options: DevCliDashboardOptions = {}): void {
    if (this.started) return;
    this.started = true;
    this.port = options.port ?? 5000;
    if (options.dumpPath) this.dumpPath = options.dumpPath;
    this.onRetryFailed = options.onRetryFailed;

    this.telemetryListener = () => this.scheduleRender();
    campaignTelemetryCollector.on('update', this.telemetryListener);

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
    if (this.telemetryListener) {
      campaignTelemetryCollector.off('update', this.telemetryListener);
      this.telemetryListener = null;
    }
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(false);
    }
  }

  pushLog(input: CliLogInput): void {
    this.entries = appendDeduplicatedLog(this.entries, input);
    if (!process.stdout.isTTY) {
      const latest = this.entries[this.entries.length - 1];
      if (latest) {
        const stack = latest.fullStack ? `\n${latest.fullStack}` : '';
        process.stdout.write(`[${latest.level}] [${latest.channel}] [x${latest.count}] ${latest.fullMessage}${stack}\n`);
      }
      return;
    }
    this.scheduleRender();
  }

  setFilterMode(mode: CliFilterMode): void {
    this.filterMode = mode;
    this.scheduleRender();
  }

  clearLogs(): void {
    this.entries = [];
    this.scheduleRender();
  }

  dumpReport(): string {
    const dir = path.dirname(this.dumpPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const report = formatDeduplicatedReport(this.entries);
    fs.writeFileSync(this.dumpPath, report, 'utf8');
    return this.dumpPath;
  }

  getFilteredEntries(): DeduplicatedCliLogEntry[] {
    return this.entries.filter((e: any) => {
      if (this.filterMode === 'ERRORS') return e.level === 'ERROR' || e.level === 'WARN';
      if (this.filterMode === 'PART1') return /part[-_ ]?1|camp-damac-hills-2(?!-part6)/i.test(`${e.channel} ${e.fullMessage}`);
      if (this.filterMode === 'PART6') return /part[-_ ]?6/i.test(`${e.channel} ${e.fullMessage}`);
      return true;
    });
  }

  render(): void {
    if (!process.stdout.isTTY) return;
    const cols = Math.max(80, process.stdout.columns || 120);
    const colAWidth = Math.max(30, Math.floor(cols * 0.38));
    const colBWidth = Math.max(40, cols - colAWidth - 3);

    const snap = campaignTelemetryCollector.getSnapshot();
    const leftLines = this.buildColALines(snap, colAWidth);
    const rightLines = this.buildColBLines(colBWidth);

    const maxRows = Math.max(leftLines.length, rightLines.length);
    const output: string[] = ['\x1b[2J\x1b[H'];
    output.push(`WHITE CAVES SERVER :${this.port} | DEV CLI DASHBOARD | Filter:[${this.filterMode}] | [A]ll [E]rr [1]P1 [6]P6 [R]etry [C]lear [D]ump`);
    output.push('='.repeat(cols));

    for (let i = 0; i < maxRows; i++) {
      const l = (leftLines[i] || '').slice(0, colAWidth).padEnd(colAWidth, ' ');
      const r = rightLines[i] || '';
      output.push(`${l} | ${r}`);
    }
    process.stdout.write(output.join('\n') + '\n');
  }

  private buildColALines(snap: CampaignTelemetrySnapshot, width: number): string[] {
    const lines: string[] = [
      `SERVER :${this.port}  HEALTH: OK`,
      `WHATSAPP: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}`,
      '-'.repeat(Math.min(width, 36)),
      ...this.formatPartBlock('DH2 PART 1', snap.parts.part1),
      '-'.repeat(Math.min(width, 36)),
      ...this.formatPartBlock('DH2 PART 6', snap.parts.part6),
    ];
    return lines;
  }

  private formatPartBlock(title: string, part: CampaignPartTelemetry): string[] {
    return [
      `${title}: [${part.status}]`,
      `  Sent/Total : ${part.sent}/${part.total} (Q:${part.queued})`,
      `  Delivered  : ${part.delivered} | Replies: ${part.replied}`,
      `  Failed     : ${part.failed} (InvalidJID: ${part.skippedInvalidJid})`,
      `  Next ETA   : ${part.nextSendEtaSec !== null ? `${part.nextSendEtaSec}s` : 'N/A'}`,
      ...(part.lastError ? [`  LastErr    : ${part.lastError}`] : []),
    ];
  }

  private buildColBLines(width: number): string[] {
    const filtered = this.getFilteredEntries();
    if (filtered.length === 0) {
      return [`(No deduplicated logs matching filter: ${this.filterMode})`];
    }
    const lines: string[] = [];
    for (const entry of filtered.slice(-25)) {
      lines.push(`[${entry.level}] [${entry.channel}] [x${entry.count}] ${entry.fullMessage}`);
      if (entry.fullStack) {
        for (const frame of entry.fullStack.split('\n')) {
          lines.push(`  ${frame}`);
        }
      }
      if (entry.maskedMetadata) {
        lines.push(`  meta: ${JSON.stringify(entry.maskedMetadata).slice(0, width - 8)}`);
      }
    }
    return lines;
  }

  private scheduleRender(): void {
    if (this.renderTimer) return;
    this.renderTimer = setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 120);
  }

  private setupHotkeys(): void {
    readline.emitKeypressEvents(process.stdin);
    if (typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(true);
    }
    process.stdin.on('keypress', (str: string) => {
      const key = (str || '').toLowerCase();
      if (key === 'a') this.setFilterMode('ALL');
      else if (key === 'e') this.setFilterMode('ERRORS');
      else if (key === '1') this.setFilterMode('PART1');
      else if (key === '6') this.setFilterMode('PART6');
      else if (key === 'c') this.clearLogs();
      else if (key === 'd') {
        const saved = this.dumpReport();
        this.pushLog({ channel: 'CLI', level: 'INFO', message: `Dumped deduplicated report to ${saved}` });
      } else if (key === 'r' && this.onRetryFailed) {
        void Promise.resolve(this.onRetryFailed()).catch((err: any) => {
          this.pushLog({
            channel: 'CLI',
            level: 'ERROR',
            message: err instanceof Error ? err.message : 'Retry failed',
            stack: err instanceof Error ? err.stack : undefined,
          });
        });
      }
    });
  }
}

export const devCliDashboard = new DevCliDashboardService();
