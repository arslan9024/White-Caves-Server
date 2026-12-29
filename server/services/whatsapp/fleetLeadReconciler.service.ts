/**
 * WhatsApp Fleet Lead Reconciliation Worker
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (OOP service)
 */

import { db as prisma } from '../../db';
import {
  classifyLeadTemperature,
  type ChatMessageSample,
  type LeadTemperatureTier,
} from '../ai/leadTemperature.fp';
import { canonicalizePhone, maskPhoneForLog } from '../ai/phoneNormalizer.fp';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import { leadEscalationService } from './leadEscalation.service';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { getSocketServer } from '../socketServer.js';

export interface FleetChatSnapshot {
  phoneDigits: string;
  chatId: string;
  messages: readonly ChatMessageSample[];
}

export interface FleetSimSession {
  phoneDigits: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'QR_PENDING';
  fetchChats: () => Promise<FleetChatSnapshot[]>;
}

export interface FleetReconcileSummary {
  dryRun: boolean;
  simsScanned: number;
  simsSkippedOffline: number;
  chatsInspected: number;
  promotedToCold: number;
  promotedToWarm: number;
  escalatedToMasterHot: number;
  perSimCounts: Record<string, Record<LeadTemperatureTier, number>>;
  durationMs: number;
}

const TIER_SCORE_MAP: Record<LeadTemperatureTier, number> = {
  ICE_COLD: 10,
  COLD: 40,
  WARM: 70,
  HOT: 90,
};

export class FleetLeadReconcilerService {
  /**
   * Reconciles all connected WhatsApp fleet sessions sequentially,
   * promoting ICE_COLD -> COLD -> WARM -> HOT and escalating HOT leads to Master.
   */
  async reconcileFleet(
    sessions: readonly FleetSimSession[],
    options: { dryRun?: boolean } = {},
  ): Promise<FleetReconcileSummary> {
    const startMs = Date.now();
    const dryRun = options.dryRun ?? true;

    const summary: FleetReconcileSummary = {
      dryRun,
      simsScanned: 0,
      simsSkippedOffline: 0,
      chatsInspected: 0,
      promotedToCold: 0,
      promotedToWarm: 0,
      escalatedToMasterHot: 0,
      perSimCounts: {},
      durationMs: 0,
    };

    for (const session of sessions) {
      if (session.status !== 'CONNECTED') {
        summary.simsSkippedOffline += 1;
        console.warn(`[FleetReconciler] Skipping offline line ${session.phoneDigits} (${session.status})`);
        continue;
      }

      summary.simsScanned += 1;
      summary.perSimCounts[session.phoneDigits] = { ICE_COLD: 0, COLD: 0, WARM: 0, HOT: 0 };

      const chats = await session.fetchChats();
      for (const chat of chats) {
        if (chat.chatId.endsWith('@g.us') || chat.chatId === 'status@broadcast') continue;
        summary.chatsInspected += 1;

        const canonicalPhone = canonicalizePhone(chat.chatId);
        if (!canonicalPhone) continue;

        const lead = await prisma.lead.findFirst({
          where: {
            OR: [{ tenantPhone: canonicalPhone }, { phone: canonicalPhone }],
          },
          select: {
            id: true,
            scoreTier: true,
            scoreBreakdown: true,
            roles: true,
          },
        });

        if (!lead) continue;

        const breakdown = (lead.scoreBreakdown as Record<string, unknown> | null) ?? {};
        const currentTier = normalizeTier(lead.scoreTier);
        const tierLockedByHuman = breakdown.tierLockedByHuman === true;

        const result = classifyLeadTemperature(chat.messages, currentTier, tierLockedByHuman);
        summary.perSimCounts[session.phoneDigits][result.nextTier] += 1;

        if (result.nextTier !== currentTier) {
          if (result.nextTier === 'COLD') summary.promotedToCold += 1;
          if (result.nextTier === 'WARM') summary.promotedToWarm += 1;
          if (result.nextTier === 'HOT') summary.escalatedToMasterHot += 1;

          if (!dryRun) {
            const nextRoles =
              result.detectedRole !== 'UNKNOWN'
                ? Array.from(new Set([...(lead.roles || []), result.detectedRole]))
                : lead.roles || [];

            await prisma.lead.update({
              where: { id: lead.id },
              data: {
                scoreTier: result.nextTier,
                score: TIER_SCORE_MAP[result.nextTier],
                roles: nextRoles,
                scoreBreakdown: {
                  ...breakdown,
                  originPhoneDigits: breakdown.originPhoneDigits ?? session.phoneDigits,
                  activeOwnerPhoneDigits:
                    result.nextTier === 'HOT'
                      ? FLEET_MASTER_PHONE_DIGITS
                      : (breakdown.activeOwnerPhoneDigits ?? session.phoneDigits),
                  triggers: result.triggers,
                  confidence: result.confidence,
                  lastReconciledAt: new Date().toISOString(),
                } as object,
              },
            });
          }

          if (result.nextTier === 'HOT') {
            await leadEscalationService.escalateToMaster(
              lead.id,
              session.phoneDigits,
              result.triggers.join(',') || 'HOT_INTENT',
              { dryRun },
            );
          }

          if (!dryRun) {
            try {
              const socketSrv = getSocketServer() as unknown as {
                io?: { to: (room: string) => { emit: (ev: string, data: unknown) => void } };
              };
              socketSrv?.io?.to('crm').emit('fleet:lead:promoted', {
                leadId: lead.id,
                phoneDigits: session.phoneDigits,
                previousTier: currentTier,
                nextTier: result.nextTier,
                escalatedToMaster: result.nextTier === 'HOT',
                timestamp: new Date().toISOString(),
              });
            } catch {
              // Socket server may not be initialized in CLI/test contexts
            }
          }

          console.info(
            `[FleetReconciler] ${dryRun ? '[DRY-RUN] ' : ''}${maskPhoneForLog(canonicalPhone)} ${currentTier} -> ${result.nextTier} (${session.phoneDigits})`,
          );
        }
      }
    }

    summary.durationMs = Date.now() - startMs;
    return summary;
  }
}

