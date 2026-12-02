import readline from 'node:readline';

export const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[91m',      // Bright Red (universal)
  slate: '\x1b[90m',    // Slate / Bright Black (universal)
  white: '\x1b[97m',    // Bright White (universal)
  green: '\x1b[92m',    // Bright Green
  yellow: '\x1b[93m',   // Bright Yellow
  cyan: '\x1b[96m',     // Bright Cyan
  magenta: '\x1b[95m',  // Bright Magenta
  clearScreen: '\x1b[2J\x1b[3J\x1b[H',
};

export type OutputLevel = 'INFO' | 'OK' | 'WARN' | 'ERR' | 'PAIR' | 'SENT' | 'SYS';

export interface UniqueOutputEntry {
  key: string;
  level: OutputLevel;
  message: string;
  time: string;
}

export const AGENTS = ['linda', 'henry', 'daisy', 'diana', 'zoe'] as const;
export type AgentName = (typeof AGENTS)[number];

export type OutputPanelView = 'all' | 'nodemon' | 'linda' | 'accounts' | 'sanctum' | 'stats' | 'nina_drafts' | 'gates' | 'audit';

export const MAX_SERVER_OUTPUTS = 18;
export const MAX_AGENT_OUTPUTS = 18;

export function formatTime(): string {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

export function formatUptime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m}m ${s}s`;
}

export const rawStdoutWrite = process.stdout.write.bind(process.stdout);

export const terminalState = {
  attached: false,
  activePanelView: 'all' as OutputPanelView,
  filterQuery: '',
  viewSelectMode: false,
  campaignMenuMode: false,
  uniqueServerKeys: new Set<string>(),
  serverFeed: [] as UniqueOutputEntry[],
  agentKeys: {
    linda: new Set<string>(),
    henry: new Set<string>(),
    daisy: new Set<string>(),
    diana: new Set<string>(),
    zoe: new Set<string>(),
  } as Record<AgentName, Set<string>>,
  agentFeeds: {
    linda: [],
    henry: [],
    daisy: [],
    diana: [],
    zoe: [],
  } as Record<AgentName, UniqueOutputEntry[]>,
  activeAgent: 'linda' as AgentName,
  pairingSelectMode: 'none' as 'none' | 'category' | 'account_list' | 'manual_phone' | 'method_choice',
  selectedCategory: 'all' as 'master' | 'employee' | 'servant' | 'all',
  pendingTargetPhone: '',
  pendingTargetAccId: '',
  suppressedDuplicates: 0,
  lastInputCommand: 'None',
  activeQrDisplay: null as { phone: string; lines: string[] } | null,
  lastCommandMs: 0,
  lastEventTime: formatTime(),
  tickCount: 0,
  inputBuffer: '',
  rawKeypadActive: false,
  rlInstance: null as readline.Interface | null,
  renderTimer: null as NodeJS.Timeout | null,
  hasRenderedOnce: false,
  startedAt: Date.now(),
};
