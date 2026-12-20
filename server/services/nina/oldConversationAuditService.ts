/**
 * oldConversationAuditService.ts
 * White Caves Real Estate LLC — Periodic Old-Conversation Audit & Nina/Linda Quality Loop
 *
 * Periodically scans historical client conversations to:
 *  - Detect unanswered client replies or cold leads needing follow-up
 *  - Score lead intent (HOT / WARM / COLD)
 *  - Extract missing preferences (cluster, budget, bedrooms, move-in date)
 *  - Expose quality metrics for GET /api/aegis/health and the dev TUI
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('OldConversationAudit');

export type LeadIntentTier = 'HOT' | 'WARM' | 'COLD';

export interface ConversationAuditFinding {
  phone: string;
  intent: LeadIntentTier;
  unansweredClientReply: boolean;
  missingPreferences: Array<'cluster' | 'budget' | 'bedrooms' | 'moveInDate'>;
}

export interface OldConversationAuditStats {
  lastRunAt: string | null;
  totalAudited: number;
  unansweredReplies: number;
  hotLeads: number;
  warmLeads: number;
  coldLeads: number;
  missingPreferenceCounts: {
    cluster: number;
    budget: number;
    bedrooms: number;
    moveInDate: number;
  };
  schedulerActive: boolean;
}

const stats: OldConversationAuditStats = {
  lastRunAt: null,
  totalAudited: 0,
  unansweredReplies: 0,
  hotLeads: 0,
  warmLeads: 0,
  coldLeads: 0,
  missingPreferenceCounts: { cluster: 0, budget: 0, bedrooms: 0, moveInDate: 0 },
  schedulerActive: false,
};

export function getOldConversationAuditStats(): OldConversationAuditStats {
  return {
    ...stats,
    missingPreferenceCounts: { ...stats.missingPreferenceCounts },
  };
}

export function scoreConversationTranscript(
  phone: string,
  messages: Array<{ body?: string; isFromMe?: boolean }>
): ConversationAuditFinding {
  const nonEmpty = messages.filter((m: any) => String(m.body || '').trim().length > 0);
  const lastMsg = nonEmpty[nonEmpty.length - 1];
  const unansweredClientReply = Boolean(lastMsg && !lastMsg.isFromMe);
  const fullText = nonEmpty.map((m: any) => String(m.body || '')).join(' ').toLowerCase();

  let intent: LeadIntentTier = 'COLD';
  if (/\b(viewing|visit|today|tomorrow|ready|cheque|deposit|available|interested|price|rent)\b/i.test(fullText)) {
    intent = 'HOT';
  } else if (/\b(maybe|next month|send|details|photos|location|bedroom)\b/i.test(fullText)) {
    intent = 'WARM';
  }

  const missingPreferences: ConversationAuditFinding['missingPreferences'] = [];
  if (!/\b(pacifica|vardon|amargo|clivia|albizia|zinnia|aster|coursetia|odora|primrose|damac hills)\b/i.test(fullText)) {
    missingPreferences.push('cluster');
  }
  if (!/\b(\d{2,3}\s*k|\d{5,6}|aed|budget)\b/i.test(fullText)) {
    missingPreferences.push('budget');
  }
  if (!/\b([1-6]\s*br|[1-6]\s*bed|bedroom)\b/i.test(fullText)) {
    missingPreferences.push('bedrooms');
  }
  if (!/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|immediately|next week|next month|move.?in)\b/i.test(fullText)) {
    missingPreferences.push('moveInDate');
  }

  return { phone, intent, unansweredClientReply, missingPreferences };
}

export function runOldConversationAuditOnce(): OldConversationAuditStats {
  const sentLogPath = path.resolve(process.cwd(), 'data/campaign-workspace/dh2-part1-sent-log.json');
  let entries: Array<{ recipientPhone?: string; status?: string; cluster?: string }> = [];
  if (fs.existsSync(sentLogPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(sentLogPath, 'utf8'));
      entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
    } catch {
      entries = [];
    }
  }

  let unanswered = 0;
  let hot = 0;
  let warm = 0;
  let cold = 0;
  const missing = { cluster: 0, budget: 0, bedrooms: 0, moveInDate: 0 };

  for (const entry of entries) {
    const isInboundReply =
      String((entry as { lastDirection?: string }).lastDirection || '').toUpperCase() === 'INBOUND' ||
      entry.status === 'replied';
    const finding = scoreConversationTranscript(String(entry.recipientPhone || ''), [
      { body: `${entry.cluster || ''} ${entry.status || ''}`, isFromMe: !isInboundReply },
    ]);
    if (finding.unansweredClientReply) unanswered += 1;
    if (finding.intent === 'HOT') hot += 1;
    else if (finding.intent === 'WARM') warm += 1;
    else cold += 1;
    for (const pref of finding.missingPreferences) {
      missing[pref] += 1;
    }
  }

  stats.lastRunAt = new Date().toISOString();
  stats.totalAudited = entries.length;
  stats.unansweredReplies = unanswered;
  stats.hotLeads = hot;
  stats.warmLeads = warm;
  stats.coldLeads = cold;
  stats.missingPreferenceCounts = missing;

  log.info(
    `[OldConvAudit] Audited=${stats.totalAudited} HOT=${hot} WARM=${warm} COLD=${cold} Unanswered=${unanswered}`
  );
  return getOldConversationAuditStats();
}

export async function syncOldConversationAuditLive(): Promise<OldConversationAuditStats> {
  runOldConversationAuditOnce();
  try {
    const { db } = await import('../../db.js');
    const prismaAny = db as unknown as {
      whatsAppMessage?: {
        findMany: (args: {
          take: number;
          orderBy: { createdAt: 'desc' };
          select: { phone?: boolean; from?: boolean; body?: boolean; direction?: boolean };
        }) => Promise<Array<{ phone?: string; from?: string; body?: string; direction?: string }>>;
      };
    };
    if (prismaAny.whatsAppMessage?.findMany) {
      const rows = await prismaAny.whatsAppMessage.findMany({
        take: 200,
        orderBy: { createdAt: 'desc' },
        select: { phone: true, from: true, body: true, direction: true },
      });
      const byPhone = new Map<string, Array<{ body?: string; isFromMe?: boolean }>>();
      for (const r of rows) {
        const phone = String(r.phone || r.from || '').trim();
        if (!phone) continue;
        const list = byPhone.get(phone) ?? [];
        list.push({ body: r.body, isFromMe: r.direction === 'OUTBOUND' });
        byPhone.set(phone, list);
      }
      for (const [phone, msgs] of byPhone.entries()) {
        const finding = scoreConversationTranscript(phone, msgs);
        stats.totalAudited += 1;
        if (finding.unansweredClientReply) stats.unansweredReplies += 1;
        if (finding.intent === 'HOT') stats.hotLeads += 1;
        else if (finding.intent === 'WARM') stats.warmLeads += 1;
        else stats.coldLeads += 1;
      }
    }
  } catch (err: any) {
    log.warn('[OldConvAudit] Live Prisma transcript sync skipped:', err instanceof Error ? err.message : String(err));
  }

  const sheetId = process.env.DH2_PART1_SHEET_ID || process.env.GOOGLE_SHEETS_DH2_ID;
  if (sheetId) {
    try {
      const { GoogleSheetsService } = await import('./GoogleSheetsService.js');
      const sheets = new GoogleSheetsService();
      await sheets.appendRow(
        sheetId,
        [
          new Date().toISOString(),
          stats.totalAudited,
          stats.hotLeads,
          stats.warmLeads,
          stats.coldLeads,
          stats.unansweredReplies,
          'DH2_PART_1',
        ],
        'AuditLedger!A:G'
      );
    } catch (err: any) {
      log.warn('[OldConvAudit] Google Sheets DH2 Part 1 ledger sync skipped:', err instanceof Error ? err.message : String(err));
    }
  }

  return getOldConversationAuditStats();
}

let auditTimer: ReturnType<typeof setInterval> | null = null;

export function startOldConversationAuditScheduler(intervalMs = 30 * 60 * 1000): void {
  if (auditTimer) return;
  stats.schedulerActive = true;
  runOldConversationAuditOnce();
  auditTimer = setInterval(() => {
    void syncOldConversationAuditLive();
  }, intervalMs);
  auditTimer.unref?.();
  log.info(`[OldConvAudit] Scheduler started (interval=${Math.round(intervalMs / 60000)}m)`);
}

export function stopOldConversationAuditScheduler(): void {
  if (!auditTimer) return;
  clearInterval(auditTimer);
  auditTimer = null;
  stats.schedulerActive = false;
}
