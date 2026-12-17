import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  maskSessionIdForTelemetry,
  resolveCanonicalSessionDir,
  resolveCanonicalSessionId,
} from './resolveCanonicalSessionId.fp.js';

describe('resolveCanonicalSessionId.fp', () => {
  it('resolves all master aliases to session-971505760056', () => {
    expect(resolveCanonicalSessionId('session-master')).toBe('session-971505760056');
    expect(resolveCanonicalSessionId('master')).toBe('session-971505760056');
    expect(resolveCanonicalSessionId('***0056')).toBe('session-971505760056');
    expect(resolveCanonicalSessionId('971505760056')).toBe('session-971505760056');
    expect(resolveCanonicalSessionId('session-971505760056')).toBe('session-971505760056');
  });

  it('resolves canonical session directory inside .linda-sessions', () => {
    const dir = resolveCanonicalSessionDir('/app/.linda-sessions', '***0056');
    expect(dir).toBe(path.join('/app/.linda-sessions', 'session-971505760056'));
  });

  it('masks session IDs for telemetry', () => {
    expect(maskSessionIdForTelemetry('session-971505760056')).toBe('***0056');
    expect(maskSessionIdForTelemetry('session-master')).toBe('session-master');
  });
});
