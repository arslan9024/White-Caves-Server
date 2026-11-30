/**
 * dh2ClusterCodeDictionaries.ts — Dual Cluster Knowledge Base for AI Nina
 * Separates Official DAMAC System Inquiries (3-letter PMS codes)
 * from Unofficial Broker WhatsApp Slang & Misspellings.
 * Compliant with AEG-042 (< 350 lines).
 */

export interface ClusterCodeResolution {
  canonicalName: string;
  source: 'OFFICIAL_DAMAC_PMS' | 'BROKER_SLANG_OR_TYPO';
  confidence: number;
  officialCode?: string;
}

/**
 * 1. Official DAMAC System Inquiries & Akoya PMS 3-Letter Cluster Codes
 * Canonical mapping as recognized in DAMAC CRM, contracts, and Akoya PMS sheets.
 */
export const OFFICIAL_DAMAC_PMS_CODES: Record<string, string> = {
  VRD: 'VARDON',
  CAM: 'CAMELIA',
  ALB: 'ALBIZIA',
  PAC: 'PACIFICA',
  AMZ: 'AMAZONIA',
  CLR: 'CLARET',
  CRT: 'COURSETIA',
  JAN: 'JANUSIA',
  ZIN: 'ZINNIA',
  PRI: 'PRIMROSE',
  SNC: 'SANCTNARY',
  AST: 'ASTER',
  AQU: 'AQUILEGIA',
  BAS: 'BASSWOOD',
  AVN: 'AVENCIA',
  SYC: 'SYCAMORE',
  MIM: 'MIMOSA',
  JUN: 'JUNIPER',
  MUL: 'MULBERRY',
  TRX: 'TRIXIS',
  VIC: 'VICTORIA',
  VIR: 'VIRIDIS',
  HAW: 'HAWTHORN',
  CEN: 'CENTAURY',
  ODO: 'ODORA',
  PAL: 'PALOVERDE',
  ACU: 'ACUNA',
  AMG: 'AMARGO',
  AMR: 'AMORA',
  FIO: 'FIORA',
  NAV: 'NAVITAS',
};

/**
 * 2. Unofficial Broker WhatsApp Slang, 4-Letter Abbreviations & Frequent Typos
 * Written by real estate agents in WhatsApp groups, often misspelled or abbreviated.
 */
export const BROKER_WHATSAPP_SLANG_AND_TYPOS: Record<string, string> = {
  // Vardon variations
  VRDN: 'VARDON',
  VARD: 'VARDON',
  VARDEN: 'VARDON',
  VARDIN: 'VARDON',
  VRDO: 'VARDON',

  // Camelia variations
  CML: 'CAMELIA',
  CAML: 'CAMELIA',
  CAMIL: 'CAMELIA',
  CAMILIA: 'CAMELIA',
  CAMELLIA: 'CAMELIA',
  CAMELA: 'CAMELIA',

  // Albizia variations
  ALBZ: 'ALBIZIA',
  ALBI: 'ALBIZIA',
  ALBZA: 'ALBIZIA',
  ALBIZA: 'ALBIZIA',
  ALBIZZIA: 'ALBIZIA',

  // Pacifica variations
  PCFC: 'PACIFICA',
  PACF: 'PACIFICA',
  PACIFC: 'PACIFICA',
  PACIFIK: 'PACIFICA',
  PASIFICA: 'PACIFICA',

  // Amazon / Amazonia variations
  AMZN: 'AMAZONIA',
  AMAZ: 'AMAZONIA',
  AMAZON: 'AMAZONIA',
  AMZON: 'AMAZONIA',

  // Claret variations
  CLRT: 'CLARET',
  CLAR: 'CLARET',
  CLERET: 'CLARET',

  // Coursetia variations
  COUR: 'COURSETIA',
  CRST: 'COURSETIA',
  COURSET: 'COURSETIA',
  CORSETIA: 'COURSETIA',
  COURSTIA: 'COURSETIA',

  // Janusia variations
  JNS: 'JANUSIA',
  JANU: 'JANUSIA',
  JNOSIA: 'JANUSIA',
  JANUSYA: 'JANUSIA',

  // Zinnia variations
  ZNN: 'ZINNIA',
  ZINA: 'ZINNIA',
  ZINIA: 'ZINNIA',
  ZINN: 'ZINNIA',

  // Primrose variations
  PRM: 'PRIMROSE',
  PRIM: 'PRIMROSE',
  PRIMROZ: 'PRIMROSE',
  PRIMERSE: 'PRIMROSE',

  // Sanctuary variations
  SNCT: 'SANCTNARY',
  SANCT: 'SANCTNARY',
  SANCTUARY: 'SANCTNARY',
  SANCTUERY: 'SANCTNARY',

  // Basswood variations
  BSWD: 'BASSWOOD',
  BSW: 'BASSWOOD',
  BASW: 'BASSWOOD',
  BASEWOOD: 'BASSWOOD',

  // Aquilegia variations
  AQL: 'AQUILEGIA',
  AQUIL: 'AQUILEGIA',
  AQUILIGIA: 'AQUILEGIA',
  AQUL: 'AQUILEGIA',

  // Avencia variations
  AVNC: 'AVENCIA',
  AVEN: 'AVENCIA',
  AVENSI: 'AVENCIA',
  AVENCIA2: 'AVENCIA',

  // Sycamore variations
  SYCM: 'SYCAMORE',
  SYCA: 'SYCAMORE',
  SYCME: 'SYCAMORE',
  SICAMORE: 'SYCAMORE',

  // Juniper & Mimosa
  JNPR: 'JUNIPER',
  JUNP: 'JUNIPER',
  MIMS: 'MIMOSA',
  MIMO: 'MIMOSA',

  // Mulberry & Centaury
  MLBR: 'MULBERRY',
  MULB: 'MULBERRY',
  CENT: 'CENTAURY',
  CENTURY: 'CENTAURY',
};

/**
 * Resolves a cluster keyword or abbreviation, distinguishing official DAMAC PMS codes
 * from colloquial WhatsApp agent abbreviations and unintentional typos.
 */
export function resolveDh2ClusterCode(rawInput: string): ClusterCodeResolution | null {
  if (!rawInput) return null;
  const upper = rawInput.trim().toUpperCase();

  // 1. Check Official DAMAC PMS Codes (High confidence 0.99)
  if (OFFICIAL_DAMAC_PMS_CODES[upper]) {
    return {
      canonicalName: OFFICIAL_DAMAC_PMS_CODES[upper],
      source: 'OFFICIAL_DAMAC_PMS',
      confidence: 0.99,
      officialCode: upper,
    };
  }

  // 2. Check Broker WhatsApp Slang & Typos (Confidence 0.92)
  if (BROKER_WHATSAPP_SLANG_AND_TYPOS[upper]) {
    const canonicalName = BROKER_WHATSAPP_SLANG_AND_TYPOS[upper];
    // Find official 3-letter code if exists
    const officialCode = Object.entries(OFFICIAL_DAMAC_PMS_CODES).find(
      ([, name]) => name === canonicalName
    )?.[0];

    return {
      canonicalName,
      source: 'BROKER_SLANG_OR_TYPO',
      confidence: 0.92,
      officialCode,
    };
  }

  return null;
}
