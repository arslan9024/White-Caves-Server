/**
 * Pure FP PDC Cheque Bounce Escalation Workflow (Fix 56)
 * Zero I/O imports (AEG-046).
 */

export type PdcBounceStage =
  | 'bounced'
  | 'notice_sent'
  | 'three_day_grace'
  | 'rera_dispute'
  | 'legal_escalation'
  | 'resolved';

export interface PdcBounceState {
  chequeNumber: string;
  amountAed: number;
  stage: PdcBounceStage;
  bouncedAtIso: string;
  graceEndsAtIso?: string;
  penaltyFeeAed: number;
}

export function escalatePdcBounce(
  state: PdcBounceState,
  action: 'send_notice' | 'start_grace' | 'file_rera' | 'escalate_legal' | 'resolve',
  nowIso: string
): PdcBounceState {
  switch (action) {
    case 'send_notice':
      return { ...state, stage: 'notice_sent' };
    case 'start_grace': {
      const graceEnd = new Date(new Date(nowIso).getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
      return { ...state, stage: 'three_day_grace', graceEndsAtIso: graceEnd };
    }
    case 'file_rera':
      return { ...state, stage: 'rera_dispute', penaltyFeeAed: state.penaltyFeeAed + 500 };
    case 'escalate_legal':
      return { ...state, stage: 'legal_escalation', penaltyFeeAed: state.penaltyFeeAed + 1500 };
    case 'resolve':
      return { ...state, stage: 'resolved' };
  }
}
