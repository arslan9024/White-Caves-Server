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
  renderDevCliScreen,
  type CliFilterMode,
  type CliMenuPage,
} from './devCliRenderer.fp.js';
import {
  campaignTelemetryCollector,
  type CampaignTelemetrySnapshot,
} from '../services/whatsapp/campaignTelemetryCollector.service.js';

export type { CliFilterMode };

export interface DevCliDashboardOptions {
  port?: number;
  dumpPath?: string;
  onRetryFailed?: () => Promise<void> | void;
}

export class DevCliDashboardService {
  private entries: DeduplicatedCliLogEntry[] = [];
  private filterMode: CliFilterMode = 'ALL';
  private menuPage: CliMenuPage = 'HOME';
  private menuHistory: CliMenuPage[] = [];
  private port = 5000;
  private dumpPath = path.resolve(process.cwd(), 'logs', 'cli-dump.txt');
  private onRetryFailed?: () => Promise<void> | void;
  private started = false;
  private renderTimer: NodeJS.Timeout | null = null;
  private telemetryListener: ((snap: CampaignTelemetrySnapshot) => void) | null = null;
  private inputBuffer = '';
  private commandOutput: string[] = [];
  private commandHistory: string[] = [];
  private historyIndex = -1;

  private isDashboardEnabled(): boolean {
    return process.stdout.isTTY || process.env.LINDA_TERMINAL_DASHBOARD === 'true';
  }

  start(options: DevCliDashboardOptions = {}): void {
    if (this.started) return;
    this.started = true;
    this.port = options.port ?? 5000;
    if (options.dumpPath) this.dumpPath = options.dumpPath;
    this.onRetryFailed = options.onRetryFailed;

    this.telemetryListener = () => this.scheduleRender();
    campaignTelemetryCollector.on('update', this.telemetryListener);

    if (this.isDashboardEnabled()) {
      this.setupInputHandler();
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
    if (!this.isDashboardEnabled()) {
      const latest = this.entries[this.entries.length - 1];
      if (latest) {
        const stack = latest.fullStack ? `\n${latest.fullStack}` : '';
        process.stdout.write(
          `[${latest.level}] [${latest.channel}] [x${latest.count}] ${latest.fullMessage}${stack}\n`
        );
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
    return this.entries.filter((e) => {
      if (this.filterMode === 'ERRORS') return e.level === 'ERROR' || e.level === 'WARN';
      if (this.filterMode === 'PART1') {
        return /part[-_ ]?1|camp-damac-hills-2(?!-part6)/i.test(`${e.channel} ${e.fullMessage}`);
      }
      if (this.filterMode === 'PART6') {
        return /part[-_ ]?6/i.test(`${e.channel} ${e.fullMessage}`);
      }
      return true;
    });
  }

  executeCommand(rawCommand: string): string[] {
    const trimmed = rawCommand.trim();
    if (!trimmed) return [];

    this.commandHistory.push(trimmed);
    this.historyIndex = this.commandHistory.length;

    const [cmd, ...args] = trimmed.toLowerCase().split(/\s+/);
    let output: string[] = [];

    if (cmd === '00' || cmd === 'home') {
      this.menuHistory = [];
      this.menuPage = 'HOME';
      output = [
        '┌─ WHITE CAVES REAL ESTATE LLC — HOME MENU ──────────────────────────────────────┐',
        '│ [1] WhatsApp  [2] Campaigns  [3] Server  [4] Reconnect WA  [5] Pause All       │',
        '│ [6] Resume All  [7] Retry  [8] ErrLogs  [9] White Caves                        │',
        '│ NAV: [0] Back  [00] Home                                                       │',
        '└────────────────────────────────────────────────────────────────────────────────┘',
      ];
    } else if (cmd === '0' || cmd === 'back') {
      this.menuPage = this.menuHistory.pop() ?? 'HOME';
      output = [`Back to ${this.menuPage} menu.`];
    } else if (/^[1-9]$/.test(cmd)) {
      output = this.handleKeypadDigit(cmd);
    } else if (cmd === 'pair') {
      const target = args[0]?.trim();
      if (!target) {
        output = ['Usage: pair <phone|index> (e.g. "pair 971505760056" or "pair 1")'];
      } else {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(async ({ lindaMultiSimPool }) => {
            const telemetry = lindaMultiSimPool.getPoolTelemetry();
            const idx = /^\d+$/.test(target) && target.length <= 2 ? Number(target) - 1 : -1;
            const resolvedTarget =
              idx >= 0 && idx < telemetry.accounts.length
                ? telemetry.accounts[idx].phoneNumber
                : target;
            const res = await lindaMultiSimPool.requestPairingCode(resolvedTarget);
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'INFO',
              message: res.pairingCode
                ? `Pairing Code for ${res.phoneNumber} (${res.simTier}): ${res.pairingCode} — ${res.instructions}`
                : `${res.phoneNumber}: ${res.instructions}`,
            });
          })
          .catch((err: unknown) => {
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : `Pairing code request failed for ${target}`,
            });
          });
        output = [`Requesting pairing code for "${target}"... Check Server Logs for the 8-digit code.`];
      }
    } else if (cmd === 'help' || cmd === '?') {
      output = [
        'Keypad: 1-7 | 0=Back | 00=Home | Commands: status, pause, resume, filter <all|err|p1|p6>, retry, clear, dump',
      ];
    } else if (cmd === 'pause') {
      output = this.pauseCampaign('ALL');
    } else if (cmd === 'resume' || cmd === 'run') {
      output = this.resumeCampaign('ALL');
    } else if (cmd === 'status') {
      const snap = campaignTelemetryCollector.getSnapshot();
      output = [
        `Server :${this.port} | WA: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}`,
        `P1 [${snap.parts.part1.status}] ${snap.parts.part1.sent}/${snap.parts.part1.total} | P6 [${snap.parts.part6.status}] ${snap.parts.part6.sent}/${snap.parts.part6.total}`,
      ];
    } else if (cmd === 'filter') {
      const target = args[0] || 'all';
      if (target === 'all' || target === 'a') this.setFilterMode('ALL');
      else if (target === 'err' || target === 'errors' || target === 'e') this.setFilterMode('ERRORS');
      else if (target === 'p1' || target === 'part1' || target === '1') this.setFilterMode('PART1');
      else if (target === 'p6' || target === 'part6' || target === '6') this.setFilterMode('PART6');
      else {
        output = [`Unknown filter "${target}". Use: all | err | p1 | p6`];
      }
      if (output.length === 0) {
        output = [`Filter set to ${this.filterMode}`];
      }
    } else if (cmd === 'clear' || cmd === 'c') {
      this.clearLogs();
      output = ['Logs cleared.'];
    } else if (cmd === 'dump' || cmd === 'd') {
      const saved = this.dumpReport();
      output = [`Dumped report to ${saved}`];
    } else if (cmd === 'retry' || cmd === 'r') {
      if (!this.onRetryFailed) {
        output = ['No retry handler registered.'];
      } else {
        void Promise.resolve(this.onRetryFailed()).catch((err: unknown) => {
          this.pushLog({
            channel: 'CLI',
            level: 'ERROR',
            message: err instanceof Error ? err.message : 'Retry failed',
            stack: err instanceof Error ? err.stack : undefined,
          });
        });
        output = ['Triggered retry for failed campaign messages.'];
      }
    } else {
      output = [`Unknown command: "${trimmed}". Type "help" for available commands.`];
    }

