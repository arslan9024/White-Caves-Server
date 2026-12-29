// ============================================================================
// FILE: server/services/whatsapp/fleetRegistry.fp.ts
// AEGIS V6.0 | Pure FP Dynamic phoneDigits Identity Binding, Ghost Purge & Ordering
// Governance: AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-043-P (Phone masking)
// ============================================================================

import { isSovereignMasterPhone } from './fleet/fleetCanonicalIndex.fp.js';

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
  phoneDigits: string;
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
 * Atomically binds an authenticated WhatsApp session to a target `phoneDigits` key,
 * purging any ***0000 ghost rows or duplicate MSISDN entries under other keys.
 */
export function bindAuthenticatedSessionToSim<T extends FleetRegistryEntry>(
  fleetMap: ReadonlyMap<string, T>,
  phoneDigits: string,
  whatsappClientInfo?: WhatsAppClientInfoLike | null,
): Map<string, T> {
  const msisdn = extractNormalizedMsisdn(whatsappClientInfo);
  const maskedPhone = formatMaskedPhone(msisdn || phoneDigits);
  const nowMs = Date.now();
  const nowIso = String(nowMs);

  const nextMap = new Map<string, T>();

  for (const [key, entry] of fleetMap.entries()) {
    if (key === phoneDigits || entry.phoneDigits === phoneDigits) {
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

  const existingTarget = fleetMap.get(phoneDigits);
  const updatedTarget: T = {
    ...(existingTarget ?? ({ phoneDigits } as T)),
    phoneDigits,
    status: 'READY',
    deviceLinked: true,
    phone: maskedPhone,
    ...(msisdn ? { msisdn } : {}),
    connectedAt: nowIso,
    lastEventAt: nowMs,
  };

  nextMap.set(phoneDigits, updatedTarget);
  return nextMap;
}

/**
 * Deterministically orders registry entries (Master first, then ascending `phoneDigits`)
 * and resolves 0-based positional slot index via `findIndex(phoneDigits)`.
 */
export function sortFleetRegistryEntries<T extends FleetRegistryEntry>(
  fleetMap: ReadonlyMap<string, T>,
): T[] {
  return Array.from(fleetMap.values()).sort((a, b) => {
    const aMaster = a.role === 'MASTER' || isSovereignMasterPhone(a.phoneDigits) ? 0 : 1;
    const bMaster = b.role === 'MASTER' || isSovereignMasterPhone(b.phoneDigits) ? 0 : 1;
    if (aMaster !== bMaster) return aMaster - bMaster;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}

export function resolveRegistrySlotIndex<T extends FleetRegistryEntry>(
  fleetMap: ReadonlyMap<string, T>,
  phoneDigits: string,
): number {
  return sortFleetRegistryEntries(fleetMap).findIndex((e) => e.phoneDigits === phoneDigits);
}
