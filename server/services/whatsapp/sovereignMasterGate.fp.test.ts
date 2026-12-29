import { describe, expect, it } from 'vitest';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  assertNotProtectedFleetTarget,
  checkProtectedFleetTarget,
  type ProtectedPolicySnapshot,
} from './sovereignMasterGate.fp.js';

const MASTER_POLICY: ProtectedPolicySnapshot = {
  phoneDigits: FLEET_MASTER_PHONE_DIGITS,
  sessionId: FLEET_MASTER_DISK_SESSION_ID,
  maskedMsisdn: '***0056',
  roleTier: 'SOVEREIGN_MASTER',
  isLocked: true,
};

const HUNTER_POLICY: ProtectedPolicySnapshot = {
  phoneDigits: '971589969886',
  sessionId: 'session-971589969886',
  maskedMsisdn: '***9886',
  roleTier: 'HUNTER',
  isLocked: false,
};

describe('sovereignMasterGate.fp', () => {
  it('blocks master phoneDigits, sessionId, and ***0056 when mapped to SOVEREIGN_MASTER policy', () => {
    expect(checkProtectedFleetTarget(FLEET_MASTER_PHONE_DIGITS, [MASTER_POLICY]).protected).toBe(true);
    expect(checkProtectedFleetTarget(FLEET_MASTER_DISK_SESSION_ID, [MASTER_POLICY]).protected).toBe(true);
    expect(checkProtectedFleetTarget('***0056', [MASTER_POLICY]).protected).toBe(true);
  });

  it('does not block ***6136 by protected suffix when no policy row locks it', () => {
    expect(checkProtectedFleetTarget('***6136', []).protected).toBe(false);
    expect(() => assertNotProtectedFleetTarget(FLEET_MASTER_DISK_SESSION_ID, [MASTER_POLICY], 'quarantine')).toThrow(
      /SOVEREIGN-MASTER-GATE/,
    );
  });

  it('allows non-protected unlocked targets', () => {
    expect(checkProtectedFleetTarget('971589969886', [MASTER_POLICY, HUNTER_POLICY]).protected).toBe(false);
    expect(checkProtectedFleetTarget('undefined', [MASTER_POLICY]).protected).toBe(false);
    expect(() => assertNotProtectedFleetTarget('undefined', [MASTER_POLICY], 'delete')).not.toThrow();
  });
});
