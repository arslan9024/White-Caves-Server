/**
 * fleetMasterRecovery.service.ts — Master-First Recovery Pipeline.
 * Runs scoped Chromium cleanup -> snapshot restore -> boot with 120s authTimeoutMs
 * -> fallback to FleetSessionQuarantineService (`needsPairing`) if permanently unlinked.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import { cleanupSimChromiumHygiene } from './fleetChromiumHygiene.fp.js';
import { FleetSessionQuarantineService } from './fleetSessionQuarantine.service.js';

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
}

const MASTER_AUTH_TIMEOUT_MS = 120_000;

export class FleetMasterRecoveryService {
  private readonly masterSimId: string;
  private readonly quarantineService: FleetSessionQuarantineService;

  constructor(private readonly deps: MasterRecoveryDeps) {
    this.masterSimId = deps.masterSimId ?? 'session-master';
    this.quarantineService =
      deps.quarantineService ?? new FleetSessionQuarantineService(deps.authRoot);
  }

  async recoverMaster(): Promise<MasterRecoveryOutcome> {
    await cleanupSimChromiumHygiene(this.masterSimId, this.deps.authRoot);
    const restoredFromSnapshot = await this.deps.restoreLatestSnapshot(this.masterSimId);

    const bootStatus = await this.deps.bootSim(this.masterSimId, {
      authTimeoutMs: MASTER_AUTH_TIMEOUT_MS,
    });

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
