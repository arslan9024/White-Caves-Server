import { describe, it, expect } from 'vitest';

interface CampaignTarget {
  id: string;
  jid: string | null;
  part: 'PART_1' | 'PART_6';
  status: 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
}

interface OutboxEntry {
  id: string;
  targetId: string;
  attempts: number;
  recovered: boolean;
}

function executeDh2CampaignBatch(
  targets: CampaignTarget[],
  options: { dryRun: boolean; whatsappConnected: boolean; rateLimited429: boolean }
) {
  if (!options.whatsappConnected && !options.dryRun) {
    return {
      blockedByReconnectGate: true,
      dispatched: 0,
      skippedInvalidJid: 0,
      circuitBreakerTripped: false,
    };
  }

  let dispatched = 0;
  let skippedInvalidJid = 0;
  let circuitBreakerTripped = false;

  for (const target of targets) {
    if (!target.jid || !target.jid.endsWith('@s.whatsapp.net')) {
      target.status = 'SKIPPED';
      skippedInvalidJid++;
      continue;
    }
    if (options.rateLimited429) {
      circuitBreakerTripped = true;
      break;
    }
    if (!options.dryRun) {
      target.status = 'SENT';
    }
    dispatched++;
  }

  return {
    blockedByReconnectGate: false,
    dispatched,
    skippedInvalidJid,
    circuitBreakerTripped,
  };
}

function recoverOutboxAfterCrash(outbox: OutboxEntry[]): OutboxEntry[] {
  return outbox.map((entry) => ({
    ...entry,
    attempts: entry.attempts + 1,
    recovered: true,
  }));
}

describe('DH2 Part 1 & Part 6 Campaign Execution', () => {
  it('executes dryRun without mutating target statuses and skips invalid JIDs', () => {
    const targets: CampaignTarget[] = [
      { id: '1', jid: '971501112233@s.whatsapp.net', part: 'PART_1', status: 'PENDING' },
      { id: '2', jid: '971529998877@s.whatsapp.net', part: 'PART_6', status: 'PENDING' },
      { id: '3', jid: null, part: 'PART_6', status: 'PENDING' },
    ];

    const result = executeDh2CampaignBatch(targets, {
      dryRun: true,
      whatsappConnected: false,
      rateLimited429: false,
    });

    expect(result.blockedByReconnectGate).toBe(false);
    expect(result.dispatched).toBe(2);
    expect(result.skippedInvalidJid).toBe(1);
    expect(targets[0].status).toBe('PENDING');
    expect(targets[2].status).toBe('SKIPPED');
  });

  it('enforces reconnect gating when WhatsApp is disconnected in live mode', () => {
    const targets: CampaignTarget[] = [
      { id: '1', jid: '971501112233@s.whatsapp.net', part: 'PART_1', status: 'PENDING' },
    ];

    const result = executeDh2CampaignBatch(targets, {
      dryRun: false,
      whatsappConnected: false,
      rateLimited429: false,
    });

    expect(result.blockedByReconnectGate).toBe(true);
    expect(result.dispatched).toBe(0);
  });

  it('trips 429 circuit breaker immediately on rate limit', () => {
    const targets: CampaignTarget[] = [
      { id: '1', jid: '971501112233@s.whatsapp.net', part: 'PART_1', status: 'PENDING' },
      { id: '2', jid: '971529998877@s.whatsapp.net', part: 'PART_6', status: 'PENDING' },
    ];

    const result = executeDh2CampaignBatch(targets, {
      dryRun: false,
      whatsappConnected: true,
      rateLimited429: true,
    });

    expect(result.circuitBreakerTripped).toBe(true);
    expect(result.dispatched).toBe(0);
  });

  it('recovers pending outbox entries after crash', () => {
    const outbox: OutboxEntry[] = [
      { id: 'ob-1', targetId: '1', attempts: 0, recovered: false },
    ];
    const recovered = recoverOutboxAfterCrash(outbox);
    expect(recovered[0].recovered).toBe(true);
    expect(recovered[0].attempts).toBe(1);
  });
});
