/**
 * tuiLayout.fp.ts — Pure Split-Panel ANSI Layout & Renderer for `npm run tui`.
 * Left Panel: 25% (1/4 width) Phone Keypad Menu & Input Box.
 * Right Panel: 75% (3/4 width) Live Output & Fleet Telemetry.
 * AEG-042 (<350 lines) | AEG-043-P (E.164 masking) | AEG-046 (Pure FP)
 */

import {
  getActiveMenuItems,
  getBreadcrumb,
  type KeypadNavState,
} from './tuiKeypadNav.fp.js';

export const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  inverse: '\x1b[7m',
  crimson: '\x1b[38;2;227;30;36m', // #E31E24 White Caves Crimson
  emerald: '\x1b[32m',
  amber: '\x1b[33m',
  cyan: '\x1b[36m',
  slate: '\x1b[90m',
  white: '\x1b[97m',
} as const;

export interface SplitDimensions {
  totalWidth: number;
  leftWidth: number;
  rightWidth: number;
}

export interface TuiSimRow {
  phoneDigits: string;
  role?: string;
  status: string;
  maskedPhone?: string;
  pairingCode?: string | null;
  reviewGuardReason?: string | null;
}

export interface TuiFleetSummary {
  total: number;
  ready: number;
  syncing: number;
  needsPairing: number;
  underReview: number;
  disconnected: number;
}

export type TuiOutputTab = 'FLEET' | 'LOGS';
export type TuiInputMode = 'KEYPAD' | 'COMMAND' | 'PROMPT';

export interface TuiMasterSchedule {
  scheduleState: string;
  isWorkAllowed: boolean;
  nextTransitionAtGst: string;
  queuedOffHoursInboundCount: number;
}

export interface TuiRenderModel {
  navState: KeypadNavState;
  summary: TuiFleetSummary;
  masterStatus: string;
  masterSchedule?: TuiMasterSchedule | null;
  sims: readonly TuiSimRow[];
  logs: readonly string[];
  promptMode: string | null;
  serverPort?: number;
  serverOnline?: boolean;
  outputTab?: TuiOutputTab;
  scrollOffset?: number;
  inputMode?: TuiInputMode;
}

export function computeSplitDimensions(columns = 120): SplitDimensions {
  const safeTotal = Math.max(80, columns);
  const leftWidth = Math.max(20, Math.floor(safeTotal * 0.25));
  const rightWidth = Math.max(40, safeTotal - leftWidth - 1);
  return { totalWidth: safeTotal, leftWidth, rightWidth };
}

export function maskE164Phone(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '***0000';
  return `***${digits.slice(-4).padStart(4, '0')}`;
}

export function colorForStatus(status: string): string {
  switch (status.toUpperCase()) {
    case 'READY':
      return ANSI.emerald;
    case 'SYNCING':
    case 'UNDER_REVIEW':
    case 'RECOVERING':
      return ANSI.amber;
    case 'NEEDS_PAIRING':
    case 'PAIRING':
      return ANSI.cyan;
    default:
      return ANSI.crimson;
  }
}

function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

export function padVisible(str: string, width: number): string {
  const visibleLen = stripAnsi(str).length;
  if (visibleLen >= width) {
    return stripAnsi(str).slice(0, Math.max(0, width - 1)) + ' ';
  }
  return str + ' '.repeat(width - visibleLen);
}

