/**
 * fleetMasterRecovery.service.ts — Master-First Recovery Pipeline.
 * Runs scoped Chromium cleanup -> snapshot restore -> boot with 120s authTimeoutMs
 * -> fallback to FleetSessionQuarantineService (`needsPairing`) if permanently unlinked.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { formatPhoneSessionId, normalizePhoneDigits } from './fleetCanonicalIndex.fp.js';
import {
  cleanSessionLockFiles,
  cleanupSimChromiumHygiene,
  resolveSimSessionDir,
} from './fleetChromiumHygiene.service.js';
import { FleetSessionQuarantineService } from './fleetSessionQuarantine.service.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

export interface MasterRecoveryDeps {
  masterPhoneDigits?: string;
  authRoot?: string;
  restoreLatestSnapshot: (sessionIdOrDigits: string) => Promise<boolean>;
  bootSim: (sessionIdOrDigits: string, opts: { authTimeoutMs: number }) => Promise<'READY' | 'NEEDS_PAIRING' | 'FAILED'>;
  quarantineService?: FleetSessionQuarantineService;
}

export interface MasterRecoveryOutcome {
  phoneDigits: string;
  sessionId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  restoredFromSnapshot: boolean;
  quarantined: boolean;
  lastErrorDetail?: string;
}

const MASTER_AUTH_TIMEOUT_MS = 120_000;

export class FleetMasterRecoveryService {
  private readonly masterPhoneDigits: string;
  private readonly masterSessionId: string;
  private readonly quarantineService: FleetSessionQuarantineService;

  constructor(private readonly deps: MasterRecoveryDeps) {
    this.masterPhoneDigits =
      normalizePhoneDigits(deps.masterPhoneDigits ?? FLEET_MASTER_PHONE_DIGITS) ?? FLEET_MASTER_PHONE_DIGITS;
    this.masterSessionId = formatPhoneSessionId(this.masterPhoneDigits);
    this.quarantineService =
      deps.quarantineService ?? new FleetSessionQuarantineService(deps.authRoot);
  }

  async recoverMaster(): Promise<MasterRecoveryOutcome> {
    const authRoot = this.deps.authRoot ?? LINDA_SESSIONS_PATH;
    await cleanupSimChromiumHygiene(this.masterPhoneDigits, authRoot);
    const restoredFromSnapshot = await this.deps.restoreLatestSnapshot(this.masterSessionId);
    if (restoredFromSnapshot) {
      await cleanSessionLockFiles(resolveSimSessionDir(authRoot, this.masterSessionId));
    }

    let bootStatus: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
    let lastErrorDetail: string | undefined;
    try {
      bootStatus = await this.deps.bootSim(this.masterSessionId, {
        authTimeoutMs: MASTER_AUTH_TIMEOUT_MS,
      });
    } catch (err: unknown) {
      bootStatus = 'FAILED';
      lastErrorDetail = err instanceof Error ? err.message.slice(0, 200) : String(err ?? 'Unknown error');
    }

    if (bootStatus === 'NEEDS_PAIRING' || bootStatus === 'FAILED') {
      const q = await this.quarantineService.quarantineExpiredSession(
        this.masterPhoneDigits,
        `master_recovery_${bootStatus.toLowerCase()}`,
      );
      return {
        phoneDigits: this.masterPhoneDigits,
        sessionId: this.masterSessionId,
        status: 'NEEDS_PAIRING',
        restoredFromSnapshot,
        quarantined: q.quarantined,
        ...(lastErrorDetail ? { lastErrorDetail } : {}),
      };
    }

    return {
      phoneDigits: this.masterPhoneDigits,
      sessionId: this.masterSessionId,
      status: 'READY',
      restoredFromSnapshot,
      quarantined: false,
    };
  }
}
