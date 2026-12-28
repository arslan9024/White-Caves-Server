import type { WhatsAppEngine } from './whatsAppEngineCore.js';
import type { WhatsAppEngineConfig } from './whatsAppEngineTypes.js';

const engines = new Map<string, WhatsAppEngine>();

/**
 * Return the process-wide WhatsAppEngine singleton for a specific clientId,
 * optionally applying config on first call.
 */
export function getWhatsAppEngine(
  clientId: string,
  config?: Omit<WhatsAppEngineConfig, 'clientId'>,
  factory?: (cfg: WhatsAppEngineConfig) => WhatsAppEngine
): WhatsAppEngine {
  if (!engines.has(clientId)) {
    if (!factory) {
      throw new Error(
        `WhatsAppEngine factory not initialized for ${clientId}. Call registerWhatsAppEngineFactory or use WhatsAppEngine entry point.`
      );
    }
    engines.set(clientId, factory({ clientId, ...config }));
  }
  return engines.get(clientId)!;
}

/**
 * Reset the singleton (primarily for tests).
 */
export function resetWhatsAppEngine(clientId?: string): void {
  if (clientId) {
    engines.delete(clientId);
  } else {
    engines.clear();
  }
}

/**
 * Register an active engine instance directly in the registry.
 */
export function setWhatsAppEngine(clientId: string, engine: WhatsAppEngine): void {
  engines.set(clientId, engine);
}

/**
 * Return all registered WhatsAppEngine instances.
 */
export function getAllWhatsAppEngines(): WhatsAppEngine[] {
  return Array.from(engines.values());
}

/**
 * Return the ordered in-memory ring of registered clientIds (e.g. E.164 phone digits).
 */
export function getEngineRingOrder(): string[] {
  return Array.from(engines.keys());
}

/**
 * Return the next clientId in the in-memory ring after `currentClientId` (round-robin).
 */
export function getNextEngineInRing(currentClientId?: string): string | null {
  const ring = getEngineRingOrder();
  if (ring.length === 0) return null;
  if (!currentClientId) return ring[0];
  const idx = ring.indexOf(currentClientId);
  return ring[(idx + 1) % ring.length];
}

/**
 * Gracefully disconnect and flush Chromium LocalAuth state for all engines.
 */
export async function shutdownAllWhatsAppEngines(timeoutMs = 8_000): Promise<void> {
  const list = getAllWhatsAppEngines();
  if (list.length === 0) return;
  await Promise.race([
    Promise.allSettled(list.map((engine: any) => engine.disconnect())),
    new Promise<void>((resolve: any) => setTimeout(resolve, timeoutMs)),
  ]);
}
