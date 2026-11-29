export type DealType = 'LEASING' | 'SALE';
export type Direction = 'ASKING' | 'PROVIDING';
export type CounterpartyRole = 'TENANT' | 'LANDLORD' | 'BUYER' | 'SELLER';

export type CoBrokeCaseCode =
  | 'CASE_1_LEASING_ASKING_TENANT'
  | 'CASE_2_LEASING_PROVIDING_LANDLORD'
  | 'CASE_3_LEASING_ASKING_LANDLORD'
  | 'CASE_4_LEASING_PROVIDING_TENANT'
  | 'CASE_5_SALE_ASKING_BUYER'
  | 'CASE_6_SALE_PROVIDING_SELLER'
  | 'CASE_7_SALE_ASKING_SELLER'
  | 'CASE_8_SALE_PROVIDING_BUYER';

export interface ClassifiedCoBrokeIntent {
  dealType: DealType;
  direction: Direction;
  counterpartyRole: CounterpartyRole;
  caseCode: CoBrokeCaseCode;
  confidence: number;
  community: string;
  cluster?: string;
  bedrooms?: number;
  budgetOrPriceAed?: number;
  layoutCode?: string;
  chequesCount?: number;
  rawMessage: string;
  extractedKeywords: string[];
}

export interface SanitizedPropertySummary {
  id: string;
  referenceNumber: string;
  title: string;
  community: string;
  subCommunity?: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  priceAed: number;
  chequesCount?: number;
  layoutCode?: string;
  dealType: DealType;
  status: string;
}

export interface SanitizedLeadSummary {
  id: string;
  leadCode?: string;
  clientType: 'TENANT' | 'BUYER';
  preferredCommunity: string;
  bedrooms?: number;
  budgetAed: number;
  status: string;
}

export interface CommissionSplitResult {
  totalCommissionAed: number;
  partnerSplitRatio: number;
  internalSplitRatio: number;
  partnerShareAed: number;
  internalShareAed: number;
  statutoryVatAed: number;
  netCompanyAed: number;
}
