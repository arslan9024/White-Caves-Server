import { sanitizePhoneNumber } from './whatsAppMessageHelpers.js';
import { maskSessionIdForLog } from '../sessionIdCodec.fp.js';
import { isIsolatedWorkerMode, callWorkerRpc } from '../worker/lindaWorkerBridge.js';
import { PAIRING_CORE_POLL_DELAY_MS } from './whatsAppPairingCore.constants.js';

export async function requestPairingCodeCore(engine: any, phoneNumber: string): Promise<string> {
  if (engine.sessionActive && engine.clientAuthenticated) {
    throw new Error(`WhatsApp account ${engine.config.clientId} is already connected — no pairing needed.`);
  }
  if (isIsolatedWorkerMode()) {
    return await callWorkerRpc<string>(
      'requestPairingCode',
      engine.config.clientId,
      { config: engine.config, phoneNumber },
      45_000
    );
  }
  if (!engine.client && !engine.initPromise) {
    void engine.initialize().catch(() => {});
  }
  for (let i = 0; i < 50 && (!engine.client?.pupPage || (!engine.qrCode && !engine.clientAuthenticated)); i++) {
    await new Promise((resolve: any) => setTimeout(resolve, PAIRING_CORE_POLL_DELAY_MS));
  }
  if (engine.sessionActive && engine.clientAuthenticated) {
    throw new Error(`WhatsApp account ${engine.config.clientId} connected while waiting — no pairing needed.`);
  }
  const sanitizedNumber = sanitizePhoneNumber(phoneNumber);
  if (typeof engine.client?.requestPairingCode !== 'function') {
    throw new Error(
      `WhatsApp client for ${engine.config.clientId} is still initializing. Please retry in 3-5 seconds.`
    );
  }
  let code: string;
  try {
    code = await engine.client.requestPairingCode(sanitizedNumber, true);
  } catch (pairErr: any) {
    const errMsg = pairErr instanceof Error ? pairErr.message : String(pairErr);
    if (errMsg.includes('window.require is not a function')) {
      throw new Error(
        `Pairing code is unavailable on this WhatsApp Web build (window.require is not a function). Please scan the Live QR code instead.`
      );
    }
    if (engine.client?.pupPage) {
      try {
        const pageRateLimited = await engine.client.pupPage.evaluate(() => {
          const text = document.body ? document.body.innerText : '';
          return text.includes('Too many attempts') || text.includes('try again later');
        });
        if (pageRateLimited) {
          throw new Error(
            `WhatsApp rate-limited pairing codes for +${sanitizedNumber} ("Too many attempts"). Scan the Live QR code instead or wait 15-30 minutes.`
          );
        }
      } catch (evalErr: any) {
        if (evalErr instanceof Error && evalErr.message.includes('Too many attempts')) throw evalErr;
      }
    }
    throw new Error(`WhatsApp pairing code request failed: ${errMsg}`);
  }
  if (!code || typeof code !== 'string') {
    throw new Error(`WhatsApp did not return a valid pairing code for +${sanitizedNumber}`);
  }
  console.log(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] PAIRING CODE (${maskSessionIdForLog(sanitizedNumber)}): ${code}`);
  return code;
}
