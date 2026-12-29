// server/services/whatsapp/ninaOutreachSteps.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
export type ClientRelationship = 'NEVER_CONTACTED' | 'PREVIOUSLY_CONTACTED';
export type OutreachStage = 'NONE' | 'GREETING_SENT' | 'ICEBREAKER_SENT' | 'INQUIRY_SENT';
export type OutreachStep =
  | 'STEP_1_GREETING'
  | 'STEP_2_ICEBREAKER'
  | 'AWAITING_CLIENT_REPLY'
  | 'STEP_3_INQUIRY_READY';

export interface CrossSimThreadSummary {
  readonly phoneDigits: string;
  readonly lastContactAtIso: string;
  readonly messageCount: number;
}

export interface ClientGreetingContext {
  readonly relationship: ClientRelationship;
  readonly priorSimCount: number;
  readonly lastContactAtIso: string | null;
}

export interface ConversationStageState {
  readonly stage: OutreachStage;
  readonly inboundReplyCount: number;
  readonly relationship: ClientRelationship;
  readonly clusterName: string;
  readonly intent: 'RENT' | 'SALE';
}

export interface OutreachStepDecision {
  readonly step: OutreachStep;
  readonly blocked: boolean;
  readonly messageText: string | null;
}

export function normalizeFleetJid(rawPhoneOrJid: string): string {
  const stripped = rawPhoneOrJid.split('@')[0] ?? rawPhoneOrJid;
  let digits = stripped.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) digits = `971${digits.slice(1)}`;
  return digits;
}

export function classifyFleetContactHistory(
  threads: readonly CrossSimThreadSummary[]
): ClientGreetingContext {
  const active = threads.filter((t) => t.messageCount > 0);
  if (active.length === 0) {
    return { relationship: 'NEVER_CONTACTED', priorSimCount: 0, lastContactAtIso: null };
  }
  const uniqueSims = new Set(active.map((t) => t.phoneDigits));
  const sorted = [...active].sort((a, b) => b.lastContactAtIso.localeCompare(a.lastContactAtIso));
  return {
    relationship: 'PREVIOUSLY_CONTACTED',
    priorSimCount: uniqueSims.size,
    lastContactAtIso: sorted[0]?.lastContactAtIso ?? null,
  };
}

export function resolveNextOutreachStep(state: ConversationStageState): OutreachStepDecision {
  const safeCluster = state.clusterName
    .replace(/\b(?:Unit|Plot|DEWA|Villa)\s*#?\s*[A-Z0-9-]+\b/gi, '')
    .trim();

  if (state.stage === 'NONE') {
    const messageText =
      state.relationship === 'PREVIOUSLY_CONTACTED'
        ? 'Hello again! Hope you have been doing well.'
        : 'Hello! Hope you are having a great day.';
    return { step: 'STEP_1_GREETING', blocked: false, messageText };
  }

  if (state.stage === 'GREETING_SENT') {
    return {
      step: 'STEP_2_ICEBREAKER',
      blocked: false,
      messageText: `Quick check-in regarding ${safeCluster} — is now a good time for a brief message?`,
    };
  }

  if (state.stage === 'ICEBREAKER_SENT' && state.inboundReplyCount === 0) {
    return { step: 'AWAITING_CLIENT_REPLY', blocked: true, messageText: null };
  }

  const inquiry =
    state.intent === 'RENT'
      ? `I wanted to check if your property in ${safeCluster} is currently available for rent.`
      : `I wanted to check if your property in ${safeCluster} is currently available for sale.`;

  return { step: 'STEP_3_INQUIRY_READY', blocked: false, messageText: inquiry };
}
