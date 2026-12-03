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
 * 1. Official DAMAC System Inquiries & Akoya PMS Cluster Codes
 * Sourced STRICTLY from Akoya-Oxygen-2023-Arslan-only spreadsheet, tab 'ProjectsInD2'
 * as the single source of truth (Column A: Project, Column C: Abbreviate).
 */
export const OFFICIAL_DAMAC_PMS_CODES: Record<string, string> = {
  VRD: 'VARDON',
  SAN: 'SANCTNARY',
  AMZ: 'AMAZONIA',
  PCF: 'PACIFICA',
  ACN: 'ACUNA',
  CNT: 'CENTAURY',
  JNU: 'JANUSIA',
  SYM: 'SYCAMORE',
  AVN: 'AVENCIA',
  AQA: 'AQUILEGIA',
  ZIN: 'ZINNIA',
  CLR: 'CLARET',
  JNP: 'JUNIPER',
  ODR: 'ODORA',
  PMR: 'PRIMROSE',
  MULB: 'MULBERRY',
  ATR: 'ASTER',
  CRT: 'COURSETIA',
  MIM: 'MIMOSA',
  VCT: 'VICTORIA',
  BSW: 'BASSWOOD',
  CAM: 'CAMELIA',
  AV2: 'AVENCIA-2',
  ABZ: 'ALBIZIA',
  VER: 'VERONA',
  AMG: 'AMARGO',
  VIR: 'VIRIDIS',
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
  ALB: 'ALBIZIA',
  ALBZ: 'ALBIZIA',
  ALBI: 'ALBIZIA',
  ALBZA: 'ALBIZIA',
  ALBIZA: 'ALBIZIA',
  ALBIZZIA: 'ALBIZIA',

  // Pacifica variations
  PAC: 'PACIFICA',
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
  JAN: 'JANUSIA',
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
  PRI: 'PRIMROSE',
  PRM: 'PRIMROSE',
  PRIM: 'PRIMROSE',
  PRIMROZ: 'PRIMROSE',
  PRIMERSE: 'PRIMROSE',

  // Sanctuary variations
  SNC: 'SANCTNARY',
  SNCT: 'SANCTNARY',
  SANCT: 'SANCTNARY',
  SANCTUARY: 'SANCTNARY',
  SANCTUERY: 'SANCTNARY',

  // Basswood variations
  BAS: 'BASSWOOD',
  BSWD: 'BASSWOOD',
  BASW: 'BASSWOOD',
  BASEWOOD: 'BASSWOOD',

  // Aquilegia variations
  AQU: 'AQUILEGIA',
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
  SYC: 'SYCAMORE',
  SYCM: 'SYCAMORE',
  SYCA: 'SYCAMORE',
  SYCME: 'SYCAMORE',
  SICAMORE: 'SYCAMORE',

  // Juniper & Mimosa
  JUN: 'JUNIPER',
  JNPR: 'JUNIPER',
  JUNP: 'JUNIPER',
  MIMS: 'MIMOSA',
  MIMO: 'MIMOSA',

  // Aster & Acuna & Centaury
  AST: 'ASTER',
  ACU: 'ACUNA',
  CEN: 'CENTAURY',
  CENT: 'CENTAURY',
  CENTURY: 'CENTAURY',

  // Mulberry
  MLBR: 'MULBERRY',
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
      ([, name]: any) => name === canonicalName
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
