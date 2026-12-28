// server/services/whatsapp/pairingReadyHandoff.service.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import type { SessionTeardownService, ActiveClientHandle } from './sessionTeardown.service.js';
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { cleanScopedSessionLocks } from './chromiumLockHygiene.service.js';
import { persistCanonicalReadySnapshot } from './engine/pairingReadyBackup.js';
import { PAIRING_CONNECT_ACCOUNT_TIMEOUT_MS } from './pairingHandshake.constants.js';
import {
  buildFleetLifecycleEvent,
  mapPairingStageToFleetState,
  type BuildPairingStageOptions,
  type FleetLifecycleEvent,
  type PairingSessionStage,
} from './pairingHandshakeCodec.fp.js';
import { writeAtomicDeviceStatus } from './deviceStatusSync.service.js';
import { normalizeSessionId } from './sessionIdCodec.fp.js';
import type { PairingMethod } from './pairingPayload.fp.js';
import type { PairingHandshakeResult } from './pairingHandshake.types.js';

export interface ReadyHandoffContext {
  readonly canonicalSimId: string;
  readonly simId: string;
  readonly simIndex: number;
  readonly digits: string;
  readonly method: PairingMethod;
  readonly client: ActiveClientHandle;
  readonly authBaseDir: string;
  readonly backupsBaseDir: string;
  readonly teardownService: SessionTeardownService;
  readonly activeClients: Map<string, ActiveClientHandle>;
  readonly cachedResults: Map<string, PairingHandshakeResult>;
  readonly setMachineStageIdle: (simId: string) => void;
  readonly emitStage: (
    simId: string,
    stage: PairingSessionStage,
    digits?: string,
    emitSocket?: (event: string, payload: unknown) => void,
    opts?: BuildPairingStageOptions,
  ) => void;
  readonly emitSocket?: (event: string, payload: unknown) => void;
  readonly onFleetStateEvent?: (event: FleetLifecycleEvent) => void;
  readonly onPairedReady?: (simId: string) => Promise<void> | void;
}

export async function executeReadyHandoff(ctx: ReadyHandoffContext): Promise<void> {
  const {
    canonicalSimId,
    simId,
    simIndex,
    digits,
    method,
    client,
    authBaseDir,
    backupsBaseDir,
    teardownService,
    activeClients,
    cachedResults,
    setMachineStageIdle,
    emitStage,
    emitSocket,
    onFleetStateEvent,
    onPairedReady,
  } = ctx;

  // Step 1: Release temporary Chromium LocalAuth lock and confirm lock files are cleared
  await teardownService.teardown(canonicalSimId, client, false).catch(() => undefined);
  await cleanScopedSessionLocks(authBaseDir, canonicalSimId).catch(() => undefined);
  if (activeClients.get(canonicalSimId) === client) {
    activeClients.delete(canonicalSimId);
  }

  // Step 2: Persist device status, role policy, and canonical ready snapshot
  if (digits) {
    try {
      writeAtomicDeviceStatus(
        digits,
        normalizeSessionId(canonicalSimId),
        undefined,
        new Date().toISOString(),
        `${process.pid}.${Date.now()}`,
      );
    } catch {
      // Non-fatal if device-status dir is read-only in tests
    }
  }
  await fleetRolePolicyService.registerPairedSim({ simIndex, rawPhone: digits }).catch(() => undefined);
  await Promise.resolve(persistCanonicalReadySnapshot(canonicalSimId, authBaseDir, backupsBaseDir));

  // Step 3: Connect pool account bounded by fail-fast timeout; roll back on failure
  try {
    await Promise.race([
      lindaMultiSimPool.connectAccount(digits || canonicalSimId),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`connectAccount timed out after ${PAIRING_CONNECT_ACCOUNT_TIMEOUT_MS}ms`)),
          PAIRING_CONNECT_ACCOUNT_TIMEOUT_MS,
        ),
      ),
    ]);
  } catch (connectErr) {
    const masked = maskMsisdnAeg043p(digits || canonicalSimId);
    const rawMsg = connectErr instanceof Error ? connectErr.message : String(connectErr);
    if (/timed out/i.test(rawMsg)) {
      console.warn(`[pairingReadyHandoff] ${masked} connectAccount timed out; keeping registered for background auto-heal`);
      setMachineStageIdle(canonicalSimId);
      cachedResults.set(canonicalSimId, { simId: canonicalSimId, status: 'READY', method, code: null, qr: null, expiresAt: null });
      return;
    }
    const safeErr = `Pool connect failed for ${masked}: ${rawMsg}`;
    setMachineStageIdle(canonicalSimId);
    const rollbackPayload: PairingHandshakeResult = {
      simId: canonicalSimId,
      status: 'ERROR',
      method,
      code: null,
      qr: null,
      expiresAt: null,
      error: safeErr,
    };
    cachedResults.set(canonicalSimId, rollbackPayload);
    cachedResults.set(simId, rollbackPayload);
    emitStage(canonicalSimId, 'ERROR', digits, emitSocket, {
      error: safeErr,
      errorCode: 'POOL_CONNECT_ROLLBACK',
      message: safeErr,
    });
    const rollbackEvent = buildFleetLifecycleEvent(canonicalSimId, 'RECOVERING', 'ERROR', digits, safeErr);
    emitSocket?.('whatsapp:fleet:update', rollbackEvent);
    onFleetStateEvent?.(rollbackEvent);
    return;
  }

  // Step 4: Broadcast updated fleet state over Socket.IO
  emitStage(canonicalSimId, 'CONNECTED', digits, emitSocket);
  const readyPayload: PairingHandshakeResult = {
    simId: canonicalSimId,
    status: 'READY',
    method,
    code: null,
    qr: null,
    expiresAt: null,
  };
  cachedResults.set(canonicalSimId, readyPayload);
  cachedResults.set(simId, readyPayload);
  emitSocket?.('whatsapp:fleet:pairing', readyPayload);
  const readyEvent = buildFleetLifecycleEvent(canonicalSimId, mapPairingStageToFleetState('READY'), 'READY', digits);
  emitSocket?.('whatsapp:fleet:update', readyEvent);
  onFleetStateEvent?.(readyEvent);
  if (onPairedReady) {
    await Promise.resolve(onPairedReady(canonicalSimId)).catch(() => undefined);
  }
}
