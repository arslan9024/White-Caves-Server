/**
 * occasionCallConsentService.ts
 * White Caves Real Estate LLC — Two-Level Channel Consent & MD Personal Occasion Call Queue
 *
 * Policy (Arslan Malik MD Directive):
 * - Level 1 Rejection (WhatsApp): Owner stopped/opted out on WhatsApp -> NEVER send WhatsApp again,
 *   automatically forward lead to Personal Occasion Call Section (Eid, UAE National Day, New Year,
 *   seasonal personal MD greeting calls) with `rejectionLevel: 1`, `callConsent: 'PENDING'`.
 * - Level 2 Consent (Phone Call): After Arslan speaks personally with the owner on a phone call:
 *   - GRANTED: Owner warmed up (`callConsent: 'GRANTED'`, optionally re-enables WhatsApp if approved)
 *   - CALLBACK_LATER: Keep queued for next important occasion (`callConsent: 'CALLBACK_LATER'`)
 *   - REJECTED: Owner declined phone calls too -> `rejectionLevel: 2`, `callConsent: 'REJECTED'`,
 *     `callQueueStatus: 'PERMANENT_DNC_LEVEL_2'` (Full permanent DNC across both WhatsApp & Calls).
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042) & TURING-SUPERVISOR-CHAIN-019.
 */

import { prisma } from '../../database.js';
import { createLogger } from '../../utils/logger.js';
import { normalizeCanonicalPhone, suppressPhoneOptOut } from '../whatsapp/dh2OutreachGovernanceService.js';

const log = createLogger('OccasionCallConsentService');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const defaultDb = prisma as unknown as Record<string, any>;

export type CallConsentDecision = 'PENDING' | 'GRANTED' | 'REJECTED' | 'CALLBACK_LATER';
export type CallQueueStatus =
  | 'NONE'
  | 'QUEUED_OCCASION_CALL'
  | 'CALLED_CONVERTED'
  | 'CALLED_CALLBACK_NEXT_OCCASION'
  | 'PERMANENT_DNC_LEVEL_2';

export interface ForwardToCallSectionInput {
  phone: string;
  ownerName?: string;
  cluster?: string;
  reason?: string;
  nextOccasionTarget?: string;
  dbOverride?: any;
}

export interface RecordCallConsentInput {
  phone: string;
  callConsent: Exclude<CallConsentDecision, 'PENDING'>;
  notes?: string;
  nextOccasionTarget?: string;
  reEnableWhatsapp?: boolean;
  dbOverride?: any;
}

const DEFAULT_OCCASION = 'Eid / UAE National Day / New Year Personal MD Greeting';

function unwrapMongoDate(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && '$date' in val) return String(val.$date);
  return String(val);
}

function unwrapMongoId(val: any): string {
  if (!val) return '';
  if (typeof val === 'object' && '$oid' in val) return String(val.$oid);
  return String(val);
}

async function findOneConsentDoc(db: any, phone: string): Promise<any | null> {
  if (typeof db.$runCommandRaw === 'function') {
    const res = await db.$runCommandRaw({ find: 'WhatsAppConsent', filter: { phone }, limit: 1 });
    return res?.cursor?.firstBatch?.[0] || null;
  }
  return (await db.whatsAppConsent?.findUnique?.({ where: { phone } })) || null;
}

async function upsertConsentDoc(db: any, phone: string, setFields: Record<string, any>, insertOnly: Record<string, any>): Promise<any> {
  if (typeof db.$runCommandRaw === 'function') {
    const nowIso = { $date: new Date().toISOString() };
    const cleanSet: Record<string, any> = { updatedAt: nowIso };
    for (const [k, v] of Object.entries(setFields)) {
      if (v !== undefined) cleanSet[k] = v instanceof Date ? { $date: v.toISOString() } : v;
    }
    const cleanInsert: Record<string, any> = { phone, createdAt: nowIso };
    for (const [k, v] of Object.entries(insertOnly)) {
      if (v !== undefined && !(k in cleanSet)) cleanInsert[k] = v instanceof Date ? { $date: v.toISOString() } : v;
    }
    const res = await db.$runCommandRaw({
      findAndModify: 'WhatsAppConsent',
      query: { phone },
      update: { $set: cleanSet, $setOnInsert: cleanInsert },
      upsert: true,
      new: true,
    });
    return res?.value || { phone, ...setFields };
  }
  return await db.whatsAppConsent.upsert({
    where: { phone },
    update: setFields,
    create: { phone, ...insertOnly, ...setFields },
  });
}

/**
 * Level 1 WhatsApp Rejection Handler:
 * Permanently suppresses WhatsApp AND forwards the owner to the MD Personal Occasion Call Queue
 * unless they already reached Level 2 Permanent DNC (rejected both WhatsApp and Phone Call).
 */
