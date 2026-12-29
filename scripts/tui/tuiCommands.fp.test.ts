import { describe, expect, it } from 'vitest';
import {
  TUI_COMMANDS,
  formatApiResponse,
  formatTuiBanner,
  maskSensitiveTelemetry,
  normalizeCustomPath,
} from './tuiCommands.fp.js';

describe('tuiCommands.fp', () => {
  it('exposes core TUI commands 1, 2, 3, 4, 8, 9', () => {
    expect(TUI_COMMANDS.map((c) => c.key)).toEqual(['1', '2', '3', '4', '8', '9']);
    expect(TUI_COMMANDS[0].path).toBe('/api/whatsapp/fleet/health');
    expect(TUI_COMMANDS[1].path).toBe('/api/campaigns');
    expect(TUI_COMMANDS[2].path).toBe('/api/health');
  });

  it('masks sensitive AEG-043-P fields recursively', () => {
    const masked = maskSensitiveTelemetry({
      phoneDigits: '971505760056',
      doorNumber: '1204',
      plotNumber: 'PLT-99',
      nested: {
        dewaPremiseNo: '998877',
        safeField: 'ok',
      },
    }) as Record<string, unknown>;

    expect(masked.phoneDigits).toBe('971505760056');
    expect(masked.doorNumber).toBe('***MASKED***');
    expect(masked.plotNumber).toBe('***MASKED***');
    expect((masked.nested as Record<string, unknown>).dewaPremiseNo).toBe('***MASKED***');
    expect((masked.nested as Record<string, unknown>).safeField).toBe('ok');
  });

  it('formats offline and online banners cleanly', () => {
    expect(formatTuiBanner(5000, false, false)).toContain('Server :5000 Offline');
    expect(formatTuiBanner(5000, true, true)).toContain('ONLINE (:5000) | Tail: ON');
  });

  it('normalizes custom API paths and formats responses', () => {
    expect(normalizeCustomPath('api/test')).toBe('/api/test');
    expect(normalizeCustomPath('')).toBe('/api/aegis/health');
    const out = formatApiResponse('Health', 200, { status: 'ok', doorNumber: '101' });
    expect(out).toContain('Health (HTTP 200)');
    expect(out).toContain('***MASKED***');
  });
});
