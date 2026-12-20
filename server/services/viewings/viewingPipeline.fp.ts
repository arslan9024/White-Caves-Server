// server/services/viewings/viewingPipeline.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
export type ViewingOutcome = 'OFFER_MADE' | 'PROCEED_TO_CONTRACT' | 'NO_SHOW' | 'FOLLOW_UP';
export type DealType = 'LEASING' | 'SALE';

export interface DealBootstrapPayload {
  readonly dealType: DealType;
  readonly initialStage: string;
  readonly requiredForms: readonly string[];
  readonly vatRate: number;
  readonly ejariRequired: boolean;
}

const MIN_ADVANCE_MS = 60 * 60 * 1000;

export function validateViewingSlotDubai(
  slotIso: string,
  nowUtc: Date = new Date(0)
): { valid: boolean; reason?: string } {
  const slotMs = Date.parse(slotIso);
  if (Number.isNaN(slotMs)) {
    return { valid: false, reason: 'INVALID_SLOT_TIMESTAMP' };
  }
  if (slotMs - nowUtc.getTime() < MIN_ADVANCE_MS) {
    return { valid: false, reason: 'MINIMUM_60_MIN_ADVANCE_REQUIRED' };
  }
  const slotDate = new Date(slotMs);
  const dubaiHour = (slotDate.getUTCHours() + 4) % 24;
  if (dubaiHour < 9 || dubaiHour >= 20) {
    return { valid: false, reason: 'OUTSIDE_DUBAI_VIEWING_HOURS_09_20_GST' };
  }
  return { valid: true };
}

export function buildClientViewingConfirmation(
  clusterName: string,
  slotLabel: string,
  agentName: string
): string {
  const safeCluster = clusterName.replace(/\b(?:Unit|Plot|DEWA|Villa)\s*#?\s*[A-Z0-9-]+\b/gi, '').trim();
  return `Your DAMAC Hills 2 (${safeCluster}) viewing is confirmed for ${slotLabel}. Please meet ${agentName} at the ${safeCluster} cluster entrance gate.`;
}

export function buildLandlordViewingRequest(clusterName: string, slotLabel: string): string {
  return `Viewing Request: A pre-qualified prospect would like to view your property in DAMAC Hills 2 (${clusterName}) on ${slotLabel}. Reply YES to confirm viewing.`;
}

export function mapViewingOutcomeToDealStage(
  outcome: ViewingOutcome,
  dealType: DealType
): DealBootstrapPayload {
  if (outcome !== 'OFFER_MADE' && outcome !== 'PROCEED_TO_CONTRACT') {
    return {
      dealType,
      initialStage: 'POST_VIEWING_FOLLOW_UP',
      requiredForms: [],
      vatRate: 0.05,
      ejariRequired: false,
    };
  }
  if (dealType === 'LEASING') {
    return {
      dealType: 'LEASING',
      initialStage: 'OFFER_AND_CHEQUES',
      requiredForms: ['Form A', 'Form B', 'Ejari'],
      vatRate: 0.05,
      ejariRequired: true,
    };
  }
  return {
    dealType: 'SALE',
    initialStage: 'FORM_F_MOU_DRAFT',
    requiredForms: ['Form A', 'Form B', 'Form F'],
    vatRate: 0.05,
    ejariRequired: false,
  };
}
