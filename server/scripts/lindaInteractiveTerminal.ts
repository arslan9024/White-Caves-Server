import os from 'node:os';
import readline from 'node:readline';
import qrcodeTerminal from 'qrcode-terminal';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { getRecentDeliveryLogs } from '../services/whatsapp/dh2CampaignSequencesService.js';
import { loadNinaPendingDraftsSummary } from '../services/nina/ninaPendingDraftsView.js';

let attached = false;

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[38;2;239;68;68m',      // White Caves Red (#EF4444)
  slate: '\x1b[38;2;148;163;184m',  // Slate
  white: '\x1b[38;2;255;255;255m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  clearScreen: '\x1b[2J\x1b[3J\x1b[H', // Clear screen, clear scrollback buffer, home cursor (Windows & POSIX safe)
};

type OutputLevel = 'INFO' | 'OK' | 'WARN' | 'ERR' | 'PAIR' | 'SENT' | 'SYS';

interface UniqueOutputEntry {
  key: string;
  level: OutputLevel;
  message: string;
  time: string;
}

const AGENTS = ['linda', 'henry', 'daisy', 'diana', 'zoe'] as const;
type AgentName = (typeof AGENTS)[number];

export type OutputPanelView = 'all' | 'nodemon' | 'linda' | 'accounts' | 'sanctum' | 'stats' | 'nina_drafts';

let activePanelView: OutputPanelView = 'all';
let viewSelectMode = false;
let campaignMenuMode = false;

const MAX_SERVER_OUTPUTS = 18;
const MAX_AGENT_OUTPUTS = 18;
const uniqueServerKeys = new Set<string>();
const serverFeed: UniqueOutputEntry[] = [];
const agentKeys: Record<AgentName, Set<string>> = {
  linda: new Set(),
  henry: new Set(),
  daisy: new Set(),
  diana: new Set(),
  zoe: new Set(),
};
const agentFeeds: Record<AgentName, UniqueOutputEntry[]> = {
  linda: [],
  henry: [],
  daisy: [],
  diana: [],
  zoe: [],
};
let activeAgent: AgentName = 'linda';
let pairingSelectMode: 'none' | 'category' | 'account_list' | 'manual_phone' | 'method_choice' = 'none';
let selectedCategory: 'master' | 'employee' | 'servant' | 'all' = 'all';
let pendingTargetPhone = '';
let pendingTargetAccId = '';
let suppressedDuplicates = 0;
let lastInputCommand = 'None';
let activeQrDisplay: { phone: string; lines: string[] } | null = null;
let lastCommandMs = 0;
let lastEventTime = formatTime();
let tickCount = 0;
let inputBuffer = '';
let rawKeypadActive = false;
let rlInstance: readline.Interface | null = null;
let renderTimer: NodeJS.Timeout | null = null;
const startedAt = Date.now();

// Preserve original stdout/console methods so dashboard rendering never loops
const rawStdoutWrite = process.stdout.write.bind(process.stdout);

function formatTime(): string {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function formatUptime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m}m ${s}s`;
}

function getTermWidth(): number {
  return Math.max(64, Math.min(process.stdout.columns || 88, 108));
}

function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function levelColor(level: OutputLevel): string {
  switch (level) {
    case 'OK':
    case 'SENT':
      return ANSI.green;
    case 'WARN':
      return ANSI.yellow;
    case 'ERR':
      return ANSI.red;
    case 'PAIR':
    case 'SYS':
      return ANSI.cyan;
    default:
      return ANSI.slate;
  }
}

/**
 * Normalizes log lines by stripping ISO timestamps and excess whitespace
 * so identical recurring server/WhatsApp logs are deduplicated.
 */
function normalizeLogMessage(raw: string): string {
  return raw
    .replace(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\]\s*/g, '')
    .replace(/\[(INFO|WARN|ERROR|DEBUG)\]\s*/gi, '')
    .trim()
    .replace(/\s+/g, ' ');
}

function detectAgentLog(message: string): AgentName | null {
  if (/henry/i.test(message)) return 'henry';
  if (/daisy|dasiy/i.test(message)) return 'daisy';
  if (/diana/i.test(message)) return 'diana';
  if (/zoe/i.test(message)) return 'zoe';
  if (/linda|whatsapp|sim|qr|pairing|outreach|campaign/i.test(message)) return 'linda';
  return null;
}

function pushUniqueOutput(level: OutputLevel, message: string): boolean {
  const normalized = normalizeLogMessage(message);
  if (!normalized) return false;
  const key = `${level}:${normalized}`;
  const agent = detectAgentLog(normalized);
  const keySet = agent ? agentKeys[agent] : uniqueServerKeys;
  const feed = agent ? agentFeeds[agent] : serverFeed;
  const maxItems = agent ? MAX_AGENT_OUTPUTS : MAX_SERVER_OUTPUTS;

  if (keySet.has(key)) {
    suppressedDuplicates += 1;
    scheduleRender();
    return false;
  }
  uniqueOutputKeys_add: {
    keySet.add(key);
    lastEventTime = formatTime();
    feed.push({ key, level, message: normalized, time: lastEventTime });
  }
  if (feed.length > maxItems) {
    const removed = feed.shift();
    if (removed) keySet.delete(removed.key);
  }
  scheduleRender();
  return true;
}

function scheduleRender(): void {
  if (renderTimer) return;
  renderTimer = setTimeout(() => {
    renderTimer = null;
    if (!inputBuffer && pairingSelectMode === 'none' && !viewSelectMode) {
      renderDashboard();
    }
  }, 1000);
}

function interceptConsoleLogs(): void {
  const formatArgs = (args: unknown[]) =>
    args.map(a => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ');

  console.log = (...args: unknown[]) => {
    pushUniqueOutput('INFO', formatArgs(args));
  };
  console.info = (...args: unknown[]) => {
    pushUniqueOutput('INFO', formatArgs(args));
  };
  console.warn = (...args: unknown[]) => {
    pushUniqueOutput('WARN', formatArgs(args));
  };
  console.error = (...args: unknown[]) => {
    pushUniqueOutput('ERR', formatArgs(args));
  };
}

function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function padAnsi(str: string, width: number): string {
  const visible = stripAnsi(str).length;
  return visible >= width ? str : str + ' '.repeat(width - visible);
}

let hasRenderedOnce = false;

function renderDashboard(): void {
  const width = Math.max(90, Math.min(process.stdout.columns || 112, 130));
  const colGap = ' │ ';
  // Column A is 1/4 (25%) width, Column B takes the remaining 3/4 (75%)
  const leftW = Math.max(22, Math.floor((width - 3) * 0.25));
  const rightW = width - 3 - leftW;
  const divider = `${ANSI.slate}${'─'.repeat(width)}${ANSI.reset}`;
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const connectedCount = accounts.filter(a => a.isConnected).length;
  const totalSent = accounts.reduce((sum, a) => sum + a.messagesSent, 0);
  const totalRecv = accounts.reduce((sum, a) => sum + a.messagesReceived, 0);
  const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const port = process.env.PORT || '5001';
  const uptime = formatUptime(Date.now() - startedAt);
  const liveDot = tickCount % 2 === 0 ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.dim}○ LIVE${ANSI.reset}`;

  const primaryCfg = lindaMultiSimPool.getPrimaryAccount();
  const primaryAcc = accounts.find(a => a.phoneNumber === primaryCfg.phoneNumber) || accounts[0];
  const primaryBadge = primaryAcc?.isConnected ? `${ANSI.green}● READY${ANSI.reset}` : `${ANSI.yellow}○ ${primaryAcc?.engineStatus || 'OFFLINE'}${ANSI.reset}`;

  const filteredAccounts = selectedCategory === 'all'
    ? accounts
    : accounts.filter(a => a.role === selectedCategory);

  // Use home cursor (\x1b[H) without clearing the scrollback buffer (\x1b[3J / \x1b[2J) to eliminate visual flicker
  const initSequence = hasRenderedOnce ? '\x1b[H' : ANSI.clearScreen;
  hasRenderedOnce = true;

  const lines: string[] = [
    initSequence,
    `${ANSI.red}${ANSI.bold}╔═ WHITE CAVES CRM & REALTIME (:5001) ═${'═'.repeat(Math.max(0, width - 42))}╗${ANSI.reset}\x1b[K`,
    `${ANSI.red}${ANSI.bold}║${ANSI.reset} ${liveDot} | Up: ${uptime} | RAM: ${memMb}MB | SIMs: ${connectedCount}/${accounts.length} | View: ${ANSI.cyan}[${activePanelView.toUpperCase()}]${ANSI.reset} | S:${totalSent} R:${totalRecv}\x1b[K`,
    `${ANSI.red}${ANSI.bold}╚${'═'.repeat(width - 2)}╝${ANSI.reset}\x1b[K`,
  ];

  const maxRightMsg = Math.max(30, rightW - 14);

  // ──────────────────────────────────────────────────────────────────
  // COLUMN A: COMPACT CONTROLS & STATUS (1/4 Width, Stacked Vertically)
  // ──────────────────────────────────────────────────────────────────
  const colALines: string[] = [];

  colALines.push(`${ANSI.magenta}${ANSI.bold}SERVER (:5001)${ANSI.reset}`);
  colALines.push(`  RAM: ${ANSI.white}${memMb}MB${ANSI.reset}`);
  colALines.push(`  Uptime: ${ANSI.dim}${uptime}${ANSI.reset}`);
  colALines.push(`  Dupes: ${ANSI.dim}${suppressedDuplicates}${ANSI.reset}`);
  colALines.push('');

  if (campaignMenuMode) {
    colALines.push(`${ANSI.slate}ROOT > CAMPAIGNS${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}Campaign Controls:${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[1]${ANSI.reset} Play Part 1 (DH2)`);
    colALines.push(`  ${ANSI.cyan}[2]${ANSI.reset} Pause Part 1 (DH2)`);
    colALines.push(`  ${ANSI.cyan}[3]${ANSI.reset} Campaign ETA`);
    colALines.push(`  ${ANSI.cyan}[4]${ANSI.reset} Phone-by-Phone Stats`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}act>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else if (viewSelectMode) {
    colALines.push(`${ANSI.slate}ROOT > VIEWS${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}Output Panel View:${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[1]${ANSI.reset} All (Multi-Panel)`);
    colALines.push(`  ${ANSI.cyan}[2]${ANSI.reset} Nodemon/Server`);
    colALines.push(`  ${ANSI.cyan}[3]${ANSI.reset} WhatsApp Fleet`);
    colALines.push(`  ${ANSI.cyan}[4]${ANSI.reset} AI Linda`);
    colALines.push(`  ${ANSI.cyan}[5]${ANSI.reset} Sanctum (${activeAgent})`);
    colALines.push(`  ${ANSI.cyan}[6]${ANSI.reset} Campaign Stats`);
    colALines.push(`  ${ANSI.cyan}[7]${ANSI.reset} Nina Drafts`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}view>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else if (pairingSelectMode === 'category') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > ROLE${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}Role Category:${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[1]${ANSI.reset} Master Closers`);
    colALines.push(`  ${ANSI.cyan}[2]${ANSI.reset} Employees`);
    colALines.push(`  ${ANSI.cyan}[3]${ANSI.reset} Hunters`);
    colALines.push(`  ${ANSI.cyan}[4]${ANSI.reset} All Accounts`);
    colALines.push(`  ${ANSI.cyan}[5]${ANSI.reset} + Add Number`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}cat>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else if (pairingSelectMode === 'method_choice') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > METHOD${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}Pair Method:${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[1]${ANSI.reset} Pairing Code`);
    colALines.push(`  ${ANSI.cyan}[2]${ANSI.reset} QR Code`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}opt>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else if (pairingSelectMode === 'account_list') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > SELECT${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}Select Account:${ANSI.reset}`);
    filteredAccounts.slice(0, 5).forEach((a, idx) => {
      colALines.push(`  ${ANSI.cyan}[${idx + 1}]${ANSI.reset} ${a.id}`);
    });
    colALines.push(`  ${ANSI.cyan}[n]${ANSI.reset} Add Number`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}acc>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else if (pairingSelectMode === 'manual_phone') {
    colALines.push(`${ANSI.slate}ROOT > PAIR > MANUAL${ANSI.reset}`);
    colALines.push(`${ANSI.yellow}${ANSI.bold}New Phone:${ANSI.reset}`);
    colALines.push(`  ${ANSI.dim}0563616136${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[0]${ANSI.reset} Back  | ${ANSI.cyan}[00]${ANSI.reset} Home`);
    colALines.push('');
    colALines.push(`  ${ANSI.red}${ANSI.bold}ph>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
  } else {
    colALines.push(`${ANSI.slate}ROOT MENU${ANSI.reset}`);
    colALines.push(`${ANSI.red}${ANSI.bold}CONTROLS KEYPAD${ANSI.reset}`);
    colALines.push(`  ${ANSI.cyan}[1]${ANSI.reset} Pair/Add`);
    colALines.push(`  ${ANSI.cyan}[2]${ANSI.reset} Switch View`);
    colALines.push(`  ${ANSI.cyan}[3]${ANSI.reset} Health`);
    colALines.push(`  ${ANSI.cyan}[4]${ANSI.reset} Clear Logs`);
    colALines.push(`  ${ANSI.cyan}[6]${ANSI.reset} Cycle Agent`);
    colALines.push(`  ${ANSI.cyan}[7]${ANSI.reset} Campaigns`);
    colALines.push('');
    colALines.push(`${ANSI.green}${ANSI.bold}SANCTUM${ANSI.reset}`);
    colALines.push(`  Agent: ${ANSI.green}${activeAgent.toUpperCase()}${ANSI.reset}`);
    colALines.push(`  Primary: ${primaryBadge}`);
    colALines.push('');
    if (rawKeypadActive) {
      colALines.push(`  ${ANSI.red}${ANSI.bold}cmd>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
    } else {
      colALines.push(`  ${ANSI.red}${ANSI.bold}choice>${ANSI.reset} ${ANSI.white}${inputBuffer}${ANSI.reset}`);
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // COLUMN B: MULTI-PANEL ('all') OR SINGLE UNIFIED FULL-HEIGHT PANEL
  // ──────────────────────────────────────────────────────────────────
  const termHeight = Math.max(16, Math.min(process.stdout.rows || 25, 45));
  const maxOutputLines = termHeight - 8;

  if (activePanelView === 'all') {
    // Multi-panel mode: Column B is divided into clean sections without overflowing
    const row1Left = [
      `${ANSI.magenta}${ANSI.bold}Server (:5001)${ANSI.reset}`,
      `  RAM: ${ANSI.white}${memMb}MB${ANSI.reset}`,
      `  Uptime: ${ANSI.dim}${uptime}${ANSI.reset}`,
      `  Watch: ${ANSI.dim}src, server${ANSI.reset}`,
    ];
    const nodemonRows = [
      `${ANSI.cyan}${ANSI.bold}Nodemon & Server Logs${ANSI.reset} ${ANSI.dim}(${suppressedDuplicates} dupes filtered)${ANSI.reset}`,
      ...(serverFeed.length === 0
        ? [`  ${ANSI.dim}Waiting for server activity...${ANSI.reset}`]
        : serverFeed.slice(-3).map(e => `  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`)),
    ];
    const rosterRows = [
      `${ANSI.yellow}${ANSI.bold}WhatsApp Roster${ANSI.reset} ${ANSI.dim}(${connectedCount}/${accounts.length} online)${ANSI.reset} | Primary: ${primaryBadge}`,
      ...accounts.slice(0, 3).map(acc => {
        const badge = acc.isConnected ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.yellow}○ OFF ${ANSI.reset}`;
        const roleTag = acc.role === 'master' ? `${ANSI.red}M${ANSI.reset}` : acc.role === 'employee' ? `${ANSI.cyan}E${ANSI.reset}` : `${ANSI.slate}H${ANSI.reset}`;
        return `  ${ANSI.white}${acc.id.padEnd(8)}${ANSI.reset} ${badge} [${roleTag}] +${acc.phoneNumber.replace(/\D/g, '').padEnd(12)} ${ANSI.dim}(S:${acc.messagesSent} R:${acc.messagesReceived})${ANSI.reset}`;
      }),
    ];
    const targetAgent = activeAgent;
    const activeFeed = agentFeeds[targetAgent];
    const sanctumRows = [
      `${ANSI.cyan}${ANSI.bold}AI ${targetAgent.toUpperCase()} Feed${ANSI.reset}`,
      ...(activeFeed.length === 0
        ? [`  ${ANSI.dim}No ${targetAgent} events recorded yet.${ANSI.reset}`]
        : activeFeed.slice(-2).map(e => `  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`)),
    ];

    const renderMultiSection = (title: string, leftRows: string[], rightRows: string[]) => {
      lines.push(`${ANSI.slate}┌─ ${ANSI.white}${ANSI.bold}${title}${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, width - title.length - 6))}┐${ANSI.reset}\x1b[K`);
      const maxRows = Math.max(leftRows.length, rightRows.length);
      for (let i = 0; i < maxRows; i++) {
        const l = padAnsi(leftRows[i] || '', leftW);
        const r = rightRows[i] || '';
        lines.push(`${l}${ANSI.slate}${colGap}${ANSI.reset}${r}\x1b[K`);
      }
    };

    renderMultiSection('SERVER STATUS & NODEMON LOGS', row1Left, nodemonRows);
    renderMultiSection('INPUT OPTIONS & WHATSAPP FLEET', colALines, rosterRows);
    renderMultiSection('AICC-SANCTUM ORCHESTRATION', [`${ANSI.green}${ANSI.bold}Sanctum${ANSI.reset}`, `  ${ANSI.green}${activeAgent.toUpperCase()}${ANSI.reset}`], sanctumRows);
  } else {
    // Single full-column mode for the chosen panel (max size, zero scrolling)
    let colBTitle = 'OUTPUT';
    const colBLines: string[] = [];

    if (activePanelView === 'accounts') {
      colBTitle = `WHATSAPP FLEET (${connectedCount}/${accounts.length} ONLINE)`;
      if (activeQrDisplay) {
        // Render compact QR view side-by-side with concise fleet summary so it never overflows or destroys the dashboard
        colBLines.push(`${ANSI.green}${ANSI.bold}LINK DEVICE (+${activeQrDisplay.phone})${ANSI.reset} | WhatsApp → Linked Devices → Link a Device:`);
        activeQrDisplay.lines.forEach(line => colBLines.push(`  ${line}`));
        colBLines.push(`  ${ANSI.dim}Press [4] or 'qr' to refresh, [2] to return to All panels.${ANSI.reset}`);
      } else {
        colBLines.push(`${ANSI.yellow}${ANSI.bold}ID        STATUS  ROLE  PHONE          SENT/RECV${ANSI.reset}`);
        accounts.forEach(acc => {
          const badge = acc.isConnected ? `${ANSI.green}● LIVE${ANSI.reset}` : `${ANSI.yellow}○ OFF ${ANSI.reset}`;
          const roleTag = acc.role === 'master' ? `${ANSI.red}[MASTER]  ${ANSI.reset}` : acc.role === 'employee' ? `${ANSI.cyan}[EMPLOYEE]${ANSI.reset}` : `${ANSI.slate}[HUNTER]  ${ANSI.reset}`;
          colBLines.push(`  ${ANSI.white}${acc.id.padEnd(9)}${ANSI.reset} ${badge}  ${roleTag} +${acc.phoneNumber.replace(/\D/g, '').padEnd(12)}  ${ANSI.dim}S:${acc.messagesSent} R:${acc.messagesReceived}${ANSI.reset}`);
        });
      }
    } else if (activePanelView === 'linda') {
      colBTitle = 'AI LINDA (LEASING & OUTREACH FEED)';
      const feed = agentFeeds['linda'];
      if (feed.length === 0) {
        colBLines.push(`  ${ANSI.dim}No Linda outreach events recorded yet.${ANSI.reset}`);
      } else {
        feed.slice(-maxOutputLines).forEach(e => {
          colBLines.push(`  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`);
        });
      }
    } else if (activePanelView === 'sanctum') {
      colBTitle = `AICC-SANCTUM (AI ${activeAgent.toUpperCase()} FEED)`;
      const feed = agentFeeds[activeAgent];
      if (feed.length === 0) {
        colBLines.push(`  ${ANSI.dim}No events recorded for AI ${activeAgent.toUpperCase()} yet.${ANSI.reset}`);
      } else {
        feed.slice(-maxOutputLines).forEach(e => {
          colBLines.push(`  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`);
        });
      }
    } else if (activePanelView === 'stats') {
      colBTitle = 'DH2 CAMPAIGN STATS: PHONE-BY-PHONE OUTREACH LOGS';
      try {
        const logs = getRecentDeliveryLogs(maxOutputLines);
        if (logs.length === 0) {
          colBLines.push(`  ${ANSI.dim}No dispatched messages in buffer yet. Press [1] in Campaign Controls to run Part 1.${ANSI.reset}`);
        } else {
          colBLines.push(`${ANSI.yellow}${ANSI.bold}TIME      STATUS       TO (PHONE)      SIM           RESULT${ANSI.reset}`);
          logs.forEach(l => {
            const statusBadge = l.status === 'sent'
              ? `${ANSI.green}✓ SENT   ${ANSI.reset}`
              : l.status === 'dry_run'
              ? `${ANSI.cyan}○ DRY_RUN${ANSI.reset}`
              : `${ANSI.red}✗ FAILED ${ANSI.reset}`;
            const targetPhone = padAnsi(truncate(l.to, 14), 14);
            const simTag = padAnsi(truncate(l.assignedSim.replace(/\D/g, '').slice(-6), 8), 8);
            const info = l.error ? `${ANSI.red}${truncate(l.error, 25)}${ANSI.reset}` : `${ANSI.slate}${truncate(l.message, 25)}${ANSI.reset}`;
            colBLines.push(`  ${ANSI.dim}${l.timestamp.slice(11, 19)}${ANSI.reset} ${statusBadge} ${ANSI.white}${targetPhone}${ANSI.reset} ${ANSI.dim}${simTag}${ANSI.reset} ${info}`);
          });
        }
      } catch (err) {
        colBLines.push(`  ${ANSI.red}Failed to load delivery logs: ${err instanceof Error ? err.message : String(err)}${ANSI.reset}`);
      }
    } else if (activePanelView === 'nina_drafts') {
      const summary = loadNinaPendingDraftsSummary(undefined, Math.max(4, maxOutputLines - 6));
      colBTitle = `AI NINA DRAFTS (${summary.totalDrafts} PENDING | SENT: ${summary.dispatchedCount})`;
      if (!summary.loaded || summary.totalDrafts === 0) {
        colBLines.push(`  ${ANSI.dim}No pending Nina drafts found in vault. Run read-only fleet audit first.${ANSI.reset}`);
      } else {
        colBLines.push(`  ${ANSI.yellow}Batch:${ANSI.reset} ${ANSI.white}${summary.batchId}${ANSI.reset}  ${ANSI.green}[${summary.mode}]${ANSI.reset}  ${ANSI.red}ZERO AUTO-SEND${ANSI.reset}`);
        const affinityLine = Object.entries(summary.breakdownBySenderAccount)
          .map(([ph, cnt]) => `${ph.slice(-6)}:${cnt}`)
          .join(' | ');
        const stageLine = Object.entries(summary.breakdownByStage)
          .map(([st, cnt]) => `${st.replace('STAGE_', 'S').slice(0, 8)}:${cnt}`)
          .join(' | ');
        colBLines.push(`  ${ANSI.cyan}Lines:${ANSI.reset} ${truncate(affinityLine, maxRightMsg)}`);
        colBLines.push(`  ${ANSI.magenta}Stage:${ANSI.reset} ${truncate(stageLine, maxRightMsg)}`);
        colBLines.push(`${ANSI.yellow}${ANSI.bold}OWNER PHONE     SENDER      STAGE      PREVIEW${ANSI.reset}`);
        summary.sampleDrafts.forEach(d => {
          const toCol = padAnsi(truncate(d.recipientPhone, 15), 15);
          const fromCol = padAnsi(truncate(d.senderAccountPhone.slice(-10), 10), 10);
          const stCol = padAnsi(truncate(d.lifecycleStage.replace('STAGE_', 'S'), 9), 9);
          colBLines.push(`  ${ANSI.white}${toCol}${ANSI.reset} ${ANSI.cyan}${fromCol}${ANSI.reset} ${ANSI.magenta}${stCol}${ANSI.reset} ${ANSI.dim}${truncate(d.messagePreview, Math.max(15, maxRightMsg - 40))}${ANSI.reset}`);
        });
      }
    } else {
      // 'nodemon'
      colBTitle = `NODEMON & SERVER LOGS (${suppressedDuplicates} DUPES FILTERED)`;
      if (serverFeed.length === 0) {
        colBLines.push(`  ${ANSI.dim}Waiting for nodemon or server activity...${ANSI.reset}`);
      } else {
        serverFeed.slice(-maxOutputLines).forEach(e => {
          colBLines.push(`  ${ANSI.dim}${e.time}${ANSI.reset} ${levelColor(e.level)}[${e.level.padEnd(4)}]${ANSI.reset} ${ANSI.white}${truncate(e.message, maxRightMsg)}${ANSI.reset}`);
        });
      }
    }

    lines.push(`${ANSI.slate}┌─ ${ANSI.white}${ANSI.bold}CONTROLS${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, leftW - 10))}┬─ ${ANSI.white}${ANSI.bold}${colBTitle}${ANSI.reset} ${ANSI.slate}${'─'.repeat(Math.max(0, rightW - colBTitle.length - 5))}┐${ANSI.reset}\x1b[K`);
    const totalRows = Math.max(colALines.length, colBLines.length);
    for (let i = 0; i < totalRows; i++) {
      const leftText = padAnsi(colALines[i] || '', leftW);
      const rightText = colBLines[i] || '';
      lines.push(`${leftText}${ANSI.slate}${colGap}${ANSI.reset}${rightText}\x1b[K`);
    }
    lines.push(`${ANSI.slate}└─${'─'.repeat(leftW)}┴─${'─'.repeat(rightW)}┘${ANSI.reset}\x1b[K`);
  }

  lines.push(`${divider}\x1b[K`);
  rawStdoutWrite(lines.join('\n') + '\x1b[J\n');
  if (rlInstance && !rawKeypadActive) {
    rlInstance.prompt(true);
  }
}

async function handleCommand(trimmed: string): Promise<void> {
  const accounts = lindaMultiSimPool.listPoolAccounts();

  // Universal Navigation: "00" resets directly to ROOT HOME from any submenu/mode
  if (trimmed === '00' || trimmed.toLowerCase() === 'home') {
    campaignMenuMode = false;
    viewSelectMode = false;
    pairingSelectMode = 'none';
    pendingTargetPhone = '';
    pendingTargetAccId = '';
    pushUniqueOutput('INFO', 'Returned to ROOT HOME menu.');
    return;
  }

  // Mode: Campaign Menu Controls
  if (campaignMenuMode) {
    if (trimmed === '0' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'q') {
      campaignMenuMode = false;
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    const { NinaAreaTargetManager } = await import('../services/nina/ninaAreaTargetManager.js');
    const targetMgr = new NinaAreaTargetManager();
    const camp = targetMgr.getOrCreateAreaCampaign('DAMAC_HILLS_2');

    if (trimmed === '1') {
      targetMgr.setCampaignStatus(camp.campaignId, 'running', 'part-1-discovery-greeting');
      targetMgr.setCampaignStatus(camp.campaignId, 'running');
      process.env.LINDA_OUTREACH_PAUSED = 'false';
      const { triggerDh2Part1TickNow } = await import('../services/nina/dh2Part1LiveRunner.js');
      void triggerDh2Part1TickNow();
      pushUniqueOutput('OK', '✓ DH2 Campaign Part 1 is now RUNNING (Live runner triggered + Google Sheets sync active).');
      return;
    }
    if (trimmed === '2') {
      targetMgr.setCampaignStatus(camp.campaignId, 'paused', 'part-1-discovery-greeting');
      targetMgr.setCampaignStatus(camp.campaignId, 'paused');
      process.env.LINDA_OUTREACH_PAUSED = 'true';
      pushUniqueOutput('WARN', '⏸ DH2 Campaign Part 1 is now PAUSED (Sending stopped).');
      return;
    }
    if (trimmed === '3') {
      // Sub-option 3: ETA calculation only
      const { calculateCampaignEta } = await import('../services/whatsapp/anti-ban/dubaiBusinessHoursGuard.js');
      const eta = calculateCampaignEta(camp.pendingCount, 48);
      pushUniqueOutput('INFO', `[DH2 Campaign ETA] Total: ${camp.totalUniqueOwnersCount} owners | Pending: ${eta.pendingCount} | Daily Cap: ${eta.dailyCapacity}/day | Estimated Remaining: ~${eta.remainingDays} days | Completion: ${eta.estimatedCompletionDate}`);
      return;
    }
    if (trimmed === '4') {
      // Sub-option 4: Full phone-by-phone sent/failed delivery stats
      activePanelView = 'stats';
      campaignMenuMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: DH2 Campaign Stats (Phone-by-phone logs)');
      return;
    }
    pushUniqueOutput('WARN', 'Choose: [1] Play Part 1 | [2] Pause Part 1 | [3] Campaign ETA | [4] Phone-by-Phone Stats | [0] Back');
    return;
  }

  // Mode: Select Output Panel View
  if (viewSelectMode) {
    if (trimmed === '0' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'q') {
      viewSelectMode = false;
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    if (trimmed === '1') {
      activePanelView = 'all';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: All (Multi-Panel)');
      return;
    }
    if (trimmed === '2') {
      activePanelView = 'nodemon';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: Nodemon & Server Logs');
      return;
    }
    if (trimmed === '3') {
      activePanelView = 'accounts';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: WhatsApp Fleet');
      return;
    }
    if (trimmed === '4') {
      activePanelView = 'linda';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: AI Linda');
      return;
    }
    if (trimmed === '5') {
      activePanelView = 'sanctum';
      viewSelectMode = false;
      pushUniqueOutput('OK', `Output Panel switched to: Sanctum (${activeAgent.toUpperCase()})`);
      return;
    }
    if (trimmed === '6') {
      activePanelView = 'stats';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: DH2 Campaign Stats');
      return;
    }
    if (trimmed === '7') {
      activePanelView = 'nina_drafts';
      viewSelectMode = false;
      pushUniqueOutput('OK', 'Output Panel switched to: AI Nina Pending Drafts (PENDING_MD_APPROVAL)');
      return;
    }
    pushUniqueOutput('WARN', 'Choose [1] All | [2] Nodemon | [3] Accounts | [4] Linda | [5] Sanctum | [6] Stats | [7] Nina Drafts | [0] Back');
    return;
  }

  // Mode 1: Select role category
  if (pairingSelectMode === 'category') {
    if (trimmed === '0' || trimmed.toLowerCase() === 'cancel' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'q') {
      pairingSelectMode = 'none';
      pushUniqueOutput('INFO', 'Returned to ROOT menu.');
      return;
    }
    if (trimmed === '1') {
      selectedCategory = 'master';
      pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'Master Closers category selected.');
      return;
    }
    if (trimmed === '2') {
      selectedCategory = 'employee';
      pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'Employees / Agents category selected.');
      return;
    }
    if (trimmed === '3') {
      selectedCategory = 'servant';
      pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'Hunters / Servants category selected.');
      return;
    }
    if (trimmed === '4') {
      selectedCategory = 'all';
      pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'All accounts category selected.');
      return;
    }
    if (trimmed === '5') {
      selectedCategory = 'master';
      pairingSelectMode = 'manual_phone';
      pushUniqueOutput('INFO', 'Enter phone number for new Master account:');
      return;
    }
    pushUniqueOutput('WARN', 'Choose [1] Master | [2] Employee | [3] Hunter | [4] All | [5] Manual | [0] Cancel');
    return;
  }

  // Mode 2: Select account to pair from list
  if (pairingSelectMode === 'account_list') {
    if (trimmed === '0' || trimmed.toLowerCase() === 'back' || trimmed.toLowerCase() === 'cancel') {
      pairingSelectMode = 'category';
      pushUniqueOutput('INFO', 'Returned to Role Category menu.');
      return;
    }
    if (trimmed.toLowerCase() === 'n' || trimmed.toLowerCase() === 'add') {
      pairingSelectMode = 'manual_phone';
      pushUniqueOutput('INFO', `Enter phone number for new ${selectedCategory.toUpperCase()} account:`);
      return;
    }
    const filtered = selectedCategory === 'all' ? accounts : accounts.filter(a => a.role === selectedCategory);
    const selectedIdx = parseInt(trimmed, 10);
    if (!Number.isNaN(selectedIdx) && selectedIdx >= 1 && selectedIdx <= filtered.length) {
      const targetAcc = filtered[selectedIdx - 1];
      pendingTargetAccId = targetAcc.id;
      pendingTargetPhone = targetAcc.phoneNumber.replace(/\D/g, '');
      pairingSelectMode = 'method_choice';
      pushUniqueOutput('INFO', `[${pendingTargetAccId}] +${pendingTargetPhone} selected. Choose method: [1] Pairing Code | [2] QR Code`);
      return;
    }
    pushUniqueOutput('WARN', `Invalid selection "${trimmed}". Choose 1-${filtered.length}, "n" to add, or "0" back.`);
    return;
  }

  // Mode 2.5: Method Choice (Pairing Code vs QR Code)
  if (pairingSelectMode === 'method_choice') {
    if (trimmed === '0' || trimmed.toLowerCase() === 'cancel' || trimmed.toLowerCase() === 'back') {
      pairingSelectMode = 'account_list';
      pushUniqueOutput('INFO', 'Returned to account list.');
      return;
    }

    const phone = pendingTargetPhone;
    const accId = pendingTargetAccId;
    pairingSelectMode = 'none';

    if (trimmed === '1') {
      // 1: Phone Pairing Code
      pushUniqueOutput('INFO', `Requesting 8-digit pairing code for [${accId}] +${phone}...`);
      try {
        const result = await lindaMultiSimPool.requestAccountPairingCode(phone);
        pushUniqueOutput('PAIR', `🔑 [${accId}] +${phone} PAIRING CODE: ${result.pairingCode}`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        pushUniqueOutput('ERR', `Pairing failed for +${phone}: ${errMsg}`);
      }
      return;
    }

    if (trimmed === '2') {
      // 2: Small QR Code inside panel
      pushUniqueOutput('INFO', `Fetching small QR code for [${accId}] +${phone}...`);
      try {
        const qrRes = await lindaMultiSimPool.getAccountQr(phone);
        if (qrRes?.isConnected) {
          activeQrDisplay = null;
          pushUniqueOutput('OK', `[${accId}] +${phone} is already linked and ready.`);
        } else if (qrRes?.rawQr) {
          qrcodeTerminal.generate(qrRes.rawQr, { small: true }, (asciiQr: string) => {
            activeQrDisplay = {
              phone,
              lines: asciiQr.split('\n').filter(Boolean),
            };
          });
          activePanelView = 'accounts';
          pushUniqueOutput('PAIR', `✓ Small QR for +${phone} ready in WhatsApp Fleet panel.`);
        } else {
          pushUniqueOutput('WARN', `[${accId}] +${phone} engine not ready yet (${qrRes?.status}). Press [1] again to retry.`);
        }
      } catch (err) {
        pushUniqueOutput('ERR', `QR fetch failed for +${phone}: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    pushUniqueOutput('WARN', 'Please choose: [1] Pairing Code | [2] QR Code | [0] Back');
    return;
  }

  // Mode 3: Manual phone entry
  if (pairingSelectMode === 'manual_phone') {
    if (trimmed === '0' || trimmed.toLowerCase() === 'cancel') {
      pairingSelectMode = 'category';
      return;
    }
    const cleanDigits = trimmed.replace(/[:@].*/, '').replace(/\D/g, '');
    const normalizedDigits = cleanDigits.startsWith('05') && cleanDigits.length === 10
      ? `971${cleanDigits.slice(1)}`
      : cleanDigits;

    if (!normalizedDigits || normalizedDigits.length < 9) {
      pushUniqueOutput('WARN', `Invalid phone "${trimmed}". Enter e.g. 0563616136 or 971563616136 (or 0 to cancel)`);
      return;
    }

    pairingSelectMode = 'none';
    const role = selectedCategory === 'all' ? 'master' : selectedCategory;
    const added = lindaMultiSimPool.addAccount({
      phoneNumber: normalizedDigits,
      role,
      displayName: `${role === 'master' ? 'Master Closer' : role === 'employee' ? 'Employee Agent' : 'Hunter'} (+${normalizedDigits})`,
    });
    pushUniqueOutput('OK', `✓ Added [${added.id}] +${normalizedDigits} as ${role.toUpperCase()}.`);
    pendingTargetAccId = added.id;
    pendingTargetPhone = normalizedDigits;
    pairingSelectMode = 'method_choice';
    pushUniqueOutput('INFO', `Choose pairing method for +${normalizedDigits}: [1] Pairing Code | [2] QR Code`);
    return;
  }

  if (/^campaign\b/i.test(trimmed)) {
    try {
      const { handleCampaignCommand } = await import('../services/whatsapp/mdCampaignCommands.js');
      const out = await handleCampaignCommand(trimmed);
      for (const line of (out || '').split('\n').filter(Boolean)) pushUniqueOutput('INFO', `[Linda Campaign] ${line}`);
    } catch (err) {
      pushUniqueOutput('ERR', `Campaign failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }
  const primary = lindaMultiSimPool.getPrimaryAccount();
  const [rawCmd, ...rest] = trimmed.split(/\s+/);
  const cmd = rawCmd === '1' ? 'pair_menu'
    : rawCmd === '2' ? 'view_menu'
    : rawCmd === '3' ? 'health'
    : rawCmd === '4' ? 'clear'
    : rawCmd === '5' ? 'help'
    : rawCmd === '6' ? 'cycle_agent'
    : rawCmd === '7' ? 'campaign_menu'
    : rawCmd === '0' ? 'q'
    : rawCmd;

  if (cmd === 'campaign_menu') {
    campaignMenuMode = true;
    pushUniqueOutput('INFO', 'Campaign Controls: [1] Play Part 1 | [2] Pause Part 1 | [3] ETA & Stats | [0] Back');
  } else if (cmd === 'pair_menu') {
    pairingSelectMode = 'category';
    pushUniqueOutput('INFO', 'Select Role: [1] Master | [2] Employee | [3] Hunter | [4] All | [5] + Add Number');
  } else if (cmd === 'view_menu') {
    viewSelectMode = true;
    pushUniqueOutput('INFO', 'Select Output Panel: [1] All | [2] Nodemon | [3] Accounts | [4] Linda | [5] Sanctum');
  } else if (cmd === 'cycle_agent') {
    const nextIdx = (AGENTS.indexOf(activeAgent) + 1) % AGENTS.length;
    activeAgent = AGENTS[nextIdx];
  } else if (cmd === 'a' && rest[0]) {
    const candidate = rest[0].toLowerCase() as AgentName;
    if (AGENTS.includes(candidate)) {
      activeAgent = candidate;
    } else {
      pushUniqueOutput('WARN', `Unknown agent "${rest[0]}". Choose: ${AGENTS.join(', ')}`);
    }
  } else if (cmd === 'clear') {
    uniqueServerKeys.clear();
    serverFeed.length = 0;
    for (const ag of AGENTS) {
      agentKeys[ag].clear();
      agentFeeds[ag].length = 0;
    }
    suppressedDuplicates = 0;
    pushUniqueOutput('INFO', 'Server & Agent output feeds cleared.');
  } else if (cmd === 'status') {
    const accounts = lindaMultiSimPool.listPoolAccounts();
    const online = accounts.filter(a => a.isConnected).length;
    pushUniqueOutput('OK', `Status: ${online}/${accounts.length} SIM(s) connected.`);
  } else if (cmd === 'health') {
    const mem = process.memoryUsage();
    pushUniqueOutput('SYS', `Up ${formatUptime(Date.now() - startedAt)} | RSS ${Math.round(mem.rss / 1024 / 1024)}MB | Heap ${Math.round(mem.heapUsed / 1024 / 1024)}MB | Load ${os.loadavg()[0].toFixed(2)}`);
  } else if (cmd === 'sim') {
    const accounts = lindaMultiSimPool.listPoolAccounts();
    pushUniqueOutput('INFO', accounts.map(a => `${a.id}:${a.isConnected ? 'ON' : 'OFF'}(S${a.messagesSent}/R${a.messagesReceived})`).join(' | '));
  } else if (cmd === 'p') {
    const targetPhone = (rest[0] || primary.phoneNumber).replace(/\D/g, '');
    try {
      const result = await lindaMultiSimPool.requestAccountPairingCode(targetPhone);
      pushUniqueOutput('PAIR', `+${targetPhone} pairing code: ${result.pairingCode}`);
    } catch (err) {
      pushUniqueOutput('ERR', `Pairing failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (cmd === 'qr') {
    const targetPhone = (rest[0] || primary.phoneNumber).replace(/\D/g, '');
    try {
      const qrRes = await lindaMultiSimPool.getAccountQr(targetPhone);
      if (qrRes.isConnected) {
        activeQrDisplay = null;
        pushUniqueOutput('INFO', `[+${targetPhone}] Already paired and active.`);
      } else if (qrRes.rawQr) {
        qrcodeTerminal.generate(qrRes.rawQr, { small: true }, (asciiQr: string) => {
          activeQrDisplay = {
            phone: targetPhone,
            lines: asciiQr.split('\n').filter(Boolean),
          };
        });
        activePanelView = 'accounts';
        pushUniqueOutput('PAIR', `Scan QR for +${targetPhone} (WhatsApp → Linked Devices)`);
      } else {
        pushUniqueOutput('WARN', `[+${targetPhone}] QR not ready yet (${qrRes.status}). Press [1] to initialize.`);
      }
    } catch (err) {
      pushUniqueOutput('ERR', `QR error: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (cmd === 's' && rest.length >= 2) {
    const [to, ...msgParts] = rest;
    const best = lindaMultiSimPool.getBestConnectedEngine(primary.phoneNumber);
    if (!best) {
      pushUniqueOutput('WARN', 'No connected WhatsApp engine. Press [1] to pair first.');
    } else {
      try {
        const msgId = await best.engine.sendMessage(to, msgParts.join(' '));
        pushUniqueOutput('SENT', `-> ${to} (id: ${msgId})`);
      } catch (err) {
        pushUniqueOutput('ERR', `Send failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else if (cmd === 'help') {
    pushUniqueOutput('INFO', 'Choices: [1] Pair | [2] Status | [3] Health | [4] Clear | s <phone> <msg> | sim | qr');
  } else {
    pushUniqueOutput('WARN', `Unknown choice "${rawCmd}". Press [5] for help.`);
  }
}

export function getServerStatusSnapshot(): string {
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const online = accounts.filter(a => a.isConnected).length;
  const totalSent = accounts.reduce((s, a) => s + a.messagesSent, 0);
  const totalRecv = accounts.reduce((s, a) => s + a.messagesReceived, 0);
  const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  return [
    `*WHITE CAVES SERVER* (:5001)`,
    `Up: ${formatUptime(Date.now() - startedAt)} | RAM: ${memMb}MB`,
    `SIMs: ${online}/${accounts.length} online | S:${totalSent} R:${totalRecv}`,
    `Dupes suppressed: ${suppressedDuplicates}`,
  ].join('\n');
}

export function getAgentOutputSnapshot(agent: AgentName): string {
  const feed = agentFeeds[agent] || [];
  if (feed.length === 0) {
    return `*AI ${agent.toUpperCase()}*: No recent unique events.`;
  }
  const lines = feed.slice(-5).map(e => `• [${e.time}] [${e.level}] ${e.message}`);
  return `*AI ${agent.toUpperCase()} OUTPUT*\n${lines.join('\n')}`;
}

/**
 * Interactive Server Terminal Dashboard for `npm run dev` / `npm run dev:dashboard`.
 * Intercepts console logs, deduplicates repeating lines, clears terminal on update, and separates Input & Output panels.
 */
export function attachLindaInteractiveTerminal(): void {
  if (attached) return;
  attached = true;

  interceptConsoleLogs();
  const primary = lindaMultiSimPool.getPrimaryAccount();
  pushUniqueOutput('SYS', `Server booted on :${process.env.PORT || '5001'} (Master +${primary.phoneNumber.replace(/\D/g, '')})`);

  if (process.stdin.isTTY) {
    try {
      readline.emitKeypressEvents(process.stdin);
      if (typeof process.stdin.setRawMode === 'function') {
        process.stdin.setRawMode(true);
        rawKeypadActive = true;
      }
    } catch {
      rawKeypadActive = false;
    }
  }

  if (rawKeypadActive) {
    process.stdin.resume();
    process.stdin.on('keypress', async (str: string, key: readline.Key) => {
      if (key?.ctrl && key.name === 'c') {
        process.stdin.setRawMode?.(false);
        process.exit(0);
      }
      if (key?.name === 'escape') {
        inputBuffer = '';
        if (pairingSelectMode !== 'none' || viewSelectMode) {
          pairingSelectMode = 'none';
          viewSelectMode = false;
          pushUniqueOutput('INFO', 'Menu reset.');
        }
        renderDashboard();
        return;
      }
      if (key?.name === 'backspace') {
        inputBuffer = inputBuffer.slice(0, -1);
        renderDashboard();
        return;
      }
      if (key?.name === 'return' || key?.name === 'enter') {
        const trimmed = inputBuffer.trim();
        inputBuffer = '';
        if (trimmed) {
          const t0 = Date.now();
          lastInputCommand = trimmed;
          await handleCommand(trimmed);
          lastCommandMs = Date.now() - t0;
        }
        renderDashboard();
        return;
      }
      // Input is accumulated until user presses Enter to confirm.
      // In main menu with empty buffer, 1-6/0 triggers choice mode immediately without auto-submitting.
      if (str && !key?.ctrl && !key?.meta) {
        inputBuffer += str;
        renderDashboard();
      }
    });
  } else {
    rlInstance = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: `${ANSI.red}${ANSI.bold}choice>${ANSI.reset} `,
    });

    rlInstance.on('line', async (line: string) => {
      const t0 = Date.now();
      const trimmed = line.trim();
      if (!trimmed) {
        renderDashboard();
        return;
      }
      lastInputCommand = trimmed;
      await handleCommand(trimmed);
      lastCommandMs = Date.now() - t0;
      renderDashboard();
    });
  }

  renderDashboard();
  setInterval(() => {
    tickCount += 1;
    // Don't refresh screen while user is typing in raw keypad mode to avoid wiping input line
    if (!inputBuffer && pairingSelectMode === 'none' && !viewSelectMode) {
      renderDashboard();
    }
  }, 2000).unref();
}
