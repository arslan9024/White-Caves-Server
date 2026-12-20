import { describe, expect, it, vi } from 'vitest';
import type { Dh2SentEntry } from '../nina/dh2Part1SentLedger.js';
import { requeueDh2Part1TransientFailures } from './dh2TransientRequeue.service.js';

const makeEntry = (overrides: Partial<Dh2SentEntry>): Dh2SentEntry => ({
  phoneDigits: '971501111111',
  recipientPhone: '+971501111111',
  senderSim: '971520000001',
  ownerName: 'Test Owner',
  cluster: 'Avencia',
  stage: 'STAGE_0_DISCOVERY',
  status: 'failed',
  dateGst: '2026-12-20',
  timestampIso: '2026-12-20T08:00:00.000Z',
  ...overrides,
});

describe('dh2TransientRequeue.service', () => {
  const sampleEntries: Dh2SentEntry[] = [
    makeEntry({ phoneDigits: '971501111111', recipientPhone: '+971501111111', status: 'sent' }),
    makeEntry({ phoneDigits: '971502222222', recipientPhone: '+971502222222', status: 'failed', error: 'ETIMEDOUT' }),
    makeEntry({ phoneDigits: '971502222222', recipientPhone: '+971502222222', status: 'failed', error: 'Session closed' }),
    makeEntry({ phoneDigits: '971503333333', recipientPhone: '+971503333333', status: 'no_whatsapp', error: 'No WhatsApp account' }),
    makeEntry({ phoneDigits: '971504444444', recipientPhone: '+971504444444', status: 'failed', error: '429 rate limit exceeded' }),
    makeEntry({ phoneDigits: '971505555555', recipientPhone: '+971505555555', status: 'dnc_suppressed', reason: 'opt-out' }),
  ];

  it('blocks live re-queue when fewer than 2 Hunter SIMs are connected', async () => {
    const dispatchOutreach = vi.fn();
    const res = await requeueDh2Part1TransientFailures(
      { dryRun: false, batchSize: 10, attempt: 1 },
      {
        loadLedger: () => ({ entries: sampleEntries }),
        listPoolAccounts: () => [{ isConnected: true }, { isConnected: false }],
        dispatchOutreach,
      }
    );

    expect(res.status).toBe('BLOCKED_INSUFFICIENT_SIMS');
    expect(res.connectedSimsCount).toBe(1);
    expect(res.requiredSimsCount).toBe(2);
    expect(res.transientEligibleCount).toBe(2);
    expect(res.permanentSkippedCount).toBe(2);
    expect(res.queuedCount).toBe(0);
    expect(res.backoffMs).toBe(60_000);
    expect(dispatchOutreach).not.toHaveBeenCalled();
  });

  it('allows dryRun preview even when fewer than 2 Hunter SIMs are connected', async () => {
    const dispatchOutreach = vi.fn();
    const res = await requeueDh2Part1TransientFailures(
      { dryRun: true, batchSize: 1, attempt: 2 },
      {
        loadLedger: () => ({ entries: sampleEntries }),
        listPoolAccounts: () => [{ isConnected: false }],
        dispatchOutreach,
      }
    );

    expect(res.status).toBe('DRY_RUN');
    expect(res.queuedCount).toBe(1);
    expect(res.recipients).toHaveLength(1);
    expect(res.recipients[0].phone).toBe('+971502222222');
    expect(res.backoffMs).toBe(120_000);
    expect(dispatchOutreach).not.toHaveBeenCalled();
  });

  it('dispatches paced batch of deduplicated transient failures once >= 2 Hunter SIMs are connected', async () => {
    const dispatchOutreach = vi.fn().mockResolvedValue({ sentCount: 2 });
    const res = await requeueDh2Part1TransientFailures(
      { dryRun: false, batchSize: 10, attempt: 0 },
      {
        loadLedger: () => ({ entries: sampleEntries }),
        listPoolAccounts: () => [{ isConnected: true }, { isConnected: true }],
        dispatchOutreach,
      }
    );

    expect(res.status).toBe('REQUEUED');
    expect(res.queuedCount).toBe(2);
    expect(res.recipients.map((r) => r.phone)).toEqual(['+971502222222', '+971504444444']);
    expect(res.backoffMs).toBe(30_000);
    expect(dispatchOutreach).toHaveBeenCalledTimes(1);
  });
});
