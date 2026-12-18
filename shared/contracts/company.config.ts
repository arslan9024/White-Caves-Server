/**
 * Non-Secret White Caves Company & Compliance Constants (AEG-043-P / AEG-044)
 * Synced across White-Caves-Server, White-Caves-Frontend, and White-Caves-Web.
 */
const readEnvStr = (key: string, fallback: string): string => {
  const val = typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
  return val && val.trim().length > 0 ? val.trim() : fallback;
};

const readEnvNum = (key: string, fallback: number): number => {
  const raw = typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const COMPANY_CONFIG = {
  NAME: 'White Caves Real Estate LLC',
  OFFICE_ADDRESS: readEnvStr(
    'OFFICE_ADDRESS',
    'Office D-72, El Shaye - 4 Building, Deira, Dubai, UAE'
  ),
  RERA_ORN: readEnvStr('RERA_ORN', '44483'),
  DET_LICENSE: readEnvStr('DET_LICENSE', '1388443'),
  FTA_VAT_RATE: readEnvNum('FTA_VAT_RATE', 0.05),
  WHATSAPP_NUMBER: readEnvStr('NEXT_PUBLIC_WHATSAPP_NUMBER', '971505760056'),
  CANONICAL_DOMAINS: {
    WEB: readEnvStr('NEXT_PUBLIC_WEB_URL', 'https://whitecaves.com'),
    CRM: readEnvStr('VITE_CRM_URL', 'https://crm.whitecaves.com'),
    SERVER: readEnvStr('NEXT_PUBLIC_API_URL', 'https://server.whitecaves.com'),
  },
} as const;
