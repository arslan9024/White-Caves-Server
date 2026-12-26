import { describe, expect, it } from 'vitest';
import {
import { FLEET_MASTER_DISK_SESSION_ID } from './fleet.constants.js';
  assertNotProtectedFleetTarget,
  checkProtectedFleetTarget,
  type ProtectedPolicySnapshot,
} from './sovereignMasterGate.fp.js';

const MASTER_POLICY: ProtectedPolicySnapshot = {
  simId: 'sim-0',
  sessionId: 'session-sim-0',
  maskedMsisdn: '***0056',
  roleTier: 'SOVEREIGN_MASTER',
  isLocked: true,
};

const HUNTER_POLICY: ProtectedPolicySnapshot = {
  simId: 'sim-04-hunter',
  sessionId: 'session-sim-04-hunter',
  maskedMsisdn: '***9999',
  roleTier: 'HUNTER',
  isLocked: false,
};

describe('sovereignMasterGate.fp', () => {
  it('blocks sim-0, session-sim-0, and ***0056 when mapped to SOVEREIGN_MASTER policy', () => {
    expect(checkProtectedFleetTarget('sim-0', [MASTER_POLICY]).protected).toBe(true);
    expect(checkProtectedFleetTarget('session-sim-0', [MASTER_POLICY]).protected).toBe(true);
    expect(checkProtectedFleetTarget('***0056', [MASTER_POLICY]).protected).toBe(true);
    expect(checkProtectedFleetTarget(FLEET_MASTER_DISK_SESSION_ID, [MASTER_POLICY]).protected).toBe(true);
  });

  it('does not block ***6136 by protected suffix when no policy row locks it', () => {
    expect(checkProtectedFleetTarget('***6136', []).protected).toBe(false);
    expect(() => assertNotProtectedFleetTarget('session-sim-0', [MASTER_POLICY], 'quarantine')).toThrow(
      /SOVEREIGN-MASTER-GATE/,
    );
  });

  it('allows non-protected unlocked targets', () => {
    expect(checkProtectedFleetTarget('sim-04-hunter', [MASTER_POLICY, HUNTER_POLICY]).protected).toBe(false);
    expect(checkProtectedFleetTarget('undefined', [MASTER_POLICY]).protected).toBe(false);
    expect(() => assertNotProtectedFleetTarget('undefined', [MASTER_POLICY], 'delete')).not.toThrow();
  });
});
