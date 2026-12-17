/**
 * fleetTui.ts — Unified Interactive TUI (`npm run tui`) for White-Caves-Server (:5000).
 * Dual Input Modes:
 *  1. Keypad Hotkeys (1-9 when input buffer is empty)
 *  2. Command-Prompt & Multi-Agent Chat (`aegis@white-caves:5000> `)
 * AEG-042 (<350 lines) | AEG-046 (OOP CLI Runner)
 */

import readline from 'node:readline';
import {
  buildDynamicMenu,
  findMenuItemByKey,
  getCurrentDubaiGstWindow,
  type TuiMenuItem,
} from './tuiMenuRegistry.fp.js';
import {
  isKeypadShortcutKey,
  parseKeypadShortcut,
  parseSubmittedInput,
} from './tuiInputParser.fp.js';
import { TuiServerChatService } from './tuiServerChat.service.js';
import type { RegisteredAgentProfile } from '../../server/services/ai/agentCommandRouter.service.js';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[38;2;239;68;68m',
  green: '\x1b[32m',
  amber: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  white: '\x1b[97m',
  slate: '\x1b[90m',
} as const;

const SLASH_COMMANDS = ['/help', '/menu', '/agents', '/fleet', '/status', '/reconnect', '/api', '/clear', '/exit'];
const PORT = Number(process.env.PORT ?? 5000);
const client = new TuiServerChatService(PORT);

let serverOnline = false;
let masterStatus = 'UNKNOWN';
let masterMaskedPhone = '***0056';
let readySims = 0;
let totalSims = 0;
let activeTab: 'CHAT' | 'FLEET' = 'CHAT';
let agents: readonly RegisteredAgentProfile[] = [];
let inputBuffer = '';
const history: string[] = [];
let historyIdx = -1;
let pendingConfirm: { agentSlug: string; message: string; summary: string } | null = null;
const outputLines: string[] = [
  `${C.cyan}${C.bold}AEGIS V6.0 Unified TUI${C.reset} — Press ${C.amber}1-9${C.reset} for instant menu or type ${C.green}/help${C.reset} / ${C.magenta}@zoe${C.reset}.`,
];

function pushOutput(line: string): void {
  const ts = new Date().toISOString().slice(11, 19);
  outputLines.push(`${C.slate}[${ts}]${C.reset} ${line}`);
  if (outputLines.length > 100) outputLines.shift();
}

function getMenu(): readonly TuiMenuItem[] {
  return buildDynamicMenu({
    serverPort: PORT,
    serverOnline,
    masterStatus,
    masterMaskedPhone,
    gstWindowLabel: getCurrentDubaiGstWindow(),
    activeAgentCount: agents.length,
    readySims,
    totalSims,
  });
}

function render(): void {
  const cols = Math.max(80, process.stdout.columns ?? 120);
  const menu = getMenu();
  const statusDot = serverOnline ? `${C.green}● ONLINE${C.reset}` : `${C.red}● OFFLINE${C.reset}`;
  const header = `${C.red}${C.bold} WHITE CAVES AEGIS TUI ${C.reset}  ${statusDot}  ${C.slate}|${C.reset}  Port :${PORT}  ${C.slate}|${C.reset}  WA ${masterMaskedPhone}: ${C.amber}${masterStatus}${C.reset}  ${C.slate}|${C.reset}  GST: ${C.cyan}${getCurrentDubaiGstWindow()}${C.reset}  ${C.slate}|${C.reset}  Tab: ${C.bold}${activeTab}${C.reset}`;
  const divider = `${C.slate}${'─'.repeat(Math.min(cols, 120))}${C.reset}`;

  const menuLines = menu.map((item) => {
    const badge = item.badge ? ` ${C.dim}[${item.badge}]${C.reset}` : '';
    return `  ${C.amber}${C.bold}[${item.key}]${C.reset} ${C.white}${item.label}${C.reset}${badge}`;
  });

  const visibleOutput = outputLines.slice(-14);
  const confirmBanner = pendingConfirm
    ? `\n${C.amber}${C.bold}⚠ CONFIRM ACTION [Y/N]:${C.reset} ${pendingConfirm.summary}`
    : '';
  const promptLine = `\n${C.red}aegis@white-caves:${PORT}>${C.reset} ${inputBuffer}`;

  process.stdout.write(
    '\x1b[2J\x1b[H' +
      [header, divider, `${C.bold}KEYPAD MENU (Press 1-9 when prompt is empty):${C.reset}`, ...menuLines, divider, `${C.bold}OUTPUT & MULTI-AGENT CHAT:${C.reset}`, ...visibleOutput, divider + confirmBanner + promptLine].join('\n'),
  );
}

async function refreshState(): Promise<void> {
  const [health, agentList] = await Promise.all([client.fetchFleetHealth(), client.fetchAgents()]);
  serverOnline = health.online;
  masterStatus = health.masterStatus;
  masterMaskedPhone = health.masterMaskedPhone;
  readySims = health.readySims;
  totalSims = health.totalSims;
  if (agentList.length > 0) agents = agentList;
  render();
}