export async function forwardWhatsappRejectionToCallSection(input: ForwardToCallSectionInput) {
  const cleanPhone = normalizeCanonicalPhone(input.phone);
  if (!cleanPhone) throw new Error('Valid phone number is required');

  const db = input.dbOverride || defaultDb;
  const now = new Date();
  const reason = input.reason || 'WhatsApp opt-out (Rejection Level 1)';
  const occasion = input.nextOccasionTarget || DEFAULT_OCCASION;

  await suppressPhoneOptOut({ phone: cleanPhone, reason, dbOverride: db });

  const existing = await findOneConsentDoc(db, cleanPhone);
  if (existing?.rejectionLevel === 2 || existing?.callConsent === 'REJECTED') {
    return {
      phone: cleanPhone,
      rejectionLevel: 2,
      callConsent: 'REJECTED' as const,
      callQueueStatus: 'PERMANENT_DNC_LEVEL_2' as const,
      forwarded: false,
      note: 'Already Level 2 Permanent DNC (Call previously rejected). Kept permanently suppressed.',
    };
  }

  const saved = await upsertConsentDoc(
    db,
    cleanPhone,
    {
      consent: false,
      ownerName: input.ownerName || existing?.ownerName || 'DH2 Property Owner',
      cluster: input.cluster || existing?.cluster || 'DAMAC Hills 2',
      whatsappRejectionReason: reason,
      rejectionLevel: 1,
      callConsent: existing?.callConsent && existing.callConsent !== 'PENDING' ? existing.callConsent : 'PENDING',
      callQueueStatus: 'QUEUED_OCCASION_CALL',
      nextOccasionTarget: occasion,
    },
    {
      optedOutAt: now,
      forwardedToCallSectionAt: now,
    }
  );

  // Upsert CRM Lead into Call Queue status (deduplicated by phone)
  const e164 = `+${cleanPhone}`;
  try {
    if (db.lead?.findFirst && db.lead?.create) {
      const existingLead = await db.lead.findFirst({ where: { OR: [{ phone: e164 }, { phone: cleanPhone }] } });
      if (!existingLead) {
        await db.lead.create({
          data: {
            name: input.ownerName || `Owner (${e164})`,
            phone: e164,
            dealType: 'leasing',
            source: 'NINA_WHATSAPP_DNC_L1_TO_CALL_QUEUE',
            status: 'call_queue_occasion',
            notes: `Level 1 WhatsApp DNC (${reason}). Forwarded for personal MD occasion greeting call (${occasion}).`,
            tags: ['whatsapp_rejection_level_1', 'md_occasion_call_queue', input.cluster || 'DAMAC Hills 2'],
          },
        });
      }
    }
  } catch (err: any) {
    log.warn('Lead call-queue sync skipped:', err instanceof Error ? err.message : String(err));
  }

  // Create TMS Task under canonical MESH TOPOLOGY Supervisor Chain (TURING-SUPERVISOR-CHAIN-019)
  try {
    if (db.taskNodeRecord?.create) {
      await db.taskNodeRecord.create({
        data: {
          taskCode: `TMS-CALL-L1-${cleanPhone.slice(-6)}`,
          title: `MD Occasion Call Queue (WA L1 DNC): ${input.ownerName || e164}`,
          category: 'CLIENT_RELATIONSHIP_RETENTION',
          priority: 'NORMAL',
          status: 'PENDING',
          action: 'MD_PERSONAL_OCCASION_CALL_AND_RECORD_SECOND_CONSENT',
          results: `WhatsApp Rejection Level 1 (${reason}). Queued for ${occasion}. Record Level 2 Call Consent after phone discussion.`,
          meritXP: 25,
          statutoryAuthority: 'CHANNEL_CONSENT_TWO_LEVEL_POLICY',
          actorType: 'AI_EMPLOYEE',
          actorCode: 'SUP-05-2-01-1',
          actorName: 'AI Supervisor Nina (Consent & Call Retention)',
          departmentCode: 'DEPT-05',
          divisionCode: 'DIV-05-2',
          supervisorCode: 'SUP-05-2-01-1',
          supervisorChain: 'MD-01 -> WC-COO-01 -> DIR-05 -> MGR-05-2 -> AMGR-05-2-01 -> SUP-05-2-01-1',
        },
      });
    }
  } catch (err: any) {
    log.warn('TMS occasion call task creation skipped:', err instanceof Error ? err.message : String(err));
  }

  return {
    id: unwrapMongoId(saved._id || saved.id),
    phone: cleanPhone,
    rejectionLevel: saved.rejectionLevel ?? 1,
    callConsent: saved.callConsent ?? 'PENDING',
    callQueueStatus: saved.callQueueStatus ?? 'QUEUED_OCCASION_CALL',
    nextOccasionTarget: saved.nextOccasionTarget ?? occasion,
    forwarded: true,
  };
}

