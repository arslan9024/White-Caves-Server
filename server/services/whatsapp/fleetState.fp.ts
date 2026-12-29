export type FleetSimRole = 'MASTER' | 'HUNTER' | 'CLOSER' | 'AGENT';

export type FleetSimStatus =
  | 'READY'
  | 'PAIRING'
  | 'SYNCING'
  | 'NEEDS_PAIRING'
  | 'DISCONNECTED'
  | 'UNDER_REVIEW'
  | 'COOLDOWN';

export interface FleetSimEntity {
  id: string;
  slotIndex: number;
  label: string;
  role: FleetSimRole;
  phoneMasked: string;
  phoneHash: string;
  status: FleetSimStatus;
  deviceLinked: boolean;
  dailySent: number;
  dailyCap: number;
  vaultShards: string;
  connectedAt: number | null;
  lastHeartbeatAt: number;
}

export interface LiveSessionInput {
  sessionId: string;
  phoneDigits?: string;
  phoneE164?: string;
  phoneMasked?: string;
  phoneHash?: string;
  status: FleetSimStatus;
  deviceLinked?: boolean;
  connectedAt?: number | null;
  lastHeartbeatAt?: number;
}

export interface PersistedSimInput {
  id: string;
  slotIndex?: number;
  label?: string;
  role?: FleetSimRole;
  phoneMasked?: string;
  phoneHash?: string;
  status?: FleetSimStatus;
  deviceLinked?: boolean;
  dailySent?: number;
  dailyCap?: number;
  vaultShards?: string;
  connectedAt?: number | null;
  lastHeartbeatAt?: number;
}

export interface FleetTelemetrySummary {
  totalConfigured: number;
  totalConnected: number;
  totalDispatching: number;
  activeCapacityPct: number;
}

export interface ReconcileFleetResult {
  registryMap: Map<string, FleetSimEntity>;
  sims: FleetSimEntity[];
  telemetry: FleetTelemetrySummary;
  purgedGhostIds: string[];
}

const GHOST_SUFFIX_PATTERN = /(?:^|\D)0000$/;

export function isGhostSimEntry(id: string, phoneMasked?: string): boolean {
  const trimmedId = id.trim();
  if (!trimmedId) return true;
  if (GHOST_SUFFIX_PATTERN.test(trimmedId)) return true;
  if (phoneMasked && GHOST_SUFFIX_PATTERN.test(phoneMasked.trim())) return true;
  return false;
}

export function normalizeE164Suffix(phoneOrId: string | undefined): string {
  if (!phoneOrId) return '';
  const digits = phoneOrId.replace(/\D/g, '');
  if (digits.length < 4) return '';
  return digits.slice(-4);
}

export function maskPhoneFromSuffix(suffix: string): string {
  if (!suffix || suffix === '0000') return '';
  return `***${suffix.slice(-4)}`;
}

function findMatchingPhoneKey(
  map: Map<string, FleetSimEntity>,
  session: LiveSessionInput,
): string | null {
  if (session.phoneDigits && map.has(session.phoneDigits)) {
    return session.phoneDigits;
  }
  const suffix =
    normalizeE164Suffix(session.phoneE164) ||
    normalizeE164Suffix(session.phoneMasked) ||
    normalizeE164Suffix(session.phoneDigits);
  if (!suffix || suffix === '0000') return null;

  for (const [id, entity] of map.entries()) {
    const entitySuffix =
      normalizeE164Suffix(entity.phoneMasked) || normalizeE164Suffix(id);
    if (entitySuffix === suffix) {
      return id;
    }
  }
  return null;
}

export function computeFleetTelemetry(
  sims: readonly FleetSimEntity[],
): FleetTelemetrySummary {
  const totalConfigured = sims.length;
  const totalConnected = sims.filter(
    (sim) => sim.status === 'READY' || sim.deviceLinked,
  ).length;
  const totalDispatching = sims.filter((sim) => sim.status === 'READY').length;
  const activeCapacityPct =
    totalConfigured > 0
      ? Math.round((totalConnected / totalConfigured) * 100)
      : 0;

  return {
    totalConfigured,
    totalConnected,
    totalDispatching,
    activeCapacityPct,
  };
}

