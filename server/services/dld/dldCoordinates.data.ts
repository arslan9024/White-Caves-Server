/**
 * dldCoordinates.data.ts — AEG-042 (< 350 lines), AEG-046 pure data
 *
 * DLD PDF template coordinate maps for text-stamping official forms.
 * NEVER modifies template geometry — coordinates are stamp targets only.
 */

export type PdfCoordinate = {
  x: number;
  y: number;
  size: number;
  page: number;
  maxWidth?: number;
};

export type FormTemplate = {
  templateFileName: string;
  fields: Record<string, PdfCoordinate>;
};

/** RERA Form A — Exclusive Listing Agreement */
export const FORM_A_COORDINATES: FormTemplate = {
  templateFileName: 'rera_form_a.pdf',
  fields: {
    agentName: { x: 72, y: 680, size: 10, page: 1 },
    agentReraNo: { x: 350, y: 680, size: 10, page: 1 },
    brokerage: { x: 72, y: 660, size: 10, page: 1 },
    brokerageOrn: { x: 350, y: 660, size: 10, page: 1 },
    landlordName: { x: 72, y: 630, size: 10, page: 1 },
    landlordEmiratesId: { x: 350, y: 630, size: 10, page: 1 },
    propertyAddress: { x: 72, y: 600, size: 10, page: 1, maxWidth: 400 },
    community: { x: 72, y: 580, size: 10, page: 1 },
    trakheesiPermit: { x: 350, y: 580, size: 10, page: 1 },
    listingPriceAed: { x: 72, y: 560, size: 10, page: 1 },
    commissionPct: { x: 350, y: 560, size: 10, page: 1 },
    exclusivityFrom: { x: 72, y: 530, size: 10, page: 1 },
    exclusivityTo: { x: 350, y: 530, size: 10, page: 1 },
    signatureDate: { x: 72, y: 120, size: 10, page: 2 },
    landlordSignatureBlock: { x: 72, y: 100, size: 9, page: 2 },
    agentSignatureBlock: { x: 350, y: 100, size: 9, page: 2 },
  },
};

/** RERA Form B — Buyer/Tenant Representation */
export const FORM_B_COORDINATES: FormTemplate = {
  templateFileName: 'rera_form_b.pdf',
  fields: {
    agentName: { x: 72, y: 700, size: 10, page: 1 },
    agentReraNo: { x: 350, y: 700, size: 10, page: 1 },
    brokerage: { x: 72, y: 680, size: 10, page: 1 },
    brokerageOrn: { x: 350, y: 680, size: 10, page: 1 },
    clientName: { x: 72, y: 650, size: 10, page: 1 },
    clientEmiratesId: { x: 350, y: 650, size: 10, page: 1 },
    clientPhone: { x: 72, y: 630, size: 10, page: 1 },
    preferredCommunity: { x: 72, y: 610, size: 10, page: 1 },
    budgetAed: { x: 350, y: 610, size: 10, page: 1 },
    representationFrom: { x: 72, y: 580, size: 10, page: 1 },
    representationTo: { x: 350, y: 580, size: 10, page: 1 },
    signatureDate: { x: 72, y: 120, size: 10, page: 2 },
  },
};

/** RERA Form I — Agent-to-Agent Co-Broking */
export const FORM_I_COORDINATES: FormTemplate = {
  templateFileName: 'rera_form_i.pdf',
  fields: {
    listingAgentName: { x: 72, y: 700, size: 10, page: 1 },
    listingAgentReraNo: { x: 350, y: 700, size: 10, page: 1 },
    listingBrokerage: { x: 72, y: 680, size: 10, page: 1 },
    listingOrn: { x: 350, y: 680, size: 10, page: 1 },
    coAgentName: { x: 72, y: 650, size: 10, page: 1 },
    coAgentReraNo: { x: 350, y: 650, size: 10, page: 1 },
    coBrokerage: { x: 72, y: 630, size: 10, page: 1 },
    coOrn: { x: 350, y: 630, size: 10, page: 1 },
    propertyRef: { x: 72, y: 600, size: 10, page: 1, maxWidth: 400 },
    trakheesiPermit: { x: 72, y: 580, size: 10, page: 1 },
    salePrice: { x: 350, y: 580, size: 10, page: 1 },
    commissionSplit: { x: 72, y: 560, size: 10, page: 1 },
    agreementDate: { x: 72, y: 120, size: 10, page: 2 },
  },
};

/** Dubai Unified Tenancy Contract (DLD Form 7) */
export const TENANCY_CONTRACT_COORDINATES: FormTemplate = {
  templateFileName: 'dubai_tenancy_contract.pdf',
  fields: {
    landlordName: { x: 72, y: 700, size: 10, page: 1 },
    landlordEmiratesId: { x: 350, y: 700, size: 10, page: 1 },
    tenantName: { x: 72, y: 670, size: 10, page: 1 },
    tenantEmiratesId: { x: 350, y: 670, size: 10, page: 1 },
    tenantPhone: { x: 72, y: 650, size: 10, page: 1 },
    propertyAddress: { x: 72, y: 620, size: 10, page: 1, maxWidth: 400 },
    community: { x: 72, y: 600, size: 10, page: 1 },
    unitType: { x: 350, y: 600, size: 10, page: 1 },
    annualRentAed: { x: 72, y: 570, size: 10, page: 1 },
    noOfCheques: { x: 350, y: 570, size: 10, page: 1 },
    securityDepositAed: { x: 72, y: 550, size: 10, page: 1 },
    leaseStartDate: { x: 72, y: 520, size: 10, page: 1 },
    leaseEndDate: { x: 350, y: 520, size: 10, page: 1 },
    ejariNumber: { x: 72, y: 490, size: 10, page: 1 },
    trakheesiPermit: { x: 350, y: 490, size: 10, page: 1 },
    agentName: { x: 72, y: 460, size: 10, page: 1 },
    agentReraNo: { x: 350, y: 460, size: 10, page: 1 },
    executionDate: { x: 72, y: 120, size: 10, page: 3 },
    landlordSignatureBlock: { x: 72, y: 100, size: 9, page: 3 },
    tenantSignatureBlock: { x: 350, y: 100, size: 9, page: 3 },
  },
};