function normalizeTier(raw: string | null | undefined): LeadTemperatureTier {
  const upper = (raw || '').toUpperCase();
  if (upper === 'ICE_COLD' || upper === 'COLD' || upper === 'WARM' || upper === 'HOT') {
    return upper;
  }
  return 'COLD';
}

export const fleetLeadReconcilerService = new FleetLeadReconcilerService();

/**
 * Builds FleetSimSession adapters from live LindaMultiSimPoolService accounts.
 */
export function buildLiveFleetSessions(): FleetSimSession[] {
  const accounts = lindaMultiSimPool.listPoolAccounts();
  return accounts.map((account) => {
    const status: FleetSimSession['status'] = account.isConnected
      ? 'CONNECTED'
      : account.qrAvailable
        ? 'QR_PENDING'
        : 'DISCONNECTED';

    return {
      phoneDigits: account.digits || account.id,
      status,
      fetchChats: async (): Promise<FleetChatSnapshot[]> => {
        if (!account.isConnected) return [];
        const engine = lindaMultiSimPool.getEngineForAccount(account);
        const client = (engine as unknown as {
          client?: {
            getChats?: () => Promise<Array<{
              id?: { _serialized?: string };
              fetchMessages?: (opts: { limit: number }) => Promise<Array<{
                fromMe?: boolean;
                body?: string;
                timestamp?: number;
              }>>;
            }>>;
          };
        }).client;

        if (!client?.getChats) return [];
        const rawChats = await client.getChats();
        const snapshots: FleetChatSnapshot[] = [];

        for (const chat of rawChats) {
          const chatId = chat.id?._serialized;
          if (!chatId || chatId.endsWith('@g.us') || chatId === 'status@broadcast') continue;
          const rawMsgs = chat.fetchMessages ? await chat.fetchMessages({ limit: 25 }) : [];
          snapshots.push({
            phoneDigits: account.digits || account.id,
            chatId,
            messages: rawMsgs.map((m) => ({
              fromMe: Boolean(m.fromMe),
              body: m.body || '',
              timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
            })),
          });
        }
        return snapshots;
      },
    };
  });
}
