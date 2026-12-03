/**
 * leasingPipeline.service.ts — OOP Service (AEG-046)
 *
 * Speed-to-Lead & 4-Stage Leasing Pipeline with Confidence-Gated HITL Escalation.
 * Connects inbound portal leads (POST /api/leads) and WhatsApp inquiries (Linda)
 * to auto-qualify leads, compute top 3 matching units via leasingGraphMatcher.fp.ts,
 * validate outbound copy via messageReflexionCritic.fp.ts, and queue 24h/2h reminders.
 */

import {
  matchTenantToUnits,
  type AvailableUnitNode,
  type LeasingMatchEdge,
  type TenantLeadProfile,
} from '../ai/leasingGraphMatcher.fp';
import {
  evaluateMessageWithCritic,
  type ReflexionCriticResult,
} from '../ai/messageReflexionCritic.fp';

export type LeasingStage =
  | 'INBOUND_QUALIFICATION'
  | 'UNIT_MATCHED'
  | 'VIEWING_SCHEDULED'
  | 'HITL_CONTRACT_APPROVAL';

export type HitlEscalationKind =
  | 'COUNTER_OFFER'
  | 'VIEWING_CONFIRMATION'
  | 'DLD_TENANCY_DRAFT'
  | 'FORM_A_B_DRAFT';

export type HitlApprovalItem = {
  id: string;
  leadId: string;
  tenantName: string;
  kind: HitlEscalationKind;
  summary: string;
  confidenceScore: number;
  status: 'PENDING_MD_APPROVAL' | 'APPROVED' | 'REJECTED';
  createdAtIso: string;
};

export type ViewingReminderPlan = {
  leadId: string;
  unitId: string;
  viewingIso: string;
  remind24hIso: string;
  remind2hIso: string;
};

export type QualifiedLeadResult = {
  stage: LeasingStage;
  lead: TenantLeadProfile;
  topMatches: LeasingMatchEdge[];
  draftedOutreach: ReflexionCriticResult;
  autoDispatched: boolean;
  hitlEscalation?: HitlApprovalItem;
};

export class LeasingPipelineService {
  private readonly hitlQueue = new Map<string, HitlApprovalItem>();

  /**
   * Auto-qualify an inbound portal or WhatsApp lead, compute top 3 unit matches,
   * and run the Reflexion Critic on the initial WhatsApp outreach.
   */
  qualifyAndMatchLead(
    lead: TenantLeadProfile,
    availableUnits: AvailableUnitNode[],
    confidenceScore = 0.85,
  ): QualifiedLeadResult {
    const topMatches = matchTenantToUnits(lead, availableUnits, 3);
    const best = topMatches[0];

    const rawDraft = best
      ? `Hi ${lead.tenantName}, thanks for your inquiry with White Caves! We found ${topMatches.length} matching ${lead.bedrooms}BR options in ${best.cluster} starting at AED ${best.annualRentAed.toLocaleString()}/yr (${lead.preferredCheques} cheques). Would you like to book a viewing this week?`
      : `Hi ${lead.tenantName}, thanks for contacting White Caves! Could you confirm your preferred Dubai community and move-in date so we can shortlist the best units for you?`;

    const draftedOutreach = evaluateMessageWithCritic({
      draftMessage: rawDraft,
      channel: 'WHATSAPP_INITIAL',
    });

    const autoDispatched =
      draftedOutreach.approved &&
      !draftedOutreach.requiresHumanTakeover &&
      confidenceScore >= 0.75;

    return {
      stage: best ? 'UNIT_MATCHED' : 'INBOUND_QUALIFICATION',
      lead,
      topMatches,
      draftedOutreach,
      autoDispatched,
    };
  }

  /**
   * Build 24h and 2h viewing reminder timestamps and queue a HITL viewing confirmation.
   */
  scheduleViewingWithReminders(
    leadId: string,
    tenantName: string,
    unitId: string,
    viewingIso: string,
  ): { reminders: ViewingReminderPlan; hitlItem: HitlApprovalItem } {
    const viewingMs = new Date(viewingIso).getTime();
    const remind24hIso = new Date(viewingMs - 24 * 60 * 60 * 1000).toISOString();
    const remind2hIso = new Date(viewingMs - 2 * 60 * 60 * 1000).toISOString();

    const hitlItem = this.enqueueHitlApproval({
      leadId,
      tenantName,
      kind: 'VIEWING_CONFIRMATION',
      summary: `Confirm viewing for ${tenantName} on unit ${unitId} at ${viewingIso}`,
      confidenceScore: 0.72,
    });

    return {
      reminders: { leadId, unitId, viewingIso, remind24hIso, remind2hIso },
      hitlItem,
    };
  }

  /**
   * Enqueue a counter-offer, viewing confirmation, or DLD Tenancy/Form A/B draft
   * for 1-click MD approval.
   */
  enqueueHitlApproval(params: {
    leadId: string;
    tenantName: string;
    kind: HitlEscalationKind;
    summary: string;
    confidenceScore: number;
  }): HitlApprovalItem {
    const id = `hitl_${params.kind.toLowerCase()}_${params.leadId}_${Date.now()}`;
    const item: HitlApprovalItem = {
      id,
      leadId: params.leadId,
      tenantName: params.tenantName,
      kind: params.kind,
      summary: params.summary,
      confidenceScore: params.confidenceScore,
      status: 'PENDING_MD_APPROVAL',
      createdAtIso: new Date().toISOString(),
    };
    this.hitlQueue.set(id, item);
    return item;
  }

  /**
   * 1-click MD approval or rejection of a queued HITL item.
   */
  resolveHitlApproval(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
  ): HitlApprovalItem | null {
    const existing = this.hitlQueue.get(id);
    if (!existing) return null;
    const updated: HitlApprovalItem = { ...existing, status: decision };
    this.hitlQueue.set(id, updated);
    return updated;
  }

  listPendingApprovals(): HitlApprovalItem[] {
    return Array.from(this.hitlQueue.values()).filter(
      (item: any) => item.status === 'PENDING_MD_APPROVAL',
    );
  }
}

export const leasingPipelineService = new LeasingPipelineService();