export function reconcileFleetRegistry(
  registryMap: ReadonlyMap<string, FleetSimEntity>,
  liveSessions: readonly LiveSessionInput[],
  persistedSims: readonly PersistedSimInput[],
  nowMs: number = Date.now(),
): ReconcileFleetResult {
  const nextMap = new Map<string, FleetSimEntity>();
  const purgedGhostIds: string[] = [];

  for (const [id, existing] of registryMap.entries()) {
    if (isGhostSimEntry(id, existing.phoneMasked)) {
      purgedGhostIds.push(id);
      continue;
    }
    nextMap.set(id, { ...existing });
  }

  persistedSims.forEach((persisted, index) => {
    if (isGhostSimEntry(persisted.id, persisted.phoneMasked)) {
      purgedGhostIds.push(persisted.id);
      return;
    }
    const existing = nextMap.get(persisted.id);
    const suffix =
      normalizeE164Suffix(persisted.phoneMasked) ||
      normalizeE164Suffix(persisted.id);
    nextMap.set(persisted.id, {
      id: persisted.id,
      slotIndex: persisted.slotIndex ?? existing?.slotIndex ?? index + 1,
      label: persisted.label ?? existing?.label ?? `SIM ${persisted.id}`,
      role: persisted.role ?? existing?.role ?? 'HUNTER',
      phoneMasked:
        persisted.phoneMasked ?? existing?.phoneMasked ?? maskPhoneFromSuffix(suffix),
      phoneHash: persisted.phoneHash ?? existing?.phoneHash ?? '',
      status: existing?.status ?? persisted.status ?? 'DISCONNECTED',
      deviceLinked: existing?.deviceLinked ?? persisted.deviceLinked ?? false,
      dailySent: persisted.dailySent ?? existing?.dailySent ?? 0,
      dailyCap: persisted.dailyCap ?? existing?.dailyCap ?? 40,
      vaultShards: persisted.vaultShards ?? existing?.vaultShards ?? '0/0',
      connectedAt: existing?.connectedAt ?? persisted.connectedAt ?? null,
      lastHeartbeatAt: existing?.lastHeartbeatAt ?? persisted.lastHeartbeatAt ?? nowMs,
    });
  });

  for (const session of liveSessions) {
    const targetKey = findMatchingPhoneKey(nextMap, session);
    if (!targetKey) {
      // Never emit a synthetic ***0000 or DISCONNECTED orphan row
      continue;
    }
    const current = nextMap.get(targetKey);
    if (!current) continue;

    const suffix =
      normalizeE164Suffix(session.phoneE164) ||
      normalizeE164Suffix(session.phoneMasked) ||
      normalizeE164Suffix(targetKey);
    const nextLinked =
      session.deviceLinked ?? (session.status === 'READY' || current.deviceLinked);

    nextMap.set(targetKey, {
      ...current,
      phoneMasked:
        session.phoneMasked && !isGhostSimEntry(targetKey, session.phoneMasked)
          ? session.phoneMasked
          : current.phoneMasked || maskPhoneFromSuffix(suffix),
      phoneHash: session.phoneHash ?? current.phoneHash,
      status: session.status,
      deviceLinked: nextLinked,
      connectedAt:
        session.status === 'READY'
          ? (session.connectedAt ?? current.connectedAt ?? nowMs)
          : (session.connectedAt ?? current.connectedAt),
      lastHeartbeatAt: session.lastHeartbeatAt ?? nowMs,
    });
  }

  const sims = Array.from(nextMap.values()).sort(
    (a, b) => a.slotIndex - b.slotIndex,
  );
  const telemetry = computeFleetTelemetry(sims);

  return {
    registryMap: nextMap,
    sims,
    telemetry,
    purgedGhostIds,
  };
}
