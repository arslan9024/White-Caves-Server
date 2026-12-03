import type {
  ClassifiedCoBrokeIntent,
  SanitizedPropertySummary,
  SanitizedLeadSummary,
  CommissionSplitResult,
} from './coBrokeTypes';

/**
 * Pure FP Rule: Strips sensitive villa numbers, unit numbers, plot numbers, and street door keys.
 */
export function sanitizeListingText(rawText: string): string {
  if (!rawText) return '';
  return rawText
    // Remove specific unit/villa/plot digits (e.g., Villa 124, Unit 402, Plot 992)
    .replace(/\b(villa|unit|plot|door|flat|townhouse)\s*#?\s*([a-z0-9\-]+)/gi, '$1 [REDACTED]')
    // Remove standalone hashes followed by numbers
    .replace(/#\s*\d+[a-z]?/gi, '#[REDACTED]')
    .trim();
}

/**
 * Pure FP Function: Matches ASKING request against internal inventory, returning sanitized summaries.
 */
export function matchCoBrokeToInternalInventory(
  intent: ClassifiedCoBrokeIntent,
  properties: any[]
): SanitizedPropertySummary[] {
  const isLease = intent.dealType === 'LEASING';

  return properties
    .filter((p: any) => {
      // Must match deal type (Rental statusCode 1 vs Sale statusCode 5 or 7, or string type)
      const pType = (p.type || p.listingType || '').toUpperCase();
      const matchType = isLease
        ? pType.includes('RENT') || pType.includes('LEASE') || p.statusCode === 1
        : pType.includes('SALE') || p.statusCode === 5 || p.statusCode === 7;
      if (!matchType) return false;

      // Filter by community if specified
      if (intent.community) {
        const comm = (p.community || p.location || '').toLowerCase();
        const targetComm = intent.community.toLowerCase();
        if (!comm.includes(targetComm) && !targetComm.includes(comm)) return false;
      }

      // Filter by bedrooms if specified
      if (intent.bedrooms && p.bedrooms) {
        if (p.bedrooms !== intent.bedrooms) return false;
      }

      // Filter by budget / price range if specified (allow +- 20% flexibility)
      if (intent.budgetOrPriceAed && p.price) {
        const minBudget = intent.budgetOrPriceAed * 0.8;
        const maxBudget = intent.budgetOrPriceAed * 1.25;
        if (p.price < minBudget || p.price > maxBudget) return false;
      }

      return true;
    })
    .slice(0, 5)
    .map((p: any) => ({
      id: String(p.id || p._id),
      referenceNumber: p.referenceNumber || `WC-${String(p.id).slice(-4)}`,
      title: sanitizeListingText(p.title || `${p.bedrooms || 3}BR Villa in ${p.community || 'DH2'}`),
      community: p.community || 'DAMAC Hills 2',
      subCommunity: p.subCommunity || p.cluster,
      propertyType: p.propertyType || 'Villa',
      bedrooms: Number(p.bedrooms || 3),
      bathrooms: Number(p.bathrooms || 3),
      priceAed: Number(p.price || (isLease ? 95000 : 1500000)),
      chequesCount: p.chequesCount ? Number(p.chequesCount) : isLease ? 4 : undefined,
      layoutCode: p.layoutCode || p.unitType,
      dealType: intent.dealType,
      status: p.status || 'AVAILABLE',
    }));
}

/**
 * Pure FP Function: Matches PROVIDING supply against internal active leads.
 */
export function matchCoBrokeToInternalLeads(
  intent: ClassifiedCoBrokeIntent,
  leads: any[]
): SanitizedLeadSummary[] {
  const isLease = intent.dealType === 'LEASING';
  const targetClientType = isLease ? 'TENANT' : 'BUYER';

  return leads
    .filter((l: any) => {
      const role = (l.type || l.clientType || l.role || '').toUpperCase();
      if (!role.includes(targetClientType)) return false;

      if (intent.community) {
        const comm = (l.preferredCommunity || l.location || '').toLowerCase();
        const targetComm = intent.community.toLowerCase();
        if (!comm.includes(targetComm) && !targetComm.includes(comm)) return false;
      }

      if (intent.bedrooms && l.bedrooms) {
        if (l.bedrooms !== intent.bedrooms) return false;
      }

      return true;
    })
    .slice(0, 5)
    .map((l: any) => ({
      id: String(l.id || l._id),
      leadCode: l.leadCode || `LEAD-${String(l.id).slice(-4)}`,
      clientType: targetClientType,
      preferredCommunity: l.preferredCommunity || 'DAMAC Hills 2',
      bedrooms: l.bedrooms ? Number(l.bedrooms) : undefined,
      budgetAed: Number(l.budget || l.budgetAed || (isLease ? 100000 : 1600000)),
      status: l.status || 'ACTIVE_QUALIFIED',
    }));
}

/**
 * Pure FP Function: Commission split calculator (standard 50/50 broker split with UAE 5% VAT reserve).
 */
export function calculateCoBrokeSplit(
  totalCommissionAed: number,
  partnerSplitRatio = 0.5
): CommissionSplitResult {
  const validTotal = Math.max(0, Number(totalCommissionAed) || 0);
  const ratio = Math.min(1, Math.max(0, partnerSplitRatio));
  const partnerShareAed = Math.round(validTotal * ratio * 100) / 100;
  const internalShareAed = Math.round((validTotal - partnerShareAed) * 100) / 100;
  // UAE 5% VAT reserve on internal commission
  const statutoryVatAed = Math.round(internalShareAed * 0.05 * 100) / 100;
  const netCompanyAed = Math.round((internalShareAed - statutoryVatAed) * 100) / 100;

  return {
    totalCommissionAed: validTotal,
    partnerSplitRatio: ratio,
    internalSplitRatio: 1 - ratio,
    partnerShareAed,
    internalShareAed,
    statutoryVatAed,
    netCompanyAed,
  };
}
