// server/services/whatsapp/inboundReplyRouter.service.ts (< 350 lines | AEG-042 & AEG-046)
import { evaluateLeadHeatTransition, type LeadHeatTier } from './campaignDispatch.fp';
import { PRIMARY_MASTER_PHONE, shouldShiftToPrimaryMaster } from './hotDealIntake.fp';

export interface InboundThreadState {
  readonly threadId: string;
  readonly currentTier: LeadHeatTier;
  readonly manualMuteUntilIso: string | null;
}

export interface InboundRouteDecision {
  readonly nextTier: LeadHeatTier;
  readonly promoted: boolean;
  readonly botMuted: boolean;
  readonly escalateToMaster: boolean;
  readonly masterAccountPhone: string;
}

const MASTER_ACCOUNT_PHONE = PRIMARY_MASTER_PHONE;
const MUTE_DURATION_MS = 30 * 60 * 1000;

export class InboundReplyRouterService {
  private readonly muteMap = new Map<string, string>();

  public setManualMute(threadId: string, enabled: boolean, nowMs: number = Date.now()): string | null {
    if (!enabled) {
      this.muteMap.delete(threadId);
      return null;
    }
    const untilIso = new Date(nowMs + MUTE_DURATION_MS).toISOString();
    this.muteMap.set(threadId, untilIso);
    return untilIso;
  }

  public isBotMuted(threadId: string, nowMs: number = Date.now()): boolean {
    const untilIso = this.muteMap.get(threadId);
    if (!untilIso) return false;
    return Date.parse(untilIso) > nowMs;
  }

  public routeInbound(
    thread: InboundThreadState,
    inboundText: string,
    hasViewingIntent: boolean,
    nowMs: number = Date.now()
  ): InboundRouteDecision {
    const nextTier = evaluateLeadHeatTransition(thread.currentTier, inboundText, hasViewingIntent);
    const promoted = nextTier !== thread.currentTier;
    const muteIso = thread.manualMuteUntilIso ?? this.muteMap.get(thread.threadId) ?? null;
    const botMuted = muteIso !== null && Date.parse(muteIso) > nowMs;

    return {
      nextTier,
      promoted,
      botMuted,
      escalateToMaster: shouldShiftToPrimaryMaster(nextTier),
      masterAccountPhone: MASTER_ACCOUNT_PHONE,
    };
  }
}