async function executeMenuKey(key: string): Promise<void> {
  const item = findMenuItemByKey(getMenu(), key);
  if (!item) return;
  switch (item.action) {
    case 'HEALTH_REFRESH':
      await refreshState();
      pushOutput(`${C.green}Fleet health refreshed:${C.reset} ${readySims}/${totalSims} READY.`);
      break;
    case 'MASTER_RECONNECT':
      pushOutput(`${C.amber}Requesting Master WA reconnect...${C.reset}`);
      await client.callApi('POST', '/api/whatsapp/fleet/master/reconnect');
      await refreshState();
      break;
    case 'GST_SCHEDULE_CHECK':
      pushOutput(`${C.cyan}Dubai GST Window:${C.reset} ${getCurrentDubaiGstWindow()} (Active: 08:00-20:00, Break: 13:30-15:00, Rest: 23:00-07:30).`);
      break;
    case 'LIST_AGENTS':
      await refreshState();
      pushOutput(`${C.magenta}Agents (${agents.length}):${C.reset} ${agents.map((a) => `@${a.slug}`).join(', ') || '@zoe, @aegis, @linda, @nina, @diana, @daisy, @yamina, @dina, @mary'}`);
      break;
    case 'TOGGLE_TAB':
      activeTab = activeTab === 'CHAT' ? 'FLEET' : 'CHAT';
      pushOutput(`Switched output tab to ${C.bold}${activeTab}${C.reset}.`);
      break;
    case 'CLEAR_OUTPUT':
      outputLines.length = 0;
      pushOutput('Output cleared.');
      break;
    default:
      pushOutput(`${C.cyan}[Menu ${item.key}]${C.reset} ${item.label} triggered.`);
  }
  render();
}

async function handleSubmitted(raw: string): Promise<void> {
  const parsed = parseSubmittedInput(raw, Boolean(pendingConfirm));
  if (parsed.kind === 'EMPTY') return;
  if (parsed.kind === 'CONFIRM_REPLY' && pendingConfirm) {
    const target = pendingConfirm;
    pendingConfirm = null;
    if (!parsed.approved) {
      pushOutput(`${C.amber}Cancelled:${C.reset} ${target.summary}`);
      render();
      return;
    }
    const res = await client.sendAgentChat(target.agentSlug, target.message, true);
    pushOutput(res ? `${C.green}[${res.agentName}]${C.reset} ${res.replyText}` : `${C.red}Failed to execute confirmed action.${C.reset}`);
    render();
    return;
  }
  if (parsed.kind === 'SLASH_COMMAND') {
    if (parsed.command === 'exit') {
      process.stdout.write('\n');
      process.exit(0);
    }
    if (parsed.command === 'clear') {
      outputLines.length = 0;
      render();
      return;
    }
    if (parsed.command === 'help') {
      pushOutput(`Commands: ${SLASH_COMMANDS.join(', ')} | Chat: @zoe, @linda, @nina, @diana, @daisy, @yamina, @dina, @mary, @aegis`);
      render();
      return;
    }
    if (parsed.command === 'agents') {
      await executeMenuKey('7');
      return;
    }
    if (parsed.command === 'menu' || parsed.command === 'status' || parsed.command === 'fleet') {
      await refreshState();
      return;
    }
    if (parsed.command === 'reconnect') {
      await executeMenuKey('2');
      return;
    }
    if (parsed.command === 'api' && parsed.args.length >= 2) {
      const [method, apiPath, ...rest] = parsed.args;
      const body = rest.length ? JSON.parse(rest.join(' ')) : undefined;
      const res = await client.callApi(method, apiPath, body);
      pushOutput(`${C.cyan}API ${method.toUpperCase()} ${apiPath}${C.reset} -> HTTP ${res.status}`);
      render();
      return;
    }
    pushOutput(`${C.amber}Unknown command:${C.reset} ${parsed.raw}. Type /help.`);
    render();
    return;
  }
  if (parsed.kind === 'AGENT_CHAT') {
    const res = await client.sendAgentChat(parsed.agentSlug, parsed.message, false);
    if (!res) {
      pushOutput(`${C.red}Server :${PORT} unreachable.${C.reset}`);
    } else {
      pushOutput(`${C.magenta}[${res.agentName}]${C.reset} ${res.replyText}`);
      if (res.proposedAction?.requiresConfirmation) {
        pendingConfirm = { agentSlug: res.slug, message: parsed.message, summary: res.proposedAction.summary };
      }
    }
    render();
  }
}

function handleTabAutocomplete(): void {
  if (inputBuffer.startsWith('/')) {
    const match = SLASH_COMMANDS.find((c) => c.startsWith(inputBuffer));
    if (match) inputBuffer = `${match} `;
  } else if (inputBuffer.startsWith('@')) {
    const slug = inputBuffer.slice(1).toLowerCase();
    const match = agents.find((a) => a.slug.startsWith(slug));
    if (match) inputBuffer = `@${match.slug} `;
  }
}

async function main(): Promise<void> {
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  await refreshState();

  process.stdin.on('keypress', (str: string, key: readline.Key) => {
    if (key.ctrl && key.name === 'c') {
      process.stdout.write('\n');
      process.exit(0);
    }
    if (key.name === 'return') {
      const cmd = inputBuffer;
      if (cmd.trim()) {
        history.unshift(cmd);
        historyIdx = -1;
      }
      inputBuffer = '';
      void handleSubmitted(cmd);
      return;
    }
    if (key.name === 'backspace') {
      inputBuffer = inputBuffer.slice(0, -1);
      render();
      return;
    }
    if (key.name === 'tab') {
      handleTabAutocomplete();
      render();
      return;
    }
    if (key.name === 'up' && history.length > 0) {
      historyIdx = Math.min(historyIdx + 1, history.length - 1);
      inputBuffer = history[historyIdx] ?? '';
      render();
      return;
    }
    if (key.name === 'down') {
      historyIdx = Math.max(historyIdx - 1, -1);
      inputBuffer = historyIdx === -1 ? '' : (history[historyIdx] ?? '');
      render();
      return;
    }
    if (str && isKeypadShortcutKey(str, inputBuffer)) {
      const parsed = parseKeypadShortcut(str);
      if (parsed.kind === 'KEYPAD_SHORTCUT') void executeMenuKey(parsed.key);
      return;
    }
    if (str && !key.ctrl && !key.meta) {
      inputBuffer += str;
      render();
    }
  });
}

void main();
