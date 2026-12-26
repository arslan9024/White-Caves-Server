import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';
  maskSessionIdForTelemetry,
  resolveCanonicalSessionDir,
  resolveCanonicalSessionId,
} from './resolveCanonicalSessionId.fp.js';

describe('resolveCanonicalSessionId.fp', () => {
  it('resolves all master aliases to session-971505760056', () => {
    expect(resolveCanonicalSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveCanonicalSessionId('master')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveCanonicalSessionId('***0056')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveCanonicalSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveCanonicalSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });

  it('resolves canonical session directory inside .linda-sessions', () => {
    const dir = resolveCanonicalSessionDir('/app/.linda-sessions', '***0056');
    expect(dir).toBe(path.join('/app/.linda-sessions', FLEET_MASTER_DISK_SESSION_ID));
  });

  it('masks session IDs for telemetry', () => {
    expect(maskSessionIdForTelemetry(FLEET_MASTER_DISK_SESSION_ID)).toBe('***0056');
    expect(maskSessionIdForTelemetry(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_SESSION_ID);
  });
});
