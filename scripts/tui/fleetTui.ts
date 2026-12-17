/**
 * fleetTui.ts — Interactive Split-Panel TUI Runner (`npm run tui`).
 * Left 1/4: Phone Keypad Menu (1-9, 0 Back, 00 Home, Up/Down + Enter, typed commands).
 * Right 3/4: Live Fleet Health & Socket.IO / HTTP Telemetry from http://127.0.0.1:5000.
 * AEG-042 (<350 lines) | AEG-046 (Stateful CLI Runner)
 */

import readline from 'node:readline';
import {
  createInitialKeypadState,
  executeSelectedMenuItem,
  getActiveMenuItems,
  handleKeypadKey,
  moveSelection,
  type KeypadNavState,
  type TuiActionId,
} from './tuiKeypadNav.fp.js';
import {
  renderSplitScreen,
  type TuiFleetSummary,
  type TuiInputMode,
  type TuiOutputTab,
  type TuiRenderModel,
  type TuiSimRow,
} from './tuiLayout.fp.js';
import { maskSensitiveTelemetry } from './tuiCommands.fp.js';

const SERVER_PORT = Number(process.env.PORT ?? 5000);
const SERVER_URL = process.env.SERVER_URL ?? `http://127.0.0.1:${SERVER_PORT}`;
const BASE_URL = process.env.FLEET_API_URL ?? `${SERVER_URL}/api/whatsapp/fleet`;

let navState: KeypadNavState = createInitialKeypadState();
let promptMode: string | null = null;
let inputMode: TuiInputMode = 'KEYPAD';
let outputTab: TuiOutputTab = 'FLEET';
let scrollOffset = 0;
let serverOnline = false;
const commandHistory: string[] = [];
let historyIndex = -1;
let summary: TuiFleetSummary = { total: 0, ready: 0, syncing: 0, needsPairing: 0, underReview: 0, disconnected: 0 };
let masterStatus = 'UNKNOWN';
let masterSchedule: {
  scheduleState: string;
  isWorkAllowed: boolean;
  nextTransitionAtGst: string;
  queuedOffHoursInboundCount: number;
} | null = null;
let sims: TuiSimRow[] = [];
const logs: string[] = [`TUI initialized. Connecting to :${SERVER_PORT}...`];

function pushLog(msg: string): void {
  const ts = new Date().toISOString().slice(11, 19);
  logs.push(`[${ts}] ${msg}`);
  if (logs.length > 80) logs.shift();
  scrollOffset = 0;
}

function render(): void {
  const model: TuiRenderModel = {
    navState,
    summary,
    masterStatus,
    masterSchedule,
    sims,
    logs,
    promptMode,
    serverPort: SERVER_PORT,
    serverOnline,
    outputTab,
    scrollOffset,
    inputMode: promptMode ? 'PROMPT' : inputMode,
  };
  const cols = process.stdout.columns ?? 120;
  process.stdout.write('\x1b[2J\x1b[H' + renderSplitScreen(model, cols) + '\n');
}

async function fetchHealth(): Promise<void> {
  try {
    const res = await fetch(`${BASE_URL}/health`);
    serverOnline = res.ok;
    const json = (await res.json()) as {
      data?: {
        summary?: TuiFleetSummary;
        masterAccount?: { status?: string } | null;
        masterSchedule?: typeof masterSchedule;
        secondarySims?: TuiSimRow[];
        sims?: TuiSimRow[];
      };
    };
    const data = json.data;
    if (data?.summary) summary = data.summary;
    masterStatus = data?.masterAccount?.status ?? 'DISCONNECTED';
    masterSchedule = data?.masterSchedule ?? null;
    const combined: TuiSimRow[] = [];
    if (data?.masterAccount) combined.push(data.masterAccount as TuiSimRow);
    if (Array.isArray(data?.secondarySims)) combined.push(...data.secondarySims);
    else if (Array.isArray(data?.sims)) combined.push(...data.sims);
    sims = combined;
    navState = {
      ...navState,
      sims: combined.map((s) => ({
        simId: s.simId,
        maskedId: s.maskedId,
        status: s.status,
      })),
    };
    pushLog(`Health synced: ${summary.ready}/${summary.total} READY`);
  } catch (err) {
    serverOnline = false;
    pushLog(`Health fetch failed: ${err instanceof Error ? err.message : 'network error'}`);
  }
  render();
}

