import { describe, it, expect } from 'vitest';
import { formatStructuredLog } from './structuredLogger.fp.js';

describe('structuredLogger.fp — Production JSON Logging & Level Filter', () => {
  it('filters logs below minLevel and emits valid JSON', () => {
    expect(formatStructuredLog('debug', 'trace', {}, 'info')).toBeNull();
    const raw = formatStructuredLog('warn', 'High latency', { route: '/api/deals' }, 'info');
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.level).toBe('warn');
    expect(parsed.msg).toBe('High latency');
    expect(parsed.route).toBe('/api/deals');
  });
});
