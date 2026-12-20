/**
 * @file featureBridge.fp.ts
 * @description Pure FP routing, validation, and JSONL queue helpers for AEG-112
 * One-Way Zoe -> AEGIS Feature Bridge (zero code-write leakage).
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  FeatureTicketStatus,
  SubmitFeatureTicketInput,
  ZoeFeatureTicket,
} from './featureBridge.types.js';

const VALID_TICKET_STATUSES: ReadonlySet<FeatureTicketStatus> = new Set([
  'QUEUED',
  'IN_PROGRESS',
  'SHIPPED',
]);

const DOMAIN_DIRECTOR_ROUTES: ReadonlyArray<{ readonly pattern: RegExp; readonly directorId: string }> = [
  { pattern: /\b(prisma|db|database|sql|api|whatsapp|rera|dld|ejari|pdc)\b/i, directorId: 'aegis-dir-07' },
  { pattern: /\b(ui|dashboard|crm|drawer|react|inbox|frontend|rtl)\b/i, directorId: 'aegis-dir-08' },
  { pattern: /\b(seo|web|portal|careers|next\.js|public)\b/i, directorId: 'aegis-dir-09' },
  { pattern: /\b(mobile|ios|android|expo)\b/i, directorId: 'aegis-dir-10' },
  { pattern: /\b(security|auth|rbac|secret|leak)\b/i, directorId: 'aegis-dir-04' },
];

export function resolveFeatureBridgeQueuePath(cwd = process.cwd()): string {
  return path.resolve(cwd, '..', 'Aegis-Sterling', 'knowledge', 'featureBridgeQueue.jsonl');
}

export function routeBottleneckToAegisDirector(summary: string): string {
  for (const route of DOMAIN_DIRECTOR_ROUTES) {
    if (route.pattern.test(summary)) return route.directorId;
  }
  return 'aegis-dir-01';
}

export function validateFeatureTicketInput(
  raw: Record<string, unknown> | null | undefined,
): { readonly ok: true; readonly data: SubmitFeatureTicketInput } | { readonly ok: false; readonly error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const submittedByZoeId = String(raw.submittedByZoeId ?? '').trim();
  const departmentCode = String(raw.departmentCode ?? '').trim().toUpperCase();
  const bottleneckSummary = String(raw.bottleneckSummary ?? '').trim();
  const revenueImpactAed = Number(raw.revenueImpactAed ?? 0);

  if (!submittedByZoeId) return { ok: false, error: 'submittedByZoeId is required.' };
  if (!departmentCode) return { ok: false, error: 'departmentCode is required.' };
  if (bottleneckSummary.length < 8) {
    return { ok: false, error: 'bottleneckSummary must be at least 8 characters.' };
  }
  if (!Number.isFinite(revenueImpactAed) || revenueImpactAed < 0) {
    return { ok: false, error: 'revenueImpactAed must be a non-negative number.' };
  }

  return {
    ok: true,
    data: {
      submittedByZoeId,
      departmentCode,
      bottleneckSummary,
      revenueImpactAed,
    },
  };
}

export function buildZoeFeatureTicket(
  input: SubmitFeatureTicketInput,
  nowIso: string,
): ZoeFeatureTicket {
  return {
    id: `BRIDGE-${input.departmentCode}-${nowIso.replace(/\D/g, '').slice(0, 12)}`,
    submittedByZoeId: input.submittedByZoeId,
    departmentCode: input.departmentCode,
    bottleneckSummary: input.bottleneckSummary.trim(),
    revenueImpactAed: Math.max(0, input.revenueImpactAed),
    targetAegisDirectorId: routeBottleneckToAegisDirector(input.bottleneckSummary),
    status: 'QUEUED',
    createdAt: nowIso,
  };
}

export function readFeatureBridgeTickets(queuePath = resolveFeatureBridgeQueuePath()): readonly ZoeFeatureTicket[] {
  if (!fs.existsSync(queuePath)) return [];
  const tickets: ZoeFeatureTicket[] = [];
  for (const line of fs.readFileSync(queuePath, 'utf8').split(/\r?\n/).filter(Boolean)) {
    try {
      tickets.push(JSON.parse(line) as ZoeFeatureTicket);
    } catch (err) {
      throw new Error(
        `[AEG-112] Malformed featureBridgeQueue.jsonl entry: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return tickets.reverse();
}

export function appendFeatureBridgeTicket(
  input: SubmitFeatureTicketInput,
  nowIso: string,
  queuePath = resolveFeatureBridgeQueuePath(),
): ZoeFeatureTicket {
  const ticket = buildZoeFeatureTicket(input, nowIso);
  fs.mkdirSync(path.dirname(queuePath), { recursive: true });
  fs.appendFileSync(queuePath, `${JSON.stringify(ticket)}\n`, 'utf8');
  return ticket;
}

export function validateFeatureTicketStatusInput(
  raw: Record<string, unknown> | null | undefined,
): { readonly ok: true; readonly status: FeatureTicketStatus } | { readonly ok: false; readonly error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const status = String(raw.status ?? '').trim().toUpperCase() as FeatureTicketStatus;
  if (!VALID_TICKET_STATUSES.has(status)) {
    return { ok: false, error: 'status must be one of QUEUED, IN_PROGRESS, or SHIPPED.' };
  }
  return { ok: true, status };
}

export function updateFeatureBridgeTicketStatus(
  ticketId: string,
  nextStatus: FeatureTicketStatus,
  queuePath = resolveFeatureBridgeQueuePath(),
): ZoeFeatureTicket | null {
  if (!fs.existsSync(queuePath)) return null;
  const lines = fs.readFileSync(queuePath, 'utf8').split(/\r?\n/).filter(Boolean);
  let updated: ZoeFeatureTicket | null = null;
  const nextLines = lines.map((line) => {
    let parsed: ZoeFeatureTicket;
    try {
      parsed = JSON.parse(line) as ZoeFeatureTicket;
    } catch (err) {
      throw new Error(
        `[AEG-112] Malformed featureBridgeQueue.jsonl entry: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (parsed.id === ticketId) {
      updated = { ...parsed, status: nextStatus };
      return JSON.stringify(updated);
    }
    return line;
  });

  if (!updated) return null;
  fs.writeFileSync(queuePath, `${nextLines.join('\n')}\n`, 'utf8');
  return updated;
}
