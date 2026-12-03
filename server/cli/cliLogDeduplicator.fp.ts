export type CliLogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface CliLogInput {
  channel: string;
  level: CliLogLevel;
  errorCode?: string;
  message: string;
  stack?: string;
  metadata?: Record<string, unknown>;
  timestamp?: string;
}

export interface DeduplicatedCliLogEntry {
  fingerprint: string;
  channel: string;
  level: CliLogLevel;
  errorCode: string;
  normalizedMessage: string;
  fullMessage: string;
  fullStack: string | null;
  maskedMetadata: Record<string, unknown> | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

const SENSITIVE_META_KEYS = new Set([
  'doornumber',
  'plotnumber',
  'sdnumber',
  'municipalityno',
  'dewapremiseno',
  'phone',
  'ownerphone',
  'recipientphone',
  'selectedsim',
  'to',
  'from',
]);

export function maskPhoneInText(text: string): string {
  return text.replace(/(?:\+?971|00971|0)?5\d{8}\b|\+\d{8,15}\b/g, (match: any) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length <= 4) return '***';
    return `***${digits.slice(-4)}`;
  });
}

export function maskSensitiveText(text: string): string {
  let masked = maskPhoneInText(text);
  masked = masked.replace(
    /\b(doorNumber|plotNumber|sdNumber|municipalityNo|dewaPremiseNo)\s*[:=]\s*([^\s,;]+)/gi,
    (_m: any, key: string) => `${key}=***MASKED***`
  );
  return masked;
}

export function maskSensitiveMetadata(
  meta?: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!meta) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (SENSITIVE_META_KEYS.has(lower)) {
      if (typeof value === 'string' && value.length > 4 && lower.includes('phone')) {
        out[key] = `***${value.replace(/\D/g, '').slice(-4)}`;
      } else {
        out[key] = '***MASKED***';
      }
    } else if (typeof value === 'string') {
      out[key] = maskSensitiveText(value);
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = maskSensitiveMetadata(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function normalizeLogMessage(message: string): string {
  return maskSensitiveText(message)
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<TS>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\b\d{4,}\b/g, '<NUM>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLogFingerprint(input: CliLogInput): string {
  const channel = (input.channel || 'server').trim();
  const level = input.level || 'INFO';
  const errorCode = (input.errorCode || 'NONE').trim();
  const normalized = normalizeLogMessage(input.message || '');
  return `${channel}|${level}|${errorCode}|${normalized}`;
}

export function appendDeduplicatedLog(
  entries: DeduplicatedCliLogEntry[],
  input: CliLogInput,
  maxEntries = 200
): DeduplicatedCliLogEntry[] {
  const now = input.timestamp || new Date().toISOString();
  const fingerprint = buildLogFingerprint(input);
  const fullMessage = maskSensitiveText(input.message || '');
  const fullStack = input.stack ? maskSensitiveText(input.stack) : null;
  const maskedMetadata = maskSensitiveMetadata(input.metadata);
  const normalizedMessage = normalizeLogMessage(input.message || '');

  const existingIndex = entries.findIndex((e: any) => e.fingerprint === fingerprint);
  if (existingIndex >= 0) {
    const existing = entries[existingIndex];
    const updated: DeduplicatedCliLogEntry = {
      ...existing,
      fullMessage,
      fullStack: fullStack || existing.fullStack,
      maskedMetadata: maskedMetadata || existing.maskedMetadata,
      count: existing.count + 1,
      lastSeenAt: now,
    };
    const next = [...entries];
    next[existingIndex] = updated;
    return next;
  }

  const created: DeduplicatedCliLogEntry = {
    fingerprint,
    channel: input.channel || 'server',
    level: input.level || 'INFO',
    errorCode: input.errorCode || 'NONE',
    normalizedMessage,
    fullMessage,
    fullStack,
    maskedMetadata,
    count: 1,
    firstSeenAt: now,
    lastSeenAt: now,
  };

  const next = [...entries, created];
  if (next.length > maxEntries) {
    return next.slice(next.length - maxEntries);
  }
  return next;
}

export function formatDeduplicatedReport(entries: DeduplicatedCliLogEntry[]): string {
  if (entries.length === 0) {
    return 'No log entries recorded.\n';
  }
  return entries
    .map((e: any) => {
      const header = `[${e.level}] [${e.channel}] [x${e.count}] (first=${e.firstSeenAt}, last=${e.lastSeenAt}) ${e.fullMessage}`;
      const stackPart = e.fullStack ? `\n${e.fullStack}` : '';
      const metaPart = e.maskedMetadata ? `\n  meta: ${JSON.stringify(e.maskedMetadata)}` : '';
      return `${header}${stackPart}${metaPart}`;
    })
    .join('\n------------------------------------------------------------\n');
}
