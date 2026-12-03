import { type ComplianceRule, hasValue, isValidDate, isFutureDate, isPositiveNumber, isPhoneNumber, isValidEmiratesId } from './complianceRuleHelpers.js';

// ─── Rule Catalog ────────────────────────────────────────────────────────────

export const COMPLIANCE_RULES: ComplianceRule[] = [
  // ── Universal rules (all templates) ────────────────────────────────────

  {
    ruleId: 'UC-001',
    templateKeys: 'all',
    severity: 'error',
    title: 'Landlord / Seller Name Required',
    message: 'The landlord or seller full legal name must be present on all real estate documents.',
    uaeLawReference: 'Law 26/2007 Art. 4',
    check: (d: any) => hasValue(d, 'landlordName') || hasValue(d, 'sellerName'),
  },
  {
    ruleId: 'UC-002',
    templateKeys: 'all',
    severity: 'error',
    title: 'Tenant / Buyer Name Required',
    message: 'The tenant or buyer full legal name must be present on all real estate documents.',
    uaeLawReference: 'Law 26/2007 Art. 4',
    check: (d: any) => hasValue(d, 'tenantName') || hasValue(d, 'buyerName'),
  },
  {
    ruleId: 'UC-003',
    templateKeys: 'all',
    severity: 'error',
    title: 'Property Address Required',
    message: 'The property address or unit number is mandatory on all documents.',
    uaeLawReference: 'RERA Circular 21-2016',
    check: (d: any) => hasValue(d, 'propertyAddress') || hasValue(d, 'unitNumber'),
  },
  {
    ruleId: 'UC-004',
    templateKeys: 'all',
    severity: 'warning',
    title: 'Document Date Required',
    message: 'All documents must carry the date of execution.',
    uaeLawReference: 'Law 26/2007 Art. 7',
    check: (d: any) => isValidDate(d, 'documentDate') || isValidDate(d, 'agreementDate'),
  },

  // ── Tenancy Contract rules ──────────────────────────────────────────────

  {
    ruleId: 'TC-001',
    templateKeys: ['tenancy_contract'],
    severity: 'error',
    title: 'Lease Start Date Required',
    message: 'The tenancy contract must specify a commencement date.',
    uaeLawReference: 'Law 26/2007 Art. 9',
    check: (d: any) => isValidDate(d, 'leaseStartDate') || isValidDate(d, 'startDate'),
  },
  {
    ruleId: 'TC-002',
    templateKeys: ['tenancy_contract'],
    severity: 'error',
    title: 'Lease End Date Required',
    message: 'The tenancy contract must specify an expiry date.',
    uaeLawReference: 'Law 26/2007 Art. 9',
    check: (d: any) => isValidDate(d, 'leaseEndDate') || isValidDate(d, 'endDate'),
  },
  {
    ruleId: 'TC-003',
    templateKeys: ['tenancy_contract'],
    severity: 'error',
    title: 'Annual Rent (AED) Required',
    message: 'The annual rent amount in AED must be explicitly stated.',
    uaeLawReference: 'Law 26/2007 Art. 9',
    check: (d: any) => isPositiveNumber(d, 'annualRent') || isPositiveNumber(d, 'monthlyRent'),
  },
  {
    ruleId: 'TC-004',
    templateKeys: ['tenancy_contract'],
    severity: 'warning',
    title: 'Security Deposit Amount Recommended',
    message: 'Security deposit (typically 5% annual rent residential, 10% commercial) should be stated.',
    uaeLawReference: 'Law 26/2007 Art. 20',
    check: (d: any) => isPositiveNumber(d, 'securityDeposit') || isPositiveNumber(d, 'depositAmount'),
  },
  {
    ruleId: 'TC-005',
    templateKeys: ['tenancy_contract'],
    severity: 'error',
    title: 'Ejari Registration Requirement',
    message: 'All tenancy contracts in Dubai must be registered with Ejari (RERA online registration system).',
    uaeLawReference: 'Law 26/2007 Art. 22',
    check: (d: any) =>
      hasValue(d, 'ejariNumber') ||
      String(d['ejariAcknowledged'] ?? '').toLowerCase() === 'true' ||
      d['ejariAcknowledged'] === true,
  },
  {
    ruleId: 'TC-006',
    templateKeys: ['tenancy_contract'],
    severity: 'warning',
    title: 'Tenant Emirates ID Recommended',
    message: 'Tenant\'s Emirates ID number should be recorded for identity verification.',
    uaeLawReference: 'RERA Circular 21-2016',
    check: (d: any) => isValidEmiratesId(d, 'tenantEmiratesId') || hasValue(d, 'tenantPassportNumber'),
  },
  {
    ruleId: 'TC-007',
    templateKeys: ['tenancy_contract'],
    severity: 'warning',
    title: 'Number of Cheques (PDC)',
    message: 'The number of post-dated cheques should be specified in the tenancy contract.',
    uaeLawReference: 'Law 26/2007',
    check: (d: any) => isPositiveNumber(d, 'numberOfCheques'),
  },
  {
    ruleId: 'TC-008',
    templateKeys: ['tenancy_contract'],
    severity: 'info',
    title: 'RERA Rent Index Reference',
    message: 'Reference to the RERA Rent Index is recommended to validate rent increase calculations.',
    uaeLawReference: 'Decree 43/2013',
    check: (d: any) => hasValue(d, 'reraRentIndex') || hasValue(d, 'rentIndexRef'),
  },

  // ── Addendum rules ──────────────────────────────────────────────────────

  {
    ruleId: 'AD-001',
    templateKeys: ['addendum'],
    severity: 'error',
    title: 'Original Contract Reference Required',
    message: 'Addenda must reference the original tenancy contract number or date.',
    uaeLawReference: 'RERA Circular 21-2016',
    check: (d: any) => hasValue(d, 'originalContractRef') || hasValue(d, 'originalContractDate'),
  },
  {
    ruleId: 'AD-002',
    templateKeys: ['addendum'],
    severity: 'warning',
    title: 'Rent Increase Capped by Decree 43/2013',
    message: 'For rent increase addenda, the increase must not exceed the RERA rental index cap (0–20% based on market comparison).',
    uaeLawReference: 'Decree 43/2013',
    check: (d: any) => {
      if (!d['rentIncreasePercent']) return true; // Not applicable
      const pct = Number(d['rentIncreasePercent']);
      return !isNaN(pct) && pct <= 20;
    },
  },
  {
    ruleId: 'AD-003',
    templateKeys: ['addendum'],
    severity: 'error',
    title: '90-Day Notice for Rent Increase (Form 7)',
    message: 'Rent increase notice must be served at least 90 days before lease expiry (RERA Form 7).',
    uaeLawReference: 'Decree 43/2013 Art. 14',
    check: (d: any) => {
      if (!d['noticeDate'] || !d['leaseEndDate']) return true; // Can't check without both
      const notice = new Date(String(d['noticeDate']));
      const leaseEnd = new Date(String(d['leaseEndDate']));
      if (isNaN(notice.getTime()) || isNaN(leaseEnd.getTime())) return true;
      const daysDiff = Math.floor((leaseEnd.getTime() - notice.getTime()) / 86_400_000);
      return daysDiff >= 90;
    },
  },

  // ── Booking Form / MOU rules ────────────────────────────────────────────

  {
    ruleId: 'BF-001',
    templateKeys: ['booking_form'],
    severity: 'error',
    title: 'Purchase Price Required',
    message: 'The agreed sale price in AED must be stated on the booking form.',
    uaeLawReference: 'Law 4/2026',
    check: (d: any) => isPositiveNumber(d, 'purchasePrice') || isPositiveNumber(d, 'salePrice'),
  },
  {
    ruleId: 'BF-002',
    templateKeys: ['booking_form'],
    severity: 'error',
    title: 'Buyer Phone Number Required',
    message: 'Buyer\'s contact phone number is mandatory.',
    uaeLawReference: 'DLD Transfer Requirements',
    check: (d: any) => isPhoneNumber(d, 'buyerPhone'),
  },
  {
    ruleId: 'BF-003',
    templateKeys: ['booking_form'],
    severity: 'warning',
    title: 'Buyer Emirates ID / Passport Required',
    message: 'For DLD transfer, buyer\'s Emirates ID or passport number must be recorded.',
    uaeLawReference: 'DLD Requirements',
    check: (d: any) => isValidEmiratesId(d, 'buyerEmiratesId') || hasValue(d, 'buyerPassportNumber'),
  },
  {
    ruleId: 'BF-004',
    templateKeys: ['booking_form'],
    severity: 'info',
    title: 'Title Deed Number Recommended',
    message: 'Including the current title deed number speeds up the DLD transfer process.',
    uaeLawReference: 'DLD Requirements',
    check: (d: any) => hasValue(d, 'titleDeedNumber'),
  },

  // ── Offer Letter rules ──────────────────────────────────────────────────

  {
    ruleId: 'OL-001',
    templateKeys: ['offer_letter'],
    severity: 'error',
    title: 'Offer Amount Required',
    message: 'The offer price in AED must be explicitly stated.',
    check: (d: any) => isPositiveNumber(d, 'offerAmount') || isPositiveNumber(d, 'proposedRent'),
  },
  {
    ruleId: 'OL-002',
    templateKeys: ['offer_letter'],
    severity: 'warning',
    title: 'Offer Validity Period Recommended',
    message: 'The offer letter should specify how long the offer remains valid.',
    check: (d: any) => isFutureDate(d, 'offerValidUntil') || hasValue(d, 'validityDays'),
  },

  // ── Key Handover rules ──────────────────────────────────────────────────

  {
    ruleId: 'KH-001',
    templateKeys: ['key_handover'],
    severity: 'error',
    title: 'Handover Date Required',
    message: 'The key handover date must be recorded.',
    check: (d: any) => isValidDate(d, 'handoverDate'),
  },
  {
    ruleId: 'KH-002',
    templateKeys: ['key_handover'],
    severity: 'warning',
    title: 'DEWA Connection Status Recommended',
    message: 'DEWA connection status and meter reading should be noted at handover.',
    check: (d: any) => hasValue(d, 'dewaStatus') || hasValue(d, 'dewaMeterNumber'),
  },

  // ── Invoice rules ───────────────────────────────────────────────────────

  {
    ruleId: 'INV-001',
    templateKeys: ['invoice'],
    severity: 'error',
    title: 'Invoice Amount Required',
    message: 'Invoice must include the net amount.',
    check: (d: any) => isPositiveNumber(d, 'amount') || isPositiveNumber(d, 'netAmount'),
  },
  {
    ruleId: 'INV-002',
    templateKeys: ['invoice'],
    severity: 'error',
    title: 'VAT/TRN Compliance (5% on Commercial / Commission)',
    message: 'Commissions and commercial transactions are subject to 5% UAE VAT. TRN must be displayed on the invoice.',
    uaeLawReference: 'UAE VAT Law (Federal Decree 8/2017)',
    check: (d: any) => hasValue(d, 'trnNumber') || d['vatApplicable'] === false || d['vatApplicable'] === 'false',
  },
];
