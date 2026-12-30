// ============================================================================
// FILE: server/services/whatsapp/lifecycle/puppeteerLaunchConfig.fp.ts
// AEGIS V6.0 | Pure FP Puppeteer Anti-Throttling & Stability Config (AEG-042/046)
// ============================================================================

export interface HardenedPuppeteerInput {
  readonly executablePath?: string;
  readonly userDataDir?: string;
  readonly headless?: boolean;
}

export interface HardenedPuppeteerOptions {
  readonly headless: boolean;
  readonly protocolTimeout: number;
  readonly timeout: number;
  readonly args: readonly string[];
  readonly executablePath?: string;
  readonly userDataDir?: string;
}

export const PUPPETEER_PROTOCOL_TIMEOUT_MS = 120_000;
export const PUPPETEER_LAUNCH_TIMEOUT_MS = 60_000;

export const HARDENED_CHROMIUM_ARGS: readonly string[] = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-features=CalculateNativeWinOcclusion,TranslateUI',
  '--disable-ipc-flooding-protection',
  '--disable-gpu',
  '--disable-software-rasterizer',
  '--renderer-process-limit=1',
  '--blink-settings=imagesEnabled=false',
  '--disable-background-networking',
  '--disable-default-apps',
  '--disable-sync',
  '--metrics-recording-only',
  '--disable-translate',
  '--no-first-run',
  '--no-default-browser-check',
  '--mute-audio',
];

/**
 * Pure FP builder returning deterministic, anti-throttling Puppeteer launch options
 * so WhatsApp Web WebSockets & heartbeats never freeze in headless mode and slow
 * LevelDB/IndexedDB flushes on Windows never abort with ProtocolError timeouts.
 */
export function buildHardenedPuppeteerOptions(
  options: HardenedPuppeteerInput = {},
): HardenedPuppeteerOptions {
  const result: {
    headless: boolean;
    protocolTimeout: number;
    timeout: number;
    args: string[];
    executablePath?: string;
    userDataDir?: string;
  } = {
    headless: options.headless ?? true,
    protocolTimeout: PUPPETEER_PROTOCOL_TIMEOUT_MS,
    timeout: PUPPETEER_LAUNCH_TIMEOUT_MS,
    args: [...HARDENED_CHROMIUM_ARGS],
  };

  if (options.executablePath && options.executablePath.trim().length > 0) {
    result.executablePath = options.executablePath.trim();
  }
  if (options.userDataDir && options.userDataDir.trim().length > 0) {
    result.userDataDir = options.userDataDir.trim();
  }

  return result;
}
