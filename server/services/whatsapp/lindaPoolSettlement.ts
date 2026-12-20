/**
 * lindaPoolSettlement.ts — Single-attempt bounded settlement wait for WhatsAppEngine
 * after initialize() when engine is still AUTHENTICATING (AEG-042, TURING-HARDWARE-FAILFAST-020).
 */

import { WhatsAppEngineStatus, type WhatsAppEngine } from './WhatsAppEngine.js';

export const DEFAULT_SETTLEMENT_TIMEOUT_MS = 20_000;

export async function waitForEngineSettlement(
  engine: WhatsAppEngine,
  timeoutMs = DEFAULT_SETTLEMENT_TIMEOUT_MS,
): Promise<WhatsAppEngineStatus> {
  if (
    engine.isConnected() ||
    Boolean(engine.getQRCode()) ||
    engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING
  ) {
    return engine.getStatus();
  }

  return await new Promise<WhatsAppEngineStatus>((resolve) => {
    let settled = false;

    const detach = (eventName: string, listener: () => void) => {
      const emitter = engine as unknown as {
        off?: (ev: string, fn: () => void) => void;
        removeListener?: (ev: string, fn: () => void) => void;
      };
      if (typeof emitter.off === 'function') {
        emitter.off(eventName, listener);
      } else if (typeof emitter.removeListener === 'function') {
        emitter.removeListener(eventName, listener);
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      detach('ready', finish);
      detach('qr', finish);
      detach('auth_failure', finish);
      detach('disconnected', finish);
      resolve(engine.getStatus());
    };

    const timer = setTimeout(finish, timeoutMs);
    timer.unref?.();

    if (typeof (engine as unknown as { on?: unknown }).on === 'function') {
      engine.on('ready', finish);
      engine.on('qr', finish);
      engine.on('auth_failure', finish);
      engine.on('disconnected', finish);
    }

    if (
      engine.isConnected() ||
      Boolean(engine.getQRCode()) ||
      engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING
    ) {
      finish();
    }
  });
}
