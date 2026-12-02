import { isDncOptOutKeyword } from './campaignGuardrails.fp.js';

export function evaluateInboundDnc(
  simPhone: string,
  senderPhone: string,
  messageBody: string,
): { shouldSuppress: boolean; simPhone: string; senderPhone: string; reason?: string } {
  if (isDncOptOutKeyword(messageBody)) {
    return {
      shouldSuppress: true,
      simPhone,
      senderPhone,
      reason: `DNC_KEYWORD_DETECTED on ${simPhone}`,
    };
  }
  return { shouldSuppress: false, simPhone, senderPhone };
}
