import { describe, expect, it, vi } from 'vitest';
import { MasterScheduleGuardService } from './masterScheduleGuard.service.js';
import { DEFAULT_MASTER_SCHEDULE_CONFIG } from './masterSchedulePolicy.fp.js';
import { OffHoursQueueDrainService } from './offHoursQueueDrain.service.js';

function gstIsoToMs(isoGst: string): number {
  return Date.parse(isoGst);
}

describe('OffHoursQueueDrainService', () => {
  it('drains queued off-hours messages in FIFO order on 08:00 and 15:00 GST transitions', async () => {
    let nowMs = gstIsoToMs('2026-12-17T07:55:00+04:00');
    const guard = new MasterScheduleGuardService(
      () => ({ ...DEFAULT_MASTER_SCHEDULE_CONFIG, warmUpMinMs: 0, warmUpMaxMs: 0 }),
      () => nowMs,
      () => 0,
    );

    guard.shouldAutoReplyInbound('+971500000001', 'First inquiry', 'Reply 1');
    guard.shouldAutoReplyInbound('+971500000002', 'Second inquiry', 'Reply 2');
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(2);

    const sent: Array<{ to: string; message: string }> = [];
    const onQueueUpdated = vi.fn();
    const drainService = new OffHoursQueueDrainService(guard, {
      isConnected: () => true,
      sendReply: async (to, message) => {
        sent.push({ to, message });
      },
      onQueueUpdated,
      sleepFn: async () => {},
      minSpacingMs: 0,
      maxSpacingMs: 0,
    });

    drainService.startMonitor(60_000);

    // Transition to 08:00 GST (ACTIVE_WORK)
    nowMs = gstIsoToMs('2026-12-17T08:00:00+04:00');
    guard.evaluate();
    await new Promise((r) => setTimeout(r, 10));

    expect(sent).toEqual([
      { to: '+971500000001', message: 'Reply 1' },
      { to: '+971500000002', message: 'Reply 2' },
    ]);
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(0);
    expect(onQueueUpdated).toHaveBeenCalledTimes(2);

    // Queue during DAY_BREAK (13:30 GST) and transition to 15:00 GST
    nowMs = gstIsoToMs('2026-12-17T13:30:00+04:00');
    guard.shouldAutoReplyInbound('+971500000003', 'Break inquiry', 'Reply 3');
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(1);

    nowMs = gstIsoToMs('2026-12-17T15:00:00+04:00');
    guard.evaluate();
    await new Promise((r) => setTimeout(r, 10));

    expect(sent).toHaveLength(3);
    expect(sent[2]).toEqual({ to: '+971500000003', message: 'Reply 3' });
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(0);

    drainService.stopMonitor();
  });

  it('enforces single-flight idempotency across concurrent drain ticks', async () => {
    const nowMs = gstIsoToMs('2026-12-17T08:05:00+04:00');
    const guard = new MasterScheduleGuardService(
      () => ({ ...DEFAULT_MASTER_SCHEDULE_CONFIG, warmUpMinMs: 0, warmUpMaxMs: 0 }),
      () => nowMs,
      () => 0,
    );

    // Simulate startup with pre-queued items
    guard.requeueOffHoursInboundFront({
      maskedFrom: '***0010',
      receivedAt: '2026-12-17T03:00:00.000Z',
      preview: 'Hello',
      from: '+971500000010',
      replyMessage: 'Welcome back',
    });

    let sendCount = 0;
    const drainService = new OffHoursQueueDrainService(guard, {
      isConnected: () => true,
      sendReply: async () => {
        sendCount += 1;
        await new Promise((r) => setTimeout(r, 15));
      },
      sleepFn: async () => {},
      minSpacingMs: 0,
      maxSpacingMs: 0,
    });

    const [r1, r2] = await Promise.all([
      drainService.drainIfReady(),
      drainService.drainIfReady(),
    ]);

    expect(sendCount).toBe(1);
    expect(r1.drainedCount + r2.drainedCount).toBe(1);
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(0);
  });

  it('pauses cleanly mid-drain if session-master disconnects or DAY_BREAK begins', async () => {
    let nowMs = gstIsoToMs('2026-12-17T12:59:00+04:00');
    const guard = new MasterScheduleGuardService(
      () => ({ ...DEFAULT_MASTER_SCHEDULE_CONFIG, warmUpMinMs: 0, warmUpMaxMs: 0 }),
      () => nowMs,
      () => 0,
    );

    guard.requeueOffHoursInboundFront({
      maskedFrom: '***0022',
      receivedAt: '2026-12-17T02:00:00.000Z',
      preview: 'Msg 2',
      from: '+971500000022',
      replyMessage: 'Reply 2',
    });
    guard.requeueOffHoursInboundFront({
      maskedFrom: '***0021',
      receivedAt: '2026-12-17T01:00:00.000Z',
      preview: 'Msg 1',
      from: '+971500000021',
      replyMessage: 'Reply 1',
    });

    let connected = true;
    const sent: string[] = [];
    const drainService = new OffHoursQueueDrainService(guard, {
      isConnected: () => connected,
      sendReply: async (to) => {
        sent.push(to);
        // Simulate disconnect after first message
        connected = false;
      },
      sleepFn: async () => {},
      minSpacingMs: 0,
      maxSpacingMs: 0,
    });

    const res = await drainService.drainIfReady();
    expect(res.aborted).toBe(true);
    expect(sent).toEqual(['+971500000021']);
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(1);

    // Reconnect, but DAY_BREAK begins (13:05 GST)
    connected = true;
    nowMs = gstIsoToMs('2026-12-17T13:05:00+04:00');
    const resBreak = await drainService.drainIfReady();
    expect(resBreak.drainedCount).toBe(0);
    expect(guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount).toBe(1);
  });
});