export function renderLeftPanelLines(
  navState: KeypadNavState,
  leftWidth: number,
  promptMode: string | null,
  inputMode: TuiInputMode = 'KEYPAD',
): string[] {
  const inner = Math.max(16, leftWidth - 2);
  const items = getActiveMenuItems(navState);
  const lines: string[] = [];

  lines.push(`${ANSI.crimson}${ANSI.bold}┌${'─'.repeat(inner)}┐${ANSI.reset}`);
  lines.push(
    `${ANSI.crimson}│${ANSI.reset}${padVisible(
      ` ${ANSI.bold}KEYPAD: ${getBreadcrumb(navState)}${ANSI.reset}`,
      inner,
    )}${ANSI.crimson}│${ANSI.reset}`,
  );
  lines.push(`${ANSI.slate}├${'─'.repeat(inner)}┤${ANSI.reset}`);

  items.forEach((item, idx) => {
    const isSelected = idx === navState.selectedIndex;
    const prefix = isSelected ? '> ' : '  ';
    const rawLabel = `${prefix}[${item.key}] ${item.label}`;
    const styled = isSelected
      ? `${ANSI.inverse}${ANSI.bold}${padVisible(rawLabel, inner)}${ANSI.reset}`
      : padVisible(rawLabel, inner);
    lines.push(`${ANSI.slate}│${ANSI.reset}${styled}${ANSI.slate}│${ANSI.reset}`);
  });

  lines.push(`${ANSI.slate}├${'─'.repeat(inner)}┤${ANSI.reset}`);
  const modeTag = promptMode
    ? `${ANSI.cyan}PROMPT (${promptMode})${ANSI.reset}`
    : inputMode === 'COMMAND'
      ? `${ANSI.amber}CMD/API${ANSI.reset}`
      : `${ANSI.emerald}KEYPAD${ANSI.reset}`;
  lines.push(
    `${ANSI.slate}│${ANSI.reset}${padVisible(` INPUT [${modeTag}]`, inner)}${ANSI.slate}│${ANSI.reset}`,
  );
  const inputLabel = promptMode || inputMode === 'COMMAND'
    ? ` ${ANSI.cyan}> ${navState.inputBuffer}_${ANSI.reset}`
    : ` ${ANSI.dim}${navState.inputBuffer || ':cmd  /api  [Tab]View  [/]Scroll'}${ANSI.reset}`;
  lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(inputLabel, inner)}${ANSI.slate}│${ANSI.reset}`);
  lines.push(`${ANSI.crimson}└${'─'.repeat(inner)}┘${ANSI.reset}`);

  return lines;
}

export function formatMasterScheduleLine(schedule?: TuiMasterSchedule | null): string | null {
  if (!schedule) return null;
  const stateColor = schedule.isWorkAllowed ? ANSI.emerald : ANSI.amber;
  const workTag = schedule.isWorkAllowed ? 'WORK_ALLOWED' : 'OFF_HOURS';
  return ` Schedule: ${stateColor}${schedule.scheduleState}${ANSI.reset} (${workTag}) | Next: ${ANSI.cyan}${schedule.nextTransitionAtGst}${ANSI.reset} | Queued: ${ANSI.bold}${schedule.queuedOffHoursInboundCount}${ANSI.reset}`;
}

export function renderRightPanelLines(
  model: TuiRenderModel,
  rightWidth: number,
): string[] {
  const inner = Math.max(36, rightWidth - 2);
  const { summary, masterStatus, sims, logs } = model;
  const port = model.serverPort ?? 5000;
  const onlineTag =
    model.serverOnline === undefined
      ? ''
      : model.serverOnline
        ? ` | ${ANSI.emerald}ONLINE :${port}${ANSI.reset}`
        : ` | ${ANSI.crimson}OFFLINE :${port}${ANSI.reset}`;
  const tab = model.outputTab ?? 'FLEET';
  const scroll = Math.max(0, model.scrollOffset ?? 0);
  const lines: string[] = [];

  lines.push(`${ANSI.slate}┌${'─'.repeat(inner)}┐${ANSI.reset}`);
  const header = ` ${ANSI.crimson}${ANSI.bold}WHITE CAVES SERVER${ANSI.reset}${onlineTag} | Master: ${colorForStatus(masterStatus)}${masterStatus}${ANSI.reset}`;
  lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(header, inner)}${ANSI.slate}│${ANSI.reset}`);

  const stats = ` Total:${summary.total} ${ANSI.emerald}Ready:${summary.ready}${ANSI.reset} ${ANSI.amber}Sync:${summary.syncing} Rev:${summary.underReview}${ANSI.reset} ${ANSI.cyan}Pair:${summary.needsPairing}${ANSI.reset} ${ANSI.crimson}Disc:${summary.disconnected}${ANSI.reset} | View:${ANSI.bold}${tab}${ANSI.reset}`;
  lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(stats, inner)}${ANSI.slate}│${ANSI.reset}`);
  const scheduleLine = formatMasterScheduleLine(model.masterSchedule);
  if (scheduleLine) {
    lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(scheduleLine, inner)}${ANSI.slate}│${ANSI.reset}`);
  }
  lines.push(`${ANSI.slate}├${'─'.repeat(inner)}┤${ANSI.reset}`);

  if (tab === 'FLEET') {
    sims.slice(0, 8).forEach((sim) => {
      const masked = maskE164Phone(sim.maskedPhone ?? sim.phoneDigits);
      const roleTag = sim.role?.toUpperCase() === 'MASTER' ? '[MASTER]' : '[WORKER]';
      const pairTag = sim.pairingCode ? ` Code:${ANSI.cyan}${sim.pairingCode}${ANSI.reset}` : '';
      const revTag = sim.reviewGuardReason ? ` ${ANSI.amber}(${sim.reviewGuardReason})${ANSI.reset}` : '';
      const row = ` ${roleTag} ${masked} -> ${colorForStatus(sim.status)}${sim.status}${ANSI.reset}${pairTag}${revTag}`;
      lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(row, inner)}${ANSI.slate}│${ANSI.reset}`);
    });
    lines.push(`${ANSI.slate}├${'─'.repeat(inner)}┤${ANSI.reset}`);
  }

  const maxLogRows = tab === 'LOGS' ? 16 : 6;
  const endIdx = Math.max(0, logs.length - scroll);
  const startIdx = Math.max(0, endIdx - maxLogRows);
  const visibleLogs = logs.slice(startIdx, endIdx);
  if (visibleLogs.length === 0) {
    lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(` ${ANSI.dim}(No output yet)${ANSI.reset}`, inner)}${ANSI.slate}│${ANSI.reset}`);
  } else {
    visibleLogs.forEach((log) => {
      lines.push(`${ANSI.slate}│${ANSI.reset}${padVisible(` ${ANSI.dim}${log}${ANSI.reset}`, inner)}${ANSI.slate}│${ANSI.reset}`);
    });
  }
  lines.push(`${ANSI.slate}└${'─'.repeat(inner)}┘${ANSI.reset}`);

  return lines;
}

export function renderSplitScreen(model: TuiRenderModel, columns = 120): string {
  const { leftWidth, rightWidth } = computeSplitDimensions(columns);
  const leftLines = renderLeftPanelLines(
    model.navState,
    leftWidth,
    model.promptMode,
    model.inputMode ?? 'KEYPAD',
  );
  const rightLines = renderRightPanelLines(model, rightWidth);
  const maxRows = Math.max(leftLines.length, rightLines.length);

  const output: string[] = [];
  for (let i = 0; i < maxRows; i += 1) {
    const l = leftLines[i] ?? ' '.repeat(leftWidth);
    const r = rightLines[i] ?? ' '.repeat(rightWidth);
    output.push(`${l} ${r}`);
  }
  return output.join('\n');
}
