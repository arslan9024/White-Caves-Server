import { describe, expect, it } from 'vitest';
import { MasterScheduleGuardService } from './masterScheduleGuard.service.js';
import { DEFAULT_MASTER_SCHEDULE_CONFIG } from './masterSchedulePolicy.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

describe('MasterScheduleGuardService', () => {
  it('suppresses inbound auto-reply during NIGHT_REST and queues masked sender', () => {
    const nightMs = Date.parse('2026-12-17T22:00:00+04:00');
    const guard = new MasterScheduleGuardService(
      () => DEFAULT_MASTER_SCHEDULE_CONFIG,
      () => nightMs,
    );

    expect(guard.canSendOutbound()).toBe(false);
    expect(guard.shouldAutoReplyInbound('971505760056@c.us', 'Hello')).toBe(false);

    const snap = guard.getScheduleStatusSnapshot();
    expect(snap.scheduleState).toBe('NIGHT_REST');
    expect(snap.isWorkAllowed).toBe(false);
    expect(snap.queuedOffHoursInboundCount).toBe(1);

    const drained = guard.drainOffHoursInboundQueue();
    expect(drained[0]?.maskedFrom).not.toContain(FLEET_MASTER_PHONE_DIGITS);
  });

  it('applies 30s–120s warm-up delay when transitioning from rest to ACTIVE_WORK', () => {
    let nowMs = Date.parse('2026-12-17T07:59:50+04:00');
    const guard = new MasterScheduleGuardService(
      () => DEFAULT_MASTER_SCHEDULE_CONFIG,
      () => nowMs,
      () => 0, // min 30_000ms
    );

    expect(guard.canSendOutbound()).toBe(false);

    nowMs = Date.parse('2026-12-17T08:00:05+04:00');
    expect(guard.canSendOutbound()).toBe(false);
    expect(guard.getScheduleStatusSnapshot().isWarmingUp).toBe(true);

    nowMs += 30_000;
    expect(guard.canSendOutbound()).toBe(true);
    expect(guard.getScheduleStatusSnapshot().isWarmingUp).toBe(false);
  });

  it('defers outbound during DAY_BREAK and drains queued inbound in FIFO order at 15:00 GST', () => {
    let nowMs = Date.parse('2026-12-17T14:00:00+04:00');
    const guard = new MasterScheduleGuardService(
      () => ({
        ...DEFAULT_MASTER_SCHEDULE_CONFIG,
        dayBreakStartMinutes: 13 * 60 + 30,
        dayBreakEndMinutes: 15 * 60,
      }),
      () => nowMs,
      () => 0,
    );

    expect(guard.canSendOutbound()).toBe(false);
    expect(guard.shouldAutoReplyInbound('971501111111@c.us', 'First')).toBe(false);
    expect(guard.shouldAutoReplyInbound('971502222222@c.us', 'Second')).toBe(false);
    expect(guard.getScheduleStatusSnapshot().scheduleState).toBe('DAY_BREAK');
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(2);

    nowMs = Date.parse('2026-12-17T15:00:00+04:00');
    expect(guard.canSendOutbound()).toBe(false);
    nowMs += 30_000;
    expect(guard.canSendOutbound()).toBe(true);
    const drained = guard.drainOffHoursInboundQueue();
    expect(drained.map((d) => d.preview)).toEqual(['First', 'Second']);
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(0);
  });
});
