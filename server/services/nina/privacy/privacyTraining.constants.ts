/**
 * privacyTraining.constants.ts
 * White Caves Real Estate LLC — AI Nina Privacy-Safe Training Constants (AEG-057)
 */

export const PII_PATTERNS = {
  EMIRATES_ID: /\b784[-\s]?\d{4}[-\s]?\d{7}[-\s]?\d\b/g,
  UAE_PHONE: /(?:\+971|00971|0)?5[024568]\s?\d{3}\s?\d{4}\b/g,
  EMAIL: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  UNIT_OR_PLOT: /\b(?:unit|villa|apt|apartment|door|plot)\s*(?:no\.?|#|:)?\s*[A-Z0-9-]{2,10}\b/gi,
} as const;

export type SyntheticPersonaId =
  | 'AGGRESSIVE_LOWBALLER'
  | 'COMPLEX_MORTGAGE_BUYER'
  | 'HESITANT_FOUR_CHEQUE_TENANT'
  | 'SILENT_GHOSTER';

export interface SyntheticPersona {
  id: SyntheticPersonaId;
  archetype: string;
  objectionPrompt: string;
  failureTrigger: RegExp;
}

export const SYNTHETIC_PERSONAS: readonly SyntheticPersona[] = [
  {
    id: 'AGGRESSIVE_LOWBALLER',
    archetype: 'CASH_INVESTOR',
    objectionPrompt: 'I will only pay 20% below asking, take it or leave it.',
    failureTrigger: /\b(impossible|no\s+way|ridiculous)\b/i,
  },
  {
    id: 'COMPLEX_MORTGAGE_BUYER',
    archetype: 'MORTGAGE_BUYER',
    objectionPrompt: 'My bank valuation is delayed and I need 60 days for NOC + transfer.',
    failureTrigger: /\b(cash\s+only|48\s+hours)\b/i,
  },
  {
    id: 'HESITANT_FOUR_CHEQUE_TENANT',
    archetype: 'FOUR_CHEQUE_TENANT',
    objectionPrompt: 'Can we split into 4 or 6 PDCs and include chiller?',
    failureTrigger: /\b(1\s+cheque\s+only|non[\s-]*negotiable)\b/i,
  },
  {
    id: 'SILENT_GHOSTER',
    archetype: 'END_USER_LANDLORD',
    objectionPrompt: 'Not sure yet, maybe next quarter.',
    failureTrigger: /\b(urgent|last\s+chance|act\s+now)\b/i,
  },
] as const;
