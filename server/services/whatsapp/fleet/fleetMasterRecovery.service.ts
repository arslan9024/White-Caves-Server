/**
 * fleetMasterRecovery.service.ts — Master-First Recovery Pipeline.
 * Runs scoped Chromium cleanup -> snapshot restore -> boot with 120s authTimeoutMs
 * -> fallback to FleetSessionQuarantineService (`needsPairing`) if permanently unlinked.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { resolveFleetSessionId } from '../../../routes/whatsappFleetControl.fp.js';
import {
  cleanSessionLockFiles,
  cleanupSimChromiumHygiene,
  resolveSimSessionDir,
} from './fleetChromiumHygiene.service.js';
import { FleetSessionQuarantineService } from './fleetSessionQuarantine.service.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

export interface MasterRecoveryDeps {
  masterSimId?: string;
  authRoot?: string;
  restoreLatestSnapshot: (simId: string) => Promise<boolean>;
  bootSim: (simId: string, opts: { authTimeoutMs: number }) => Promise<'READY' | 'NEEDS_PAIRING' | 'FAILED'>;
  quarantineService?: FleetSessionQuarantineService;
}

export interface MasterRecoveryOutcome {
  simId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  restoredFromSnapshot: boolean;
  quarantined: boolean;
  lastErrorDetail?: string;
}

const MASTER_AUTH_TIMEOUT_MS = 120_000;

export class FleetMasterRecoveryService {
  private readonly masterSimId: string;
  private readonly quarantineService: FleetSessionQuarantineService;

  constructor(private readonly deps: MasterRecoveryDeps) {
    this.masterSimId = resolveFleetSessionId(deps.masterSimId ?? FLEET_MASTER_SESSION_ID);
    this.quarantineService =
      deps.quarantineService ?? new FleetSessionQuarantineService(deps.authRoot);
  }

  async recoverMaster(): Promise<MasterRecoveryOutcome> {
    const authRoot = this.deps.authRoot ?? LINDA_SESSIONS_PATH;
    await cleanupSimChromiumHygiene(this.masterSimId, authRoot);
    const restoredFromSnapshot = await this.deps.restoreLatestSnapshot(this.masterSimId);
    if (restoredFromSnapshot) {
      await cleanSessionLockFiles(resolveSimSessionDir(authRoot, this.masterSimId));
    }

    let bootStatus: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
    let lastErrorDetail: string | undefined;
    try {
      bootStatus = await this.deps.bootSim(this.masterSimId, {
        authTimeoutMs: MASTER_AUTH_TIMEOUT_MS,
      });
    } catch (err: unknown) {
      bootStatus = 'FAILED';
      lastErrorDetail = err instanceof Error ? err.message.slice(0, 200) : String(err ?? 'Unknown error');
    }

    if (bootStatus === 'NEEDS_PAIRING' || bootStatus === 'FAILED') {
      const q = await this.quarantineService.quarantineExpiredSession(
        this.masterSimId,
        `master_recovery_${bootStatus.toLowerCase()}`,
      );
      return {
        simId: this.masterSimId,
        status: 'NEEDS_PAIRING',
        restoredFromSnapshot,
        quarantined: q.quarantined,
        ...(lastErrorDetail ? { lastErrorDetail } : {}),
      };
    }

    return {
      simId: this.masterSimId,
      status: 'READY',
      restoredFromSnapshot,
      quarantined: false,
    };
  }
}
