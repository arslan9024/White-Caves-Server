/**
 * dh2Part1SentLedger.ts
 * White Caves Real Estate LLC — Idempotent Sent Ledger & Draft Loader for DH2 Part 1 Runner
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { LandlordCampaignDraft } from './ninaLandlordCampaignService.js';

export const DEFAULT_SENT_LOG_PATH = () =>
  path.resolve(process.cwd(), 'data/campaign-workspace/dh2-part1-sent-log.json');
export const DEFAULT_DRAFTS_PATH = () =>
  path.resolve(process.cwd(), 'data/campaign-workspace/nina-pending-drafts.json');

export interface Dh2SentEntry {
  phoneDigits: string;
  recipientPhone: string;
  senderSim: string;
  ownerName: string;
  cluster: string;
  stage: string;
  status: 'sent' | 'failed' | 'dnc_suppressed' | 'skipped_history' | 'no_whatsapp';
  dateGst: string;
  timestampIso: string;
  error?: string;
  reason?: string;
}

export interface Dh2SentLedger {
  updatedAt: string;
  entries: Dh2SentEntry[];
}

export function getTodayGstDate(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
}

export function loadSentLedger(filePath = DEFAULT_SENT_LOG_PATH()): Dh2SentLedger {
  if (!fs.existsSync(filePath)) return { updatedAt: new Date().toISOString(), entries: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Dh2SentLedger;
    return { updatedAt: parsed.updatedAt || new Date().toISOString(), entries: Array.isArray(parsed.entries) ? parsed.entries : [] };
  } catch {
    return { updatedAt: new Date().toISOString(), entries: [] };
  }
}

export function saveSentLedger(ledger: Dh2SentLedger, filePath = DEFAULT_SENT_LOG_PATH()): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  ledger.updatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(ledger, null, 2), 'utf8');
}

export function loadPart1Drafts(draftsPath = DEFAULT_DRAFTS_PATH()): LandlordCampaignDraft[] {
  if (!fs.existsSync(draftsPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(draftsPath, 'utf8'));
    const drafts = Array.isArray(parsed?.drafts) ? (parsed.drafts as LandlordCampaignDraft[]) : [];
    return [
      ...drafts.filter((d: any) => d.lifecycleStage === 'STAGE_0_DISCOVERY' || d.lifecycleStage === 'STAGE_1_AVAILABILITY_CHECK'),
      ...drafts.filter((d: any) => d.lifecycleStage !== 'STAGE_0_DISCOVERY' && d.lifecycleStage !== 'STAGE_1_AVAILABILITY_CHECK'),
    ];
  } catch {
    return [];
  }
}

export function buildPart1DeliveryEntry(
  now: Date,
  cleanTo: string,
  draft: LandlordCampaignDraft,
  simPhone: string,
  status: 'sent' | 'dnc_suppressed' | 'skipped_history' | 'no_whatsapp' | 'error',
  error?: string
) {
  return {
    id: `dlv-p1-${Date.now().toString(36)}`,
    timestamp: now.toISOString(),
    sequenceKey: 'DH2_LANDLORD_DISCOVERY' as const,
    to: cleanTo,
    contactName: draft.ownerName,
    cluster: draft.cluster,
    assignedSim: simPhone,
    simTier: (simPhone.includes('505760056') ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH') as 'PRIMARY_MASTER_CLOSER' | 'HUNTER_OUTREACH',
    delayMs: 0,
    message: draft.messageBody,
    privacyAuditPassed: true,
    spamRiskScore: 0,
    status,
    error,
  };
}
