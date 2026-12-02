export function formatBilingualContractHeader(
  contractType: 'EJARI' | 'OQOOD',
  contractNumber: string,
): { titleEn: string; titleAr: string; contractNumber: string } {
  return {
    titleEn: contractType === 'EJARI' ? 'Tenancy Contract (Ejari)' : 'Off-Plan Registration (Oqood)',
    titleAr: contractType === 'EJARI' ? 'عقد إيجار (إيجاري)' : 'تسجيل عقار على الخارطة (عقود)',
    contractNumber,
  };
}