    this.commandOutput = output;
    this.scheduleRender();
    return output;
  }

  private navigateToMenu(next: CliMenuPage): void {
    if (this.menuPage !== next) {
      this.menuHistory.push(this.menuPage);
      this.menuPage = next;
    }
  }

  private pauseCampaign(target: 'ALL' | 'part1' | 'part6'): string[] {
    if (target === 'ALL' || target === 'part1') {
      campaignTelemetryCollector.updatePart('part1', { status: 'PAUSED' });
    }
    if (target === 'ALL' || target === 'part6') {
      campaignTelemetryCollector.updatePart('part6', { status: 'PAUSED' });
    }
    return [`Paused campaign(s): ${target}`];
  }

  private resumeCampaign(target: 'ALL' | 'part1' | 'part6'): string[] {
    if (target === 'ALL' || target === 'part1') {
      campaignTelemetryCollector.updatePart('part1', { status: 'RUNNING' });
    }
    if (target === 'ALL' || target === 'part6') {
      campaignTelemetryCollector.updatePart('part6', { status: 'RUNNING' });
    }
    return [`Resumed campaign(s): ${target}`];
  }

  private handleKeypadDigit(digit: string): string[] {
    if (this.menuPage === 'HOME') {
      if (digit === '1') {
        this.navigateToMenu('WHATSAPP');
        const snap = campaignTelemetryCollector.getSnapshot();
        return [
          `┌─ KEYPAD [1: WHATSAPP & FLEET] — WhatsApp & Fleet menu ─────────────────────────┐`,
          `│ Primary: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}                                                    │`,
          `│ [1] Fleet & Sessions (Accounts, Active Sessions, Online/Disconnected)          │`,
          `│ [2] Reconnect Primary (+971505760056)                                          │`,
          `│ [3] Connect All Fleet (connectAllAccounts)                                     │`,
          `│ [4] Pair Primary w/ Pairing Code (+971505760056)                               │`,
          `│ [5] Pair Specific Account (type: pair <phone|index>)                           │`,
          `│ NAV: [0] Back  [00] Home                                                       │`,
          `└────────────────────────────────────────────────────────────────────────────────┘`,
        ];
      }
      if (digit === '2') {
        this.navigateToMenu('CAMPAIGNS');
        const snap = campaignTelemetryCollector.getSnapshot();
        return [
          `Campaigns menu | P1 [${snap.parts.part1.status}] ${snap.parts.part1.sent}/${snap.parts.part1.total} | P6 [${snap.parts.part6.status}] ${snap.parts.part6.sent}/${snap.parts.part6.total}`,
        ];
      }
      if (digit === '3') {
        this.navigateToMenu('SERVER');
        return [`Server & Logs menu | Port :${this.port} | Filter: ${this.filterMode}`];
      }
      if (digit === '4') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(({ lindaMultiSimPool }) => lindaMultiSimPool.connectAccount('971505760056'))
          .catch((err: unknown) => {
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Primary reconnect failed',
            });
          });
        return ['Triggered Primary Master (+971505760056) reconnect...'];
      }
      if (digit === '5') return this.pauseCampaign('ALL');
      if (digit === '6') return this.resumeCampaign('ALL');
      if (digit === '7') return this.executeCommand('retry');
      if (digit === '8') return this.executeCommand('filter err');
      if (digit === '9') {
        this.navigateToMenu('WHITE_CAVES');
        void import('../prisma/client.js')
          .then(({ prisma }) => prisma.organizationDivision.findMany({ include: { organization: true }, orderBy: { code: 'asc' } }))
          .then((divs) => {
            if (divs.length > 0) {
              divs.forEach((d, idx) => {
                this.pushLog({
                  channel: 'SERVER',
                  level: 'INFO',
                  message: `[9.${idx + 1}] ${d.name} (${d.code}) -> Parent: ${d.organization?.companyName ?? 'White Caves Real Estate LLC'} | Kind: ${d.kind}`,
                });
              });
            }
          })
          .catch(() => { /* fallback already shown */ });
        return [
          'White Caves Root -> 2 Child Divisions:',
          '  [1] White Caves HQ (WHITE_CAVES_HQ) — 13-Floor Tower (Floors 1-12 Departments + Floor 13 MD Suite)',
          '  [2] AICC-Sanctum (AICC_SANCTUM) — Autonomous AI Command & Control Mesh (Levels 0-5)',
        ];
      }
      return [`Invalid HOME option "${digit}". Use 1-9, 0 (Back), or 00 (Home).`];
    }

    if (this.menuPage === 'WHITE_CAVES') {
      if (digit === '1') {
        this.navigateToMenu('WHITE_CAVES_HQ');
        return [
          '┌─ WHITE CAVES HQ (13-FLOOR TOWER) — 12 LOCKED DEPARTMENTS ──────────────────────┐',
          '│ [1] DEPT-01 Customer Experience, Concierge & Hospitality (Fl 1)                │',
          '│ [2] DEPT-02 Marketing, Branding & Digital Acquisition (Fl 2)                   │',
          '│ [3] DEPT-03 Human Resources, Performance & Recruiting (Fl 3)                   │',
          '│ [4] DEPT-04 Technology, Systems & Digital Infrastructure (Fl 4)                │',
          '│ [5] DEPT-05 Sales, Services & Operations (Fl 5)                                │',
          '│ [6] DEPT-06 Inventory, Portfolio & Asset Management (Fl 6)                     │',
          '│ [7] DEPT-07 Partnerships, Alliances & Capital Growth (Fl 7)                    │',
          '│ [8] DEPT-08 Media, Public Relations & Communications (Fl 8)                    │',
          '│ [9] DEPT-09 Research, Analytics & Market Intelligence (Fl 9)                   │',
          '│ [10] DEPT-10 Accounting, Finance & Tax (Fl 10)                                 │',
          '│ [11] DEPT-11 Legal, Compliance & Audit (Fl 11)                                 │',
          '│ [12] DEPT-12 Executive, Governance & Strategy (Fl 12)                          │',
          '│ [13] Floor 13 — Arslan Malik (MD-01 Executive Suite)                           │',
          '│ NAV: [0] Back  [00] Home                                                       │',
          '└────────────────────────────────────────────────────────────────────────────────┘',
        ];
      }
      if (digit === '2') {
        this.navigateToMenu('AICC_SANCTUM');
        return [
          '┌─ AICC-SANCTUM (AUTONOMOUS AI MESH) ────────────────────────────────────────────┐',
          '│ Level 0: AI Zoe (COO) | Level 1: 12 Directors | Level 2: 108 Managers          │',
          '│ Level 3: 1,296 Assistant Managers | Level 4: 11,664 Supervisors                │',
          '│ NAV: [0] Back  [00] Home                                                       │',
          '└────────────────────────────────────────────────────────────────────────────────┘',
        ];
      }
      return [`Invalid WHITE_CAVES option "${digit}". Use 1 (White Caves HQ), 2 (AICC-Sanctum), 0 (Back), or 00 (Home).`];
    }

    if (this.menuPage === 'WHATSAPP') {
      if (digit === '1') {
        const snap = campaignTelemetryCollector.getSnapshot();
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(({ lindaMultiSimPool }) => {
            const telemetry = lindaMultiSimPool.getPoolTelemetry();
            const disconnectedCount = Math.max(0, telemetry.poolSize - telemetry.connectedCount);
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'INFO',
              message: `Fleet Summary: ${telemetry.poolSize} accounts | ${telemetry.connectedCount} online | ${disconnectedCount} disconnected | Active: ${telemetry.activeAccount ?? 'none'}`,
            });
            telemetry.accounts.forEach((acc: { id: string; phoneNumber: string; simTier: string; isConnected: boolean; status: string }, idx: number) => {
              this.pushLog({
                channel: 'WHATSAPP',
                level: acc.isConnected ? 'INFO' : 'WARN',
                message: `  [${idx + 1}] ${acc.phoneNumber} (${acc.simTier}) — ${acc.isConnected ? 'ONLINE' : 'DISCONNECTED'} [${acc.status}]`,
              });
            });
          })
          .catch((err: unknown) => {
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Failed to fetch WhatsApp fleet telemetry',
            });
          });
        return [
          `WhatsApp Fleet & Sessions | Primary: ${snap.whatsappConnected ? 'CONNECTED' : 'DISCONNECTED'}`,
          'Fetching 10-SIM fleet accounts, active sessions, and online/disconnected counts -> check Server Logs.',
          'Tip: Type "pair <phone|index>" (e.g. "pair 2" or "pair 971505760056") to reconnect any disconnected line with a pairing code.',
        ];
      }
      if (digit === '2') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(async ({ lindaMultiSimPool }) => {
            lindaMultiSimPool.switchActiveAccount('971505760056');
            const res = await lindaMultiSimPool.connectAccount('971505760056');
            this.pushLog({
              channel: 'WHATSAPP',
              level: res.isConnected ? 'INFO' : 'WARN',
              message: `Primary Master (+971505760056) active | status=${res.status} | connected=${res.isConnected} | qrAvailable=${res.qrAvailable}`,
            });
          })
          .catch((err: unknown) => {
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Primary reconnect failed',
            });
          });
        return ['Triggered Primary Master (+971505760056) session restore & set active...'];
      }
      if (digit === '3') {
        void import('../services/whatsapp/LindaMultiSimPoolService.js')
          .then(async ({ lindaMultiSimPool }) => {
            const results = await lindaMultiSimPool.connectAllAccounts();
            const connected = Array.isArray(results) ? results.filter((r: { isConnected?: boolean }) => r.isConnected).length : 0;
            const total = Array.isArray(results) ? results.length : 0;
            this.pushLog({
              channel: 'WHATSAPP',
              level: connected === total ? 'INFO' : 'WARN',
              message: `Fleet session restore complete: ${connected}/${total} accounts connected.`,
            });
          })
          .catch((err: unknown) => {
            this.pushLog({
              channel: 'WHATSAPP',
              level: 'ERROR',
              message: err instanceof Error ? err.message : 'Fleet connect failed',
            });
          });
        return ['Triggered connectAllAccounts() to restore all saved WhatsApp fleet sessions...'];
      }
      if (digit === '4') {
        return this.executeCommand('pair 971505760056');
      }
      if (digit === '5') {
        return [
          'Pair Specific WhatsApp Account:',
          '  Type "pair <phone|index>" and press Enter (e.g. "pair 1", "pair 2", or "pair 971505760056").',
          '  Use [1] Fleet & Sessions first to view account indices and online/disconnected status.',
        ];
      }
      return [`Invalid WHATSAPP option "${digit}". Use 1-5, 0 (Back), or 00 (Home).`];
    }

    if (this.menuPage === 'CAMPAIGNS') {
      if (digit === '1') return this.executeCommand('status');
      if (digit === '2') return this.pauseCampaign('ALL');
      if (digit === '3') return this.resumeCampaign('ALL');
      if (digit === '4') return this.pauseCampaign('part1');
      if (digit === '5') return this.resumeCampaign('part1');
      if (digit === '6') return this.pauseCampaign('part6');
      if (digit === '7') return this.resumeCampaign('part6');
      if (digit === '8') return this.executeCommand('retry');
      return [`Invalid CAMPAIGNS option "${digit}". Use 1-8, 0 (Back), or 00 (Home).`];
    }

    if (this.menuPage === 'SERVER') {
      if (digit === '1') {
        return [`Server :${this.port} [ONLINE] | Filter: ${this.filterMode} | Logs: ${this.entries.length}`];
      }
      if (digit === '2') return this.executeCommand('filter all');
      if (digit === '3') return this.executeCommand('filter err');
      if (digit === '4') return this.executeCommand('filter p1');
      if (digit === '5') return this.executeCommand('filter p6');
      if (digit === '6') return this.executeCommand('clear');
      if (digit === '7') return this.executeCommand('dump');
      return [`Invalid SERVER option "${digit}". Use 1-7, 0 (Back), or 00 (Home).`];
    }

    if (this.menuPage === 'WHITE_CAVES') {
      if (digit === '1') {
        return [`White Caves Ecosystem: Server :${this.port} [ONLINE] | CRM :3000 | Web :3001`];
      }
      if (digit === '2') {
        return ['Canonical Ports: Server :5001 | CRM :3000 | Web :3001 | Aegis :3333 | Mobile :8081'];
      }
      if (digit === '3') {
        return ['Statutory & AED Status: UAE 5% VAT + 9% Corp Tax | DLD/Ejari Idempotency ACTIVE'];
      }
      return [`Invalid WHITE_CAVES option "${digit}". Use 1-3, 0 (Back), or 00 (Home).`];
    }

    return [`Unknown menu state.`];
  }

  renderToString(cols?: number): string {
    return renderDevCliScreen({
      port: this.port,
      filterMode: this.filterMode,
      menuPage: this.menuPage,
      snapshot: campaignTelemetryCollector.getSnapshot(),
      entries: this.getFilteredEntries(),
      inputBuffer: this.inputBuffer,
      commandOutput: this.commandOutput,
      cols: cols ?? process.stdout.columns ?? 120,
    });
  }

  render(): void {
    if (!this.isDashboardEnabled()) return;
    const screen = this.renderToString();
    process.stdout.write(`\x1b[2J\x1b[H${screen}\n`);
  }

  private scheduleRender(): void {
    if (this.renderTimer) return;
    this.renderTimer = setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 100);
  }

  private setupInputHandler(): void {
    if (typeof process.stdin.resume === 'function') {
      process.stdin.resume();
    }
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      let rawModeOk = false;
      try {
        process.stdin.setRawMode(true);
        rawModeOk = true;
      } catch {
        rawModeOk = false;
      }
      if (rawModeOk) {
        readline.emitKeypressEvents(process.stdin);
        process.stdin.on('keypress', (str: string, key: readline.Key) => {
          if (key?.ctrl && key.name === 'c') {
            this.stop();
            process.exit(0);
          }
          if (key?.name === 'return' || key?.name === 'enter') {
            const cmd = this.inputBuffer;
            this.inputBuffer = '';
            this.executeCommand(cmd);
            return;
          }
          if (key?.name === 'backspace') {
            this.inputBuffer = this.inputBuffer.slice(0, -1);
            this.scheduleRender();
            return;
          }
          if (key?.name === 'up' && this.commandHistory.length > 0) {
            this.historyIndex = Math.max(0, this.historyIndex - 1);
            this.inputBuffer = this.commandHistory[this.historyIndex] ?? '';
            this.scheduleRender();
            return;
          }
          if (key?.name === 'down' && this.commandHistory.length > 0) {
            this.historyIndex = Math.min(this.commandHistory.length, this.historyIndex + 1);
            this.inputBuffer = this.commandHistory[this.historyIndex] ?? '';
            this.scheduleRender();
            return;
          }
          const ch = str || key?.sequence || '';
          if (ch && !key?.ctrl && !key?.meta && ch >= ' ') {
            this.inputBuffer += ch;
            this.scheduleRender();
          }
        });
        return;
      }
    }

    const rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.on('line', (line: string) => {
      this.inputBuffer = '';
      this.executeCommand(line);
    });
  }
}

export const devCliDashboard = new DevCliDashboardService();
