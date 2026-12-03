/**
 * tuiStatsReducer.fp.ts — Pure FP module (AEG-046)
 *
 * Aggregates per-campaign metrics (status, total, queued, sent, delivered,
 * replied, hotLeads, failed, skipped, msgPerMin), deduplicates errors by
 * (errorCode + campaignId + normalizedMessage) with [xN] counters, and
 * enforces AEG-043-P masking on all TUI strings.
 */
import { maskPhoneContact } from '../middleware/privacySanitizer.fp.js';

export type TuiCampaignStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ERROR';

export interface TuiCampaignStats {
  campaignId: string;
  label: string;
  status: TuiCampaignStatus;
  total: number;
  queued: number;
  sent: number;
  delivered: number;
  replied: number;
  hotLeads: number;
  failed: number;
  skipped: number;
  msgPerMin: number;
}

export interface TuiDeduplicatedError {
  key: string;
  errorCode: string;
  campaignId: string;
  normalizedMessage: string;
  count: number;
  latestTimestamp: string;
}

export interface TuiCleanEvent {
  timestamp: string;
  campaignId: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface TuiEngineHealth {
  whatsappSocket: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
  prismaDb: 'ONLINE' | 'DEGRADED' | 'OFFLINE';
  cloudflared: 'ONLINE' | 'OFFLINE';
  aiTokenGovernor: 'OK' | 'THROTTLED';
}

export interface TuiDashboardState {
  engine: TuiEngineHealth;
  part1: TuiCampaignStats;
  part6: TuiCampaignStats;
  errors: TuiDeduplicatedError[];
  events: TuiCleanEvent[];
}

const AEG_043_P_TEXT_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(doorNumber|door\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'doorNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(plotNumber|plot\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'plotNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(sdNumber|sd\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'sdNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(municipalityNo|municipality\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'municipalityNo:[REDACTED-AEG-043-P]' },
  { pattern: /\b(dewaPremiseNo|dewa\s*premise\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'dewaPremiseNo:[REDACTED-AEG-043-P]' },
];

export function maskAeg043pTuiText(raw: string): string {
  let out = raw;
  for (const rule of AEG_043_P_TEXT_PATTERNS) {
    out = out.replace(rule.pattern, rule.replacement);
  }
  out = out.replace(/\b(?:\+?971|0)5[024568]\d{7}\b/g, (m: any) => maskPhoneContact(m) ?? '****');
  return out;
}

export function normalizeErrorMessage(raw: string): string {
  return maskAeg043pTuiText(raw)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function createInitialTuiState(): TuiDashboardState {
  return {
    engine: {
      whatsappSocket: 'CONNECTING',
      prismaDb: 'ONLINE',
      cloudflared: 'OFFLINE',
      aiTokenGovernor: 'OK',
    },
    part1: {
      campaignId: 'dh2-part-1',
      label: 'DH2 Part 1',
      status: 'PAUSED',
      total: 0,
      queued: 0,
      sent: 0,
      delivered: 0,
      replied: 0,
      hotLeads: 0,
      failed: 0,
      skipped: 0,
      msgPerMin: 0,
    },
    part6: {
      campaignId: 'imran-campaign',
      label: 'DH2 Part 6 (Imran)',
      status: 'PAUSED',
      total: 0,
      queued: 0,
      sent: 0,
      delivered: 0,
      replied: 0,
      hotLeads: 0,
      failed: 0,
      skipped: 0,
      msgPerMin: 0,
    },
    errors: [],
    events: [],
  };
}

export function reduceDeduplicatedError(
  errors: TuiDeduplicatedError[],
  input: { errorCode: string; campaignId: string; message: string; timestamp?: string },
  maxErrors = 20
): TuiDeduplicatedError[] {
  const normalizedMessage = normalizeErrorMessage(input.message);
  const key = `${input.errorCode}::${input.campaignId}::${normalizedMessage}`;
  const ts = input.timestamp ?? new Date().toISOString();
  const idx = errors.findIndex((e: any) => e.key === key);

  if (idx >= 0) {
    const updated = [...errors];
    updated[idx] = {
      ...updated[idx],
      count: updated[idx].count + 1,
      latestTimestamp: ts,
    };
    return updated;
  }

  const next: TuiDeduplicatedError[] = [
    ...errors,
    {
      key,
      errorCode: input.errorCode,
      campaignId: input.campaignId,
      normalizedMessage,
      count: 1,
      latestTimestamp: ts,
    },
  ];
  return next.slice(-maxErrors);
}

export function reduceCleanEvent(
  events: TuiCleanEvent[],
  input: { campaignId: string; level: 'INFO' | 'WARN' | 'ERROR'; message: string; timestamp?: string },
  maxEvents = 15
): TuiCleanEvent[] {
  const next: TuiCleanEvent[] = [
    ...events,
    {
      timestamp: input.timestamp ?? new Date().toISOString(),
      campaignId: input.campaignId,
      level: input.level,
      message: maskAeg043pTuiText(input.message).slice(0, 120),
    },
  ];
  return next.slice(-maxEvents);
}

export function updateCampaignStats(
  current: TuiCampaignStats,
  patch: Partial<TuiCampaignStats>
): TuiCampaignStats {
  return { ...current, ...patch };
}
