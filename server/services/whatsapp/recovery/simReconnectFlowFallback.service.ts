import { db as prisma } from '../../../db.js';
import { emitFleetSocketEvent } from '../fleet/fleetTelemetryBroadcaster.service.js';
import { maskPhoneNumber } from '../sessionRecovery.service.js';

export function normalizeDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function maskLast4(phone: string): string {
  const d = normalizeDigits(phone);
  return d.length >= 4 ? `***${d.slice(-4)}` : '***0000';
}

export interface FallbackPairingParams {
  digits: string;
  maskedPhone: string;
  resolvedPhone: string | null;
  canonicalAuthSessionId: string;
  reasonCode: 'CONNECT_ERROR' | 'RECONNECT_TIMEOUT';
  failMsg: string;
  locksCleaned: number;
  emitStage: (stage: string, message: string, progress: number) => void;
}

export async function emitFallbackPairingOutcome(params: FallbackPairingParams) {
  const {
    digits,
    maskedPhone,
    resolvedPhone,
    canonicalAuthSessionId,
    reasonCode,
    failMsg,
    locksCleaned,
    emitStage,
  } = params;

  try {
    await prisma.whatsAppFleetSim.updateMany({
      where: { phoneDigits: digits },
      data: { status: 'NEEDS_PAIRING' },
    });
  } catch {
    // Best-effort Prisma atomic update
  }

  emitStage('FALLBACK_PAIRING', failMsg, 100);
  emitFleetSocketEvent('whatsapp:fleet:fallback-pairing', {
    phoneDigits: digits,
    maskedNumber: maskPhoneNumber(resolvedPhone ?? digits),
    autoOpenDrawer: true,
  });
  emitFleetSocketEvent('whatsapp:fleet:update', {
    phoneDigits: digits,
    maskedPhone,
    sessionId: canonicalAuthSessionId,
    status: 'NEEDS_PAIRING',
    deviceLinked: false,
    reasonCode,
    updatedAt: new Date().toISOString(),
  });

  return {
    phoneDigits: digits,
    maskedPhone,
    mode: 'NEEDS_PAIRING' as const,
    status: 'NEEDS_PAIRING' as const,
    locksCleaned,
    restoredFromVault: false,
    reasonCode,
  };
}
