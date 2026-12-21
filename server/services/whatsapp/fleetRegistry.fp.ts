// ============================================================================
// FILE: server/services/whatsapp/fleetRegistry.fp.ts
// AEGIS V6.0 | Pure FP Dynamic SIM Identity Binding, Ghost Purge & Allocation
// Governance: AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-043-P (Phone masking)
// ============================================================================

export type FleetSimStatus =
  | 'INITIALIZING'
  | 'PAIRING'
  | 'AUTHENTICATED'
  | 'SYNCING'
  | 'READY'
  | 'DISCONNECTED'
  | 'NEEDS_PAIRING'
  | 'UNDER_REVIEW';

export interface FleetRegistryEntry {
  simId: string;
  phone: string;
  msisdn?: string;
  status: FleetSimStatus | string;
  deviceLinked: boolean;
  connectedAt?: string;
  lastEventAt?: number;
  role?: string;
  label?: string;
  [key: string]: unknown;
}

export interface WhatsAppClientInfoLike {
  wid?: { user?: string };
  info?: { wid?: { user?: string } };
  me?: { id?: string };
}

/**
 * Extracts normalized digits-only MSISDN from WhatsApp client info.
 */
export function extractNormalizedMsisdn(whatsappClientInfo?: WhatsAppClientInfoLike | null): string {
  const raw =
    whatsappClientInfo?.info?.wid?.user ??
    whatsappClientInfo?.wid?.user ??
    whatsappClientInfo?.me?.id?.split('@')[0] ??
    '';
  return String(raw).replace(/\D/g, '');
}

/**
 * Formats an MSISDN into AEG-043-P masked display format (e.g., "***3595").
 */
export function formatMaskedPhone(msisdn: string): string {
  const digits = String(msisdn || '').replace(/\D/g, '');
  if (digits.length < 4) return '***0000';
  return `***${digits.slice(-4)}`;
}

/**
 * Atomically binds an authenticated WhatsApp session to a target SIM ID,
 * purging any ***0000 ghost rows or duplicate MSISDN entries under other SIM IDs.
 */
export function bindAuthenticatedSessionToSim<T extends FleetRegistryEntry>(
  fleetMap: ReadonlyMap<string, T>,
  simId: string,
  whatsappClientInfo?: WhatsAppClientInfoLike | null,
): Map<string, T> {
  const msisdn = extractNormalizedMsisdn(whatsappClientInfo);
  const maskedPhone = formatMaskedPhone(msisdn);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  const nextMap = new Map<string, T>();

  for (const [key, entry] of fleetMap.entries()) {
    if (key === simId || entry.simId === simId) {
      continue;
    }

    const entryMsisdn = String(entry.msisdn ?? '').replace(/\D/g, '');
    const isGhost =
      entry.phone === '***0000' ||
      entryMsisdn === '0000' ||
      entry.phone.endsWith('0000');

    const isDuplicateMsisdn = Boolean(msisdn && entryMsisdn && entryMsisdn === msisdn);

    if (isGhost || isDuplicateMsisdn) {
      continue;
    }

    nextMap.set(key, entry);
  }

  const existingTarget = fleetMap.get(simId);
  const updatedTarget: T = {
    ...(existingTarget ?? ({ simId } as T)),
    simId,
    status: 'READY',
    deviceLinked: true,
    phone: maskedPhone,
    ...(msisdn ? { msisdn } : {}),
    connectedAt: nowIso,
    lastEventAt: nowMs,
  };

  nextMap.set(simId, updatedTarget);
  return nextMap;
}

/**
 * Dynamically allocates the next non-colliding `sim-<N>` ID from the live fleet map
 * and optional active `.wwebjs_auth` folder names.
 */
export function allocateNextDynamicSimId<T extends FleetRegistryEntry>(
  fleetMap: ReadonlyMap<string, T>,
  activeAuthFolders: readonly string[] = [],
): string {
  let maxIndex = 0;
  const usedIds = new Set<string>();

  const inspectId = (rawId: string) => {
    const trimmed = String(rawId || '').trim();
    if (!trimmed) return;
    usedIds.add(trimmed);
    const match = /^sim-(\d+)$/i.exec(trimmed);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxIndex) {
        maxIndex = parsed;
      }
    }
  };

  for (const [key, entry] of fleetMap.entries()) {
    inspectId(key);
    inspectId(entry.simId);
  }

  for (const folder of activeAuthFolders) {
    inspectId(folder);
  }

  let candidateIndex = Math.max(maxIndex + 1, fleetMap.size);
  let candidateId = `sim-${candidateIndex}`;
  while (usedIds.has(candidateId)) {
    candidateIndex += 1;
    candidateId = `sim-${candidateIndex}`;
  }

  return candidateId;
}
