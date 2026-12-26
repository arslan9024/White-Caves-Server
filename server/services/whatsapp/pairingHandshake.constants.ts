// server/services/whatsapp/pairingHandshake.constants.ts (< 350 lines | AEG-042 & AEG-046)

export const PAIRING_HANDSHAKE_TIMEOUT_MS = 90_000;
export const PAIRING_BROWSER_LAUNCH_TIMEOUT_MS = 15_000;
export const PAIRING_WA_WEB_LOAD_TIMEOUT_MS = 120_000;
export const PAIRING_PROTOCOL_TIMEOUT_MS = 90_000;
export const PAIRING_CODE_GEN_TIMEOUT_MS = 60_000;
export const PAIRING_STAGE_HISTORY_LIMIT = 10;
export const PAIRING_CODE_TTL_MS = 60_000;
export const PAIRING_AUTH_TIMEOUT_MS = 120_000;
export const PAIRING_PUPPETEER_TIMEOUT_MS = 60_000;
export const PAIRING_HYDRATION_DELAY_MS = 2_000;
export const PAIRING_CODE_RETRY_DELAY_MS = 2_000;
export const PAIRING_CODE_MAX_ATTEMPTS = 2;
export const PAIRING_CONNECT_ACCOUNT_TIMEOUT_MS = 30_000;
export const PAIRING_AUTH_FALLBACK_DELAY_MS = 15_000;

export const PAIRING_PUPPETEER_ARGS: readonly string[] = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-features=Translate,BackForwardCache',
];

export const WA_WEB_MOUNT_SELECTORS: readonly string[] = [
  '#pane-side',
  'canvas[aria-label*="Scan"]',
  '[data-testid="qrcode"]',
  '[data-testid="link-device-phone-number-entry"]',
  'div[role="textbox"]',
];
