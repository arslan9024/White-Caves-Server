const COBROKE_REGEX = /\b(co.?broke|cobroke|agent|broker|brokerage|rera|brn|orn|commission split|client looking)\b/i;

export function detectCobrokeInbound(messageText: string): {
  isCobroke: boolean;
  routeTo: string;
} {
  const isCobroke = COBROKE_REGEX.test(messageText || '');
  return {
    isCobroke,
    routeTo: isCobroke ? 'NinaPartnerIntelService' : 'StandardLeadPipeline',
  };
}