async function postAction(endpoint: string, label: string, body?: Record<string, unknown>): Promise<void> {
  pushLog(`Executing ${label}...`);
  render();
  try {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as {
      success?: boolean;
      error?: string;
      message?: string;
      code?: string;
    };
    pushLog(
      json.success
        ? `${label} OK`
        : `${label} ERR: ${json.message ?? json.error ?? json.code ?? res.status}`,
    );
  } catch (err) {
    pushLog(`${label} failed: ${err instanceof Error ? err.message : 'error'}`);
  }
  await fetchHealth();
}

async function runAction(action: TuiActionId): Promise<void> {
  switch (action) {
    case 'RECOVER_MASTER':
      await postAction('/master/recover', 'Recover Master');
      break;
    case 'RECONNECT_ALL':
      await postAction('/reconnect-all', 'Reconnect All');
      break;
    case 'REFRESH_HEALTH':
      await fetchHealth();
      break;
    case 'PAIR_PROMPT':
      promptMode = 'PAIR simId';
      navState = { ...navState, inputBuffer: '' };
      render();
      break;
    case 'PAIR_SIM': {
      const selected = getActiveMenuItems(navState)[navState.selectedIndex];
      if (selected?.simId) {
        const recoverEndpoint =
          selected.simId === 'session-master'
            ? '/master/recover'
            : `/${encodeURIComponent(selected.simId)}/recover`;
        pushLog(`Checking saved session for ${selected.label} before pairing...`);
        render();
        try {
          const recRes = await fetch(`${BASE_URL}${recoverEndpoint}`, { method: 'POST' });
          const recJson = (await recRes.json()) as { success?: boolean; data?: { status?: string } };
          if (recJson.success && recJson.data?.status === 'READY') {
            pushLog(`${selected.label} recovered from saved session!`);
            await fetchHealth();
            break;
          }
        } catch {
          // Fall through to 8-digit pairing
        }
        await postAction(`/${encodeURIComponent(selected.simId)}/pair`, `Pair ${selected.label}`, { method: 'code' });
      }
      break;
    }
    case 'CLEAR_REVIEW_SIM': {
      const selected = getActiveMenuItems(navState)[navState.selectedIndex];
      if (selected?.simId) {
        await postAction(`/${encodeURIComponent(selected.simId)}/cooldown/reset`, `Reset ${selected.label}`);
      }
      break;
    }
    case 'CLEAR_REVIEW':
      promptMode = 'RESET simId';
      navState = { ...navState, inputBuffer: '' };
      render();
      break;
    case 'CLEAR_OUTPUT':
      logs.length = 0;
      pushLog('Output cleared.');
      render();
      break;
    case 'CHROMIUM_HYGIENE':
      await postAction('/master/recover', 'Chromium Hygiene + Recover');
      break;
    case 'AEGIS_HEALTH':
      await fetchHealth();
      break;
    case 'QUIT':
      cleanupAndExit(0);
      break;
    default:
      render();
  }
}

async function queryServerEndpoint(endpointPath: string): Promise<void> {
  const normalized = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  pushLog(`GET ${normalized}...`);
  outputTab = 'LOGS';
  render();
  try {
    const res = await fetch(`${SERVER_URL}${normalized}`);
    serverOnline = true;
    const raw = await res.json().catch(() => ({ status: res.status }));
    const masked = maskSensitiveTelemetry(raw);
    const compact = JSON.stringify(masked);
    pushLog(`HTTP ${res.status} ${normalized}: ${compact.slice(0, 140)}`);
  } catch (err) {
    serverOnline = false;
    pushLog(`GET ${normalized} failed: ${err instanceof Error ? err.message : 'network error'}`);
  }
  render();
}

