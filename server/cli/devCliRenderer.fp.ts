import type { DeduplicatedCliLogEntry } from './cliLogDeduplicator.fp.js';
import type {
  CampaignPartTelemetry,
  CampaignTelemetrySnapshot,
} from '../services/whatsapp/campaignTelemetryCollector.service.js';

export type CliFilterMode = 'ALL' | 'ERRORS' | 'PART1' | 'PART6';
export type CliMenuPage = 'HOME' | 'WHATSAPP' | 'CAMPAIGNS' | 'SERVER' | 'WHITE_CAVES' | 'WHITE_CAVES_HQ' | 'AICC_SANCTUM';

export interface DevCliRenderState {
  port: number;
  filterMode: CliFilterMode;
  menuPage?: CliMenuPage;
  snapshot: CampaignTelemetrySnapshot;
  entries: DeduplicatedCliLogEntry[];
  inputBuffer: string;
  commandOutput: string[];
  cols?: number;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgSlate: '\x1b[48;5;235m',
};

function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

function padVisible(text: string, width: number): string {
  const plain = stripAnsi(text);
  if (plain.length >= width) {
    return plain.slice(0, Math.max(0, width));
  }
  return text + ' '.repeat(width - plain.length);
}

function buildProgressBar(sent: number, total: number, barWidth = 14): string {
  if (total <= 0) return `[${'-'.repeat(barWidth)}] 0%`;
  const ratio = Math.max(0, Math.min(1, sent / total));
  const filled = Math.round(ratio * barWidth);
  const pct = Math.round(ratio * 100);
  return `[${'#'.repeat(filled)}${'-'.repeat(barWidth - filled)}] ${pct}%`;
}

function formatPartBlock(title: string, part: CampaignPartTelemetry): string[] {
  const statusColor =
    part.status === 'RUNNING'
      ? ANSI.green
      : part.status === 'PAUSED'
        ? ANSI.yellow
        : ANSI.dim;
  const bar = buildProgressBar(part.sent, part.total, 12);
  return [
    `${ANSI.bold}${title}${ANSI.reset} ${statusColor}[${part.status}]${ANSI.reset}`,
    `  Progress : ${bar} (${part.sent}/${part.total})`,
    `  Queue    : ${part.queued} | Deliv: ${part.delivered} | Reply: ${part.replied}`,
    `  Failed   : ${part.failed} (InvalidJID: ${part.skippedInvalidJid})`,
    `  Next ETA : ${part.nextSendEtaSec !== null ? `${part.nextSendEtaSec}s` : 'N/A'}`,
    ...(part.lastError ? [`  ${ANSI.red}LastErr  : ${part.lastError}${ANSI.reset}`] : []),
  ];
}

function buildLeftPanelLines(state: DevCliRenderState): string[] {
  const { port, snapshot } = state;
  const waBadge = snapshot.whatsappConnected
    ? `${ANSI.green}CONNECTED${ANSI.reset}`
    : `${ANSI.yellow}DISCONNECTED${ANSI.reset}`;
  return [
    `${ANSI.bold}${ANSI.cyan}CAMPAIGN & ENGINE MONITOR${ANSI.reset}`,
    `Server :${port} ${ANSI.green}[ONLINE]${ANSI.reset} | WhatsApp: ${waBadge}`,
    '─'.repeat(34),
    ...formatPartBlock('DH2 PART 1', snapshot.parts.part1),
    '─'.repeat(34),
    ...formatPartBlock('DH2 PART 6', snapshot.parts.part6),
  ];
}

function colorForLevel(level: string): string {
  if (level === 'ERROR') return ANSI.red;
  if (level === 'WARN') return ANSI.yellow;
  return ANSI.cyan;
}