/**
 * Level 2 Call Consent Handler:
 * Saves the second consent outcome after Arslan's personal phone call discussion.
 */
export async function recordSecondConsentForCall(input: RecordCallConsentInput) {
  const cleanPhone = normalizeCanonicalPhone(input.phone);
  if (!cleanPhone) throw new Error('Valid phone number is required');

  const db = input.dbOverride || defaultDb;
  const now = new Date();
  const isLevel2Reject = input.callConsent === 'REJECTED';
  const reEnableWa = input.callConsent === 'GRANTED' && input.reEnableWhatsapp === true;

  const callQueueStatus: CallQueueStatus = isLevel2Reject
    ? 'PERMANENT_DNC_LEVEL_2'
    : input.callConsent === 'GRANTED'
      ? 'CALLED_CONVERTED'
      : 'CALLED_CALLBACK_NEXT_OCCASION';

  const rejectionLevel = isLevel2Reject ? 2 : reEnableWa ? 0 : 1;

  return await upsertConsentDoc(
    db,
    cleanPhone,
    {
      consent: reEnableWa ? true : false,
      rejectionLevel,
      callConsent: input.callConsent,
      callConsentUpdatedAt: now,
      callOutcomeNotes: input.notes,
      callQueueStatus,
      nextOccasionTarget: input.nextOccasionTarget,
    },
    {
      optedOutAt: reEnableWa ? null : now,
      nextOccasionTarget: input.nextOccasionTarget || DEFAULT_OCCASION,
    }
  );
}

/**
 * Lists all Level-1 & Level-2 occasion call queue records plus KPI breakdown for the CRM Call Section.
 */
export async function listOccasionCallQueue(dbOverride?: any) {
  const db = dbOverride || defaultDb;
  let records: any[] = [];

  if (typeof db.$runCommandRaw === 'function') {
    const res = await db.$runCommandRaw({
      find: 'WhatsAppConsent',
      filter: {
        $or: [
          { rejectionLevel: { $gte: 1 } },
          { consent: false },
          { callQueueStatus: { $exists: true, $ne: 'NONE' } },
        ],
      },
      sort: { updatedAt: -1 },
      limit: 250,
    });
    records = res?.cursor?.firstBatch || [];
  } else {
    records = await db.whatsAppConsent.findMany({
      where: {
        OR: [
          { rejectionLevel: { gte: 1 } },
          { consent: false },
          { callQueueStatus: { not: 'NONE' } },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      take: 250,
    });
  }

  const normalized = records
    .filter((r: any) => {
      const d = String(r.phone || '').replace(/\D/g, '');
      // Exclude non-callable WhatsApp group JIDs (16-18 digits), @lid IDs (14-15 digits), and empty strings
      return d.length >= 9 && d.length <= 13;
    })
    .map((r: any) => ({
    id: unwrapMongoId(r._id || r.id),
    phone: String(r.phone || '').startsWith('+') ? r.phone : `+${r.phone}`,
    phoneDigits: String(r.phone || ''),
    ownerName: r.ownerName || 'DH2 Property Owner',
    cluster: r.cluster || 'DAMAC Hills 2',
    whatsappConsent: Boolean(r.consent),
    whatsappRejectionReason: r.whatsappRejectionReason || 'WhatsApp opt-out (Rejection Level 1)',
    rejectionLevel: r.rejectionLevel ?? (r.consent ? 0 : 1),
    callConsent: (r.callConsent || 'PENDING') as CallConsentDecision,
    callQueueStatus: (r.callQueueStatus === 'NONE' && !r.consent ? 'QUEUED_OCCASION_CALL' : r.callQueueStatus || 'QUEUED_OCCASION_CALL') as CallQueueStatus,
    callOutcomeNotes: r.callOutcomeNotes || null,
    nextOccasionTarget: r.nextOccasionTarget || DEFAULT_OCCASION,
    forwardedToCallSectionAt: unwrapMongoDate(r.forwardedToCallSectionAt || r.optedOutAt || r.createdAt),
    callConsentUpdatedAt: unwrapMongoDate(r.callConsentUpdatedAt),
  }));

  return {
    total: normalized.length,
    summary: {
      level1QueuedForCall: normalized.filter((x: any) => x.rejectionLevel === 1 && (x.callQueueStatus === 'QUEUED_OCCASION_CALL' || x.callQueueStatus === 'CALLED_CALLBACK_NEXT_OCCASION')).length,
      convertedOnCall: normalized.filter((x: any) => x.callConsent === 'GRANTED').length,
      level2PermanentDnc: normalized.filter((x: any) => x.rejectionLevel === 2 || x.callConsent === 'REJECTED').length,
    },
    items: normalized,
  };
}