async function submitPromptInput(raw: string): Promise<void> {
  const val = raw.trim();
  const mode = promptMode;
  promptMode = null;
  inputMode = 'KEYPAD';
  navState = { ...navState, inputBuffer: '' };
  if (!val) {
    render();
    return;
  }
  if (mode === 'PAIR simId') {
    await postAction(`/${encodeURIComponent(val)}/pair`, `Pair ${val}`, { method: 'code' });
  } else if (mode === 'RESET simId') {
    await postAction(`/${encodeURIComponent(val)}/cooldown/reset`, `Reset ${val}`);
  } else {
    commandHistory.unshift(val);
    if (commandHistory.length > 20) commandHistory.pop();
    historyIndex = -1;
    if (val === 'q' || val === 'quit') cleanupAndExit(0);
    else if (val === 'clear') {
      logs.length = 0;
      pushLog('Output cleared.');
      render();
    } else if (val === 'help') {
      outputTab = 'LOGS';
      pushLog('Commands: /api/... | health | aegis | pair <id> | reset <id> | clear | q');
      render();
    } else if (val === 'health') await queryServerEndpoint('/api/health');
    else if (val === 'aegis') await queryServerEndpoint('/api/aegis/health');
    else if (val.startsWith('/')) await queryServerEndpoint(val);
    else if (val.startsWith('pair ')) {
      const id = val.slice(5).trim();
      if (id) await postAction(`/${encodeURIComponent(id)}/pair`, `Pair ${id}`, { method: 'code' });
    } else if (val.startsWith('reset ')) {
      const id = val.slice(6).trim();
      if (id) await postAction(`/${encodeURIComponent(id)}/cooldown/reset`, `Reset ${id}`);
    } else {
      pushLog(`Unknown command: ${val} (type 'help')`);
      render();
    }
  }
}

function cleanupAndExit(code = 0): void {
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdout.write('\x1b[?25h\n');
  process.exit(code);
}

function start(): void {
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdout.write('\x1b[?25l');

  process.stdin.on('keypress', (str: string, key: readline.Key) => {
    if (key.ctrl && key.name === 'c') cleanupAndExit(0);

    if (promptMode || inputMode === 'COMMAND') {
      if (key.name === 'return') {
        void submitPromptInput(navState.inputBuffer);
      } else if (key.name === 'escape') {
        promptMode = null;
        inputMode = 'KEYPAD';
        historyIndex = -1;
        navState = { ...navState, inputBuffer: '' };
        render();
      } else if (key.name === 'backspace') {
        navState = { ...navState, inputBuffer: navState.inputBuffer.slice(0, -1) };
        render();
      } else if (key.name === 'up' && inputMode === 'COMMAND' && commandHistory.length > 0) {
        historyIndex = Math.min(commandHistory.length - 1, historyIndex + 1);
        navState = { ...navState, inputBuffer: commandHistory[historyIndex] ?? '' };
        render();
      } else if (key.name === 'down' && inputMode === 'COMMAND') {
        historyIndex = Math.max(-1, historyIndex - 1);
        navState = { ...navState, inputBuffer: historyIndex >= 0 ? (commandHistory[historyIndex] ?? '') : '' };
        render();
      } else if (str && /^[\w\-+/.,: ]$/.test(str)) {
        navState = { ...navState, inputBuffer: navState.inputBuffer + str };
        render();
      }
      return;
    }

    if (key.name === 'tab') {
      outputTab = outputTab === 'FLEET' ? 'LOGS' : 'FLEET';
      render();
      return;
    }
    if (key.name === 'pageup' || str === '[') {
      scrollOffset = Math.min(Math.max(0, logs.length - 1), scrollOffset + 3);
      render();
      return;
    }
    if (key.name === 'pagedown' || str === ']') {
      scrollOffset = Math.max(0, scrollOffset - 3);
      render();
      return;
    }
    if (str === ':' || str === '/') {
      inputMode = 'COMMAND';
      navState = { ...navState, inputBuffer: str === '/' ? '/' : '' };
      render();
      return;
    }

    if (key.name === 'up') {
      navState = moveSelection(navState, -1);
      render();
      return;
    }
    if (key.name === 'down') {
      navState = moveSelection(navState, 1);
      render();
      return;
    }
    if (key.name === 'return') {
      const { nextState, executedAction } = executeSelectedMenuItem(navState);
      navState = nextState;
      if (executedAction) void runAction(executedAction);
      else render();
      return;
    }
    if (str) {
      const { nextState, executedAction } = handleKeypadKey(navState, str);
      navState = nextState;
      if (executedAction) void runAction(executedAction);
      else render();
    }
  });

  process.on('SIGINT', () => cleanupAndExit(0));
  process.on('SIGTERM', () => cleanupAndExit(0));

  void fetchHealth();
  setInterval(() => void fetchHealth(), 5000).unref();
}

start();
