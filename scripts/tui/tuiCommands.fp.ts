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
    label: 'Server & AEGIS Health',
    method: 'GET',
    path: '/api/aegis/health',
    description: 'Check backend API and AEGIS engine health',
  },
  {
    key: '2',
    label: 'WhatsApp Fleet Status',
    method: 'GET',
    path: '/api/whatsapp/fleet/health',
    description: 'Inspect live WhatsApp SIM connection states',
  },
  {
    key: '3',
    label: 'Recover Master SIM',
    method: 'POST',
    path: '/api/whatsapp/fleet/master/recover',
    description: 'Trigger recovery/reconnect for Master SIM',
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
    '============================================================',
    ` WHITE CAVES TUI CLIENT | ${status} | Tail: ${tail}`,
    '============================================================',
    ' [1] Server & AEGIS Health       [4] Toggle Live Event Tail',
    ' [2] WhatsApp Fleet Status       [5] Custom API Endpoint',
    ' [3] Recover / Reconnect Master  [6] Run AEGIS/Keypad Command',
    ' [q] Quit TUI',
    '------------------------------------------------------------',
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

export function renderSplitTuiScreen(state: TuiScreenState): string {
  const maxLines = state.maxOutputLines ?? 22;
  const status = state.online
    ? `ONLINE (:${state.port})`
    : `OFFLINE (waiting for :${state.port})`;
  const tail = state.tailEnabled ? 'ON' : 'OFF';
  const visibleLines = state.outputLines.slice(-maxLines);
  const outputBody =
    visibleLines.length > 0
      ? visibleLines.join('\n')
      : '  (No output yet — select a command [1-5] below)';

  return [
    '========================================================================',
    ` WHITE CAVES SERVER :${state.port} | TUI CONSOLE | ${status} | Tail: ${tail}`,
    '========================================================================',
    '[ OUTPUT PANEL ]',
    outputBody,
    '------------------------------------------------------------------------',
    '[ INPUT PANEL ]',
    ' [1] Server & AEGIS Health       [4] Toggle Live Event Tail',
    ' [2] WhatsApp Fleet Status       [5] Custom API Endpoint',
    ' [3] Recover / Reconnect Master  [6] Run AEGIS/Keypad Command',
    ' [q] Quit TUI',
    '------------------------------------------------------------------------',
  ].join('\n');
}

export function normalizeCustomPath(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '/api/aegis/health';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}
