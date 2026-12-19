/**
 * leasingPipeline.constants.ts — AEGIS V6.0 Single Source of Truth Constants
 *
 * Zero hardcoded magic values in leasing pipeline logic.
 */

export const LEASING_SECURITY_DEPOSIT_RATES = {
  UNFURNISHED_PCT: 0.05,
  FURNISHED_PCT: 0.1,
} as const;

export const LEASING_COMMISSION_RULES = {
  STANDARD_PCT: 0.05,
  MINIMUM_COMMISSION_AED: 5000,
  UAE_VAT_PCT: 0.05,
  HUNTER_STATUTORY_XP_REWARD: 500,
} as const;

export const LEASING_MAINTENANCE_THRESHOLDS_AED = {
  STANDARD: 500,
  PREMIUM_VILLA: 1000,
} as const;

export const LEASING_STAGE_NAMES = {
  1: 'Inventory Sourcing & Landlord Onboarding',
  2: 'Listing Creation & Privacy Masking',
  3: 'Portal & Social Media Syndication',
  4: 'Lead Capture & Qualification',
  5: 'Viewing Scheduling & Community Gate Pass',
  6: 'Offer Negotiation & Dual-Party Approval',
  7: 'Tenancy Contract, PDC & Ejari Execution',
  8: 'Commission Invoicing, Receipt & 5% UAE VAT Ledger',
} as const;
