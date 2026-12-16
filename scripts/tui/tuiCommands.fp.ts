/**
 * Pure TUI command definitions, privacy masking (AEG-043-P), and output formatters.
 */

export interface TuiCommandSpec {
  readonly key: string;
  readonly label: string;
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly description: string;
}

export const TUI_COMMANDS: readonly TuiCommandSpec[] = [
  {
    key: '1',
    label: 'WhatsApp',
    method: 'GET',
    path: '/api/whatsapp/fleet/health',
    description: 'Inspect live WhatsApp SIM connection states',
  },
  {
    key: '2',
    label: 'Campaigns',
    method: 'GET',
    path: '/api/campaigns',
    description: 'Inspect active campaigns',
  },
  {
    key: '3',
    label: 'Server',
    method: 'GET',
    path: '/api/health',
    description: 'Check backend API health',
  },
  {
    key: '4',
    label: 'Reconnect',
    method: 'POST',
    path: '/api/whatsapp/fleet/reconnect-all',
    description: 'Reconnect all offline WhatsApp SIMs',
  },
  {
    key: '8',
    label: 'ErrLogs',
    method: 'GET',
    path: '/api/aegis/health',
    description: 'Check AEGIS engine health & logs',
  },
  {
    key: '9',
    label: 'White Caves',
    method: 'POST',
    path: '/api/system/tui/execute',
    description: 'Run AEGIS sovereign health check',
  },
];

const SENSITIVE_KEY_PATTERN =
  /^(doorNumber|plotNumber|sdNumber|municipalityNo|dewaPremiseNo|ownerPhone|ownerEmail|ownerMobile|phone|mobile|email|token|secret|password)$/i;

/**
 * Recursively masks sensitive fields (AEG-043-P) before rendering to TUI stdout.
 */
export function maskSensitiveTelemetry(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => maskSensitiveTelemetry(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k) && v !== null && v !== undefined && String(v).length > 0) {
        out[k] = '***MASKED***';
      } else {
        out[k] = maskSensitiveTelemetry(v);
      }
    }
    return out;
  }
  return value;
}

export function formatTuiBanner(port: number, online: boolean, tailEnabled: boolean): string {
  const status = online ? `ONLINE (:${port})` : `Server :${port} Offline — waiting for npm run dev...`;
  const tail = tailEnabled ? 'ON' : 'OFF';
  return [
    '┌─ WHITE CAVES REAL ESTATE LLC — AEGIS V6.0 SOVEREIGN TUI ─────────────────────────┐',
    `│ STATUS: ${status} | Tail: ${tail}`,
    '│ KEYPAD [HOME]: [1] WhatsApp [2] Campaigns [3] Server | [4] Reconnect [5] Pause [6] Resume [7] Retry [8] ErrLogs [9] White Caves │',
    '│ NAV: [0] Back [00] Home | [q] Quit | Type digit(s) or command + Enter │',
    '└──────────────────────────────────────────────────────────────────────────────────┘',
  ].join('\n');
}

export function formatApiResponse(title: string, status: number, payload: unknown): string {
  const masked = maskSensitiveTelemetry(payload);
  const body = typeof masked === 'string' ? masked : JSON.stringify(masked, null, 2);
  return `\n--- ${title} (HTTP ${status}) ---\n${body}\n`;
}

export interface TuiScreenState {
  readonly port: number;
  readonly online: boolean;
  readonly tailEnabled: boolean;
  readonly outputLines: readonly string[];
  readonly maxOutputLines?: number;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
} as const;

export function renderSplitTuiScreen(state: TuiScreenState): string {
  const maxLines = state.maxOutputLines ?? 22;
  const status = state.online
    ? `${ANSI.green}${ANSI.bold}ONLINE (:${state.port})${ANSI.reset}`
    : `${ANSI.red}${ANSI.bold}OFFLINE (waiting for :${state.port})${ANSI.reset}`;
  const tail = state.tailEnabled
    ? `${ANSI.green}ON${ANSI.reset}`
    : `${ANSI.dim}OFF${ANSI.reset}`;
  const visibleLines = state.outputLines.slice(-maxLines);
  const outputBody =
    visibleLines.length > 0
      ? visibleLines.join('\n')
      : `${ANSI.dim}  (No output yet — select a command [1-6] or type any command below)${ANSI.reset}`;

  return [
    `${ANSI.cyan}========================================================================${ANSI.reset}`,
    ` ${ANSI.bold}${ANSI.cyan}WHITE CAVES SERVER :${state.port}${ANSI.reset} | ${ANSI.bold}TUI CONSOLE${ANSI.reset} | ${status} | Tail: ${tail}`,
    `${ANSI.cyan}========================================================================${ANSI.reset}`,
    `${ANSI.blue}${ANSI.bold}[ OUTPUT PANEL ]${ANSI.reset}`,
    outputBody,
    `${ANSI.dim}------------------------------------------------------------------------${ANSI.reset}`,
    `${ANSI.yellow}${ANSI.bold}[ INPUT PANEL ]${ANSI.reset}`,
    ` ${ANSI.magenta}KEYPAD [HOME]:${ANSI.reset} [1] WhatsApp [2] Campaigns [3] Server | [4] Tail [5] GET Path [6] Execute`,
    ` ${ANSI.magenta}COMMANDS:${ANSI.reset} clear | restart | aegis health | aegis gates | aegis scan | /api/... | [q] Quit`,
    `${ANSI.dim}------------------------------------------------------------------------${ANSI.reset}`,
  ].join('\n');
}

export function normalizeCustomPath(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '/api/aegis/health';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}
