export function formatBilingualReply(
  lang: 'EN' | 'AR',
  ownerName: string,
  cluster: string,
): { text: string; dir: 'ltr' | 'rtl' } {
  const name = ownerName || (lang === 'AR' ? 'المالك الكريم' : 'Valued Owner');
  if (lang === 'AR') {
    return {
      text: `\u200Fمرحباً ${name}، لدينا مشترٍ جاد لوحدتكم في ${cluster} (داماك هيلز 2). هل ما زالت متاحة؟`,
      dir: 'rtl',
    };
  }
  return {
    text: `Hello ${name}, we have a qualified buyer for your unit in ${cluster} (DAMAC Hills 2). Is it still available?`,
    dir: 'ltr',
  };
}