function buildRightOutputLines(state: DevCliRenderState, width: number): string[] {
  const lines: string[] = [
    `${ANSI.bold}${ANSI.cyan}OUTPUT PANEL${ANSI.reset} ${ANSI.dim}(Filter: ${state.filterMode})${ANSI.reset}`,
  ];

  if (state.commandOutput.length > 0) {
    lines.push(`${ANSI.bold}${ANSI.green}Last Command Output:${ANSI.reset}`);
    for (const outLine of state.commandOutput.slice(-5)) {
      lines.push(`  ${outLine}`);
    }
    lines.push('─'.repeat(Math.min(width, 48)));
  }

  if (state.entries.length === 0) {
    lines.push(`${ANSI.dim}(No logs matching filter: ${state.filterMode})${ANSI.reset}`);
    return lines;
  }

  for (const entry of state.entries.slice(-18)) {
    const lvlColor = colorForLevel(entry.level);
    lines.push(
      `${lvlColor}[${entry.level}]${ANSI.reset} [${entry.channel}] ${ANSI.dim}[x${entry.count}]${ANSI.reset} ${entry.fullMessage}`
    );
    if (entry.fullStack) {
      for (const frame of entry.fullStack.split('\n').slice(0, 3)) {
        lines.push(`  ${ANSI.dim}${frame}${ANSI.reset}`);
      }
    }
  }
  return lines;
}

export function renderDevCliScreen(state: DevCliRenderState): string {
  const cols = Math.max(88, state.cols || 120);
  const innerWidth = cols - 2;
  const colAWidth = Math.max(36, Math.floor(innerWidth * 0.38));
  const colBWidth = Math.max(44, innerWidth - colAWidth - 3);

  const leftLines = buildLeftPanelLines(state);
  const rightLines = buildRightOutputLines(state, colBWidth);
  const bodyRows = Math.max(leftLines.length, rightLines.length, 10);

  const out: string[] = [];
  const title = ` WHITE CAVES SERVER :${state.port} | TUI CAMPAIGN CONSOLE | Filter:[${state.filterMode}] `;
  out.push(`┌${'─'.repeat(innerWidth)}┐`);
  out.push(`│${padVisible(`${ANSI.bold}${ANSI.white}${title}${ANSI.reset}`, innerWidth)}│`);
  out.push(`├${'─'.repeat(colAWidth + 1)}┬${'─'.repeat(colBWidth + 1)}┤`);

  for (let i = 0; i < bodyRows; i++) {
    const l = padVisible(leftLines[i] || '', colAWidth);
    const r = padVisible(rightLines[i] || '', colBWidth);
    out.push(`│ ${l}│ ${r}│`);
  }

  out.push(`├${'─'.repeat(colAWidth + 1)}┴${'─'.repeat(colBWidth + 1)}┤`);
  const menuPage = state.menuPage ?? 'HOME';
  const menuLine1 =
    menuPage === 'WHATSAPP'
      ? ' KEYPAD [1: WHATSAPP]: [1] Fleet & Sessions  [2] Reconnect Primary  [3] Connect All Fleet  [4] Pair Primary (Code)  [5] Pair Account'
      : menuPage === 'CAMPAIGNS'
        ? ' KEYPAD [2: CAMPAIGNS]: [1] Summary [2] Pause All [3] Resume All [4] Pause P1 [5] Resume P1 [6] Pause P6 [7] Resume P6 [8] Retry'
        : menuPage === 'SERVER'
          ? ' KEYPAD [3: SERVER]: [1] Health [2] Filter:ALL [3] Filter:ERR [4] Filter:P1 [5] Filter:P6 [6] Clear [7] Dump'
          : menuPage === 'WHITE_CAVES'
            ? ' KEYPAD [9: WHITE CAVES]: [1] White Caves HQ (13-Floor Tower)  [2] AICC-Sanctum (AI Mesh)  [3] Health  [4] Ports'
            : ' KEYPAD [HOME]: [1] WhatsApp [2] Campaigns [3] Server | [4] Reconnect WA [5] Pause All [6] Resume All [7] Retry [8] ErrLogs [9] White Caves';
  const menuLine2 = ' NAV: [0] Back  [00] Home  |  Type digit(s) or command + Enter (help, status, pause, resume, retry, clear, dump)';
  out.push(`│${padVisible(`${ANSI.cyan}${menuLine1}${ANSI.reset}`, innerWidth)}│`);
  out.push(`│${padVisible(`${ANSI.dim}${menuLine2}${ANSI.reset}`, innerWidth)}│`);
  const promptLine = ` > ${state.inputBuffer}█`;
  out.push(`│${padVisible(`${ANSI.bold}${ANSI.green}${promptLine}${ANSI.reset}`, innerWidth)}│`);
  out.push(`└${'─'.repeat(innerWidth)}┘`);

  return out.join('\n');
}
