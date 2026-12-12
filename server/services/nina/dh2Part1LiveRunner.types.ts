/**
 * dh2Part1LiveRunner.types.ts
 * Types and default runtime dependencies for DH2 Part 1 Live Campaign Runner (AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { NinaAreaTargetManager } from './ninaAreaTargetManager.js';
import { NINA_HUNTER_FLEET } from './ninaHunterFleetConfig.js';
import { lindaMultiSimPool, normalizePhoneDigits } from '../whatsapp/LindaMultiSimPoolService.js';
import type { NinaPreSendAnalysis } from './ninaPreSendConversationAnalyzer.js';

export interface Part1TickResult {
  action: 'sent' | 'skipped_paused' | 'skipped_curfew' | 'skipped_daily_cap' | 'skipped_no_targets' | 'skipped_no_sim' | 'failed';
  recipientPhone?: string;
  senderSim?: string;
  reason?: string;
  todaySentCount: number;
  todayFailedCount: number;
}

export interface Part1RunnerDeps {
  sentLogPath?: string;
  draftsPath?: string;
  isPart1Running?: () => boolean;
  updateCompletedCount?: (totalContacted: number) => void;
  getConnectedEngine?: (senderPhone: string) => { phone: string; sendMessage: (to: string, body: string) => Promise<unknown> } | null;
  isSessionRecovering?: (simPhone: string) => boolean;
  checkSuppressed?: (digits: string) => Promise<boolean>;
  suppressOptOut?: (phone: string, reason: string, meta?: { ownerName?: string; cluster?: string }) => Promise<unknown>;
  inspectLiveHistory?: (phone: string, preferredSim: string) => Promise<NinaPreSendAnalysis>;
  recordDelivery?: (entry: any) => Promise<void> | void;
  syncDailySummary?: (payload: any) => Promise<boolean>;
  nowDate?: () => Date;
}

export function defaultIsPart1Running(): boolean {
  const mgr = new NinaAreaTargetManager();
  const campaigns = mgr.loadAllCampaigns();
  const dh2 = campaigns.find((c: any) => c.campaignId === 'camp-damac-hills-2');
  const part1 = dh2?.parts?.find((p: any) => p.partId === 'part-1-discovery-greeting');
  return part1?.status === 'running';
}

export function defaultUpdateCompletedCount(totalContacted: number): void {
  const filePath = path.resolve(process.cwd(), 'data/campaign-workspace/area-campaign-targets.json');
  if (!fs.existsSync(filePath)) return;
  try {
    const list = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const dh2 = Array.isArray(list) ? list.find((c: any) => c.campaignId === 'camp-damac-hills-2') : null;
    if (!dh2) return;
    dh2.contactedCount = totalContacted;
    dh2.pendingCount = Math.max(0, (dh2.totalUniqueOwnersCount || 0) - totalContacted);
    const part1 = dh2.parts?.find((p: any) => p.partId === 'part-1-discovery-greeting');
    if (part1) part1.completedUnits = totalContacted;
    dh2.lastUpdated = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf8');
  } catch { /* non-fatal */ }
}

export function defaultGetConnectedEngine(senderPhone: string) {
  const account = lindaMultiSimPool.findAccount(senderPhone);
  const eng = account ? lindaMultiSimPool.getEngineForAccount(account) : null;
  if (!account || !eng?.isConnected()) return null;
  return { phone: account.phoneNumber, sendMessage: (to: string, body: string) => eng.sendMessage(to, body) };
}

export function getDailyCapForSim(simPhone: string): number {
  const clean = normalizePhoneDigits(simPhone);
  return NINA_HUNTER_FLEET.find((a: any) => a.digits === clean)?.dailyNewConvLimit ?? 12;
}
