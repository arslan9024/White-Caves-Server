import { describe, expect, it } from 'vitest';
import {
  canCaptureVaultSnapshot,
  evaluateMasterScheduleGst,
} from './masterSchedule.fp.js';

function gstTimeMs(hh: number, mm: number): number {
  return Date.UTC(2026, 11, 17, hh - 4, mm, 0, 0);
}

describe('masterSchedule.fp', () => {
  it('evaluates 07:59 GST as TRANSITION_BUFFER', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(7, 59));
    expect(res.currentWindow).toBe('TRANSITION_BUFFER');
    expect(res.outboundAllowed).toBe(false);
    expect(res.shouldQueueInbound).toBe(true);
  });

  it('evaluates 08:00 GST as ACTIVE_WORK', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(8, 0));
    expect(res.currentWindow).toBe('ACTIVE_WORK');
    expect(res.outboundAllowed).toBe(true);
    expect(res.autoReplyImmediate).toBe(true);
  });

  it('evaluates 13:30 GST as DAY_BREAK', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(13, 30));
    expect(res.currentWindow).toBe('DAY_BREAK');
    expect(res.outboundAllowed).toBe(false);
    expect(res.shouldQueueInbound).toBe(true);
  });

  it('evaluates 15:00 GST as ACTIVE_WORK', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(15, 0));
    expect(res.currentWindow).toBe('ACTIVE_WORK');
    expect(res.outboundAllowed).toBe(true);
  });

  it('evaluates 20:00 GST as TRANSITION_BUFFER', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(20, 0));
    expect(res.currentWindow).toBe('TRANSITION_BUFFER');
    expect(res.outboundAllowed).toBe(false);
    expect(res.shouldQueueInbound).toBe(true);
  });

  it('evaluates 23:00 GST as NIGHT_REST', () => {
    const res = evaluateMasterScheduleGst(gstTimeMs(23, 0));
    expect(res.currentWindow).toBe('NIGHT_REST');
    expect(res.outboundAllowed).toBe(false);
    expect(res.shouldQueueInbound).toBe(true);
  });

  it('protects READY vault snapshots from NEEDS_PAIRING, QR_READY, and QUARANTINED', () => {
    expect(canCaptureVaultSnapshot('READY', false)).toBe(true);
    expect(canCaptureVaultSnapshot('READY', true)).toBe(false);
    expect(canCaptureVaultSnapshot('NEEDS_PAIRING', false)).toBe(false);
    expect(canCaptureVaultSnapshot('QR_READY', false)).toBe(false);
    expect(canCaptureVaultSnapshot('QUARANTINED', false)).toBe(false);
  });
});
