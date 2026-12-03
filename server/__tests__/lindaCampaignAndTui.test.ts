import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NinaLandlordCampaignService } from '../services/nina/ninaLandlordCampaignService.js';
import {
  computeHumanSendIntervalMs,
  computeRateLimitBackoffMs,
  normalizeUaeMobileNumber,
} from '../services/whatsapp/uaeJidNormalizer.fp.js';
import { LindaCampaignOutboxService } from '../services/whatsapp/lindaCampaignOutbox.service.js';
import { lindaCampaignGuard } from '../services/whatsapp/lindaCampaignGuard.service.js';
import { executeLindaOutreachHelper } from '../services/whatsapp/lindaCampaignExecutor.js';
import {
  createInitialTuiState,
  maskAeg043pTuiText,
  reduceDeduplicatedError,
  updateCampaignStats,
} from '../tui/tuiStatsReducer.fp.js';

describe('Phase 1: UAE JID Normalizer & Anti-Ban Helpers', () => {
  it('normalizes valid 050 and +9715 UAE mobile numbers to JIDs', () => {
    const r1 = normalizeUaeMobileNumber('0501234567');
    expect(r1.valid).toBe(true);
    expect(r1.normalizedDigits).toBe('971501234567');
    expect(r1.jid).toBe('971501234567@s.whatsapp.net');

    const r2 = normalizeUaeMobileNumber('+971 55 987 6543');
    expect(r2.valid).toBe(true);
    expect(r2.normalizedDigits).toBe('971559876543');
  });

  it('rejects UAE landlines and malformed strings', () => {
    const landline = normalizeUaeMobileNumber('041234567');
    expect(landline.valid).toBe(false);
    expect(landline.reason).toBe('UAE_LANDLINE_NOT_MOBILE');

    const malformed = normalizeUaeMobileNumber('abc-123');
    expect(malformed.valid).toBe(false);
  });

  it('computes 18s-45s human send intervals and exponential 429 backoff', () => {
    expect(computeHumanSendIntervalMs(18_000, 45_000, () => 0)).toBe(18_000);
    expect(computeHumanSendIntervalMs(18_000, 45_000, () => 0.9999)).toBeLessThanOrEqual(45_000);
    expect(computeRateLimitBackoffMs(1, 5_000)).toBe(5_000);
    expect(computeRateLimitBackoffMs(3, 5_000)).toBe(20_000);
  });
});

describe('Phase 1: Linda Campaign Executor Idempotency, 429 Circuit Breaker & 30m Takeover', () => {
  beforeEach(() => {
    vi.spyOn(NinaLandlordCampaignService, 'validateOutreachAuthorization').mockReturnValue({
      authorized: true,
      reason: 'test-authorized',
    } as any);
  });
  beforeEach(() => {
    process.env.LINDA_OUTREACH_PAUSED = 'false';
    lindaCampaignGuard.clearTakeoverLocks();
  });

  function createMockPool(sendMessageImpl: () => Promise<void>) {
    const engine = {
      status: 'READY',
      sessionActive: true,
      isConnected: () => true,
      onWhatsApp: vi.fn().mockResolvedValue([{ exists: true }]),
      sendPresenceUpdate: vi.fn().mockResolvedValue(undefined),
      sendMessage: vi.fn().mockImplementation(sendMessageImpl),
    };
    return {
      engine,
      pool: {
        simErrorCooldownUntil: new Map<string, number>(),
        listPoolAccounts: () => [
          { phoneNumber: '971501111111', isConnected: true, hourlySent: 0, hourlyLimit: 50 },
          { phoneNumber: '971501111112', isConnected: true, hourlySent: 0, hourlyLimit: 50 },
          { phoneNumber: '971501111113', isConnected: true, hourlySent: 0, hourlyLimit: 50 },
        ],
        rotator: {
          selectBestAccount: (eligible: string[]) => eligible[0] ?? null,
          recordSend: vi.fn(),
        },
        findAccount: (phone: string) => ({ phoneNumber: phone, isConnected: true }),
        getEngineForAccount: () => engine,
      },
      dbOverride: {
        whatsAppConsent: { findUnique: async () => null },
      },
    };
  }

  it('prevents duplicate sends across simulated restarts for Part 1 and Part 6', async () => {
    const outbox = new LindaCampaignOutboxService();
    const { pool, engine, dbOverride } = createMockPool(async () => undefined);

    const firstRun = await executeLindaOutreachHelper(pool, {
      campaignId: 'dh2-part-1',
      checkpointId: 'cp-part1-test',
      overrideQuietHours: true,
      scheduleCadence: false,
      skipSendDelay: true,
      outboxOverride: outbox,
      dbOverride,
      recipients: [{ phone: '0501234567', ownerName: 'Ali' }],
    });
    expect(firstRun.sent).toBe(1);
    expect(engine.sendMessage).toHaveBeenCalledTimes(1);

    const secondRunAfterRestart = await executeLindaOutreachHelper(pool, {
      campaignId: 'dh2-part-1',
      checkpointId: 'cp-part1-restart',
      overrideQuietHours: true,
      scheduleCadence: false,
      skipSendDelay: true,
      outboxOverride: outbox,
      dbOverride,
      recipients: [{ phone: '0501234567', ownerName: 'Ali' }],
    });
    expect(secondRunAfterRestart.sent).toBe(0);
    expect(engine.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('trips circuit breaker after 3 consecutive 429 errors', async () => {
    const outbox = new LindaCampaignOutboxService();
    const { pool, dbOverride } = createMockPool(async () => {
      throw new Error('HTTP 429 rate limit exceeded');
    });

    const res = await executeLindaOutreachHelper(pool, {
      campaignId: 'dh2-part-1',
      checkpointId: 'cp-429-test',
      overrideQuietHours: true,
      scheduleCadence: false,
      skipSendDelay: true,
      outboxOverride: outbox,
      dbOverride,
      recipients: [
        { phone: '0501111112' },
        { phone: '0501111113' },
        { phone: '0501111114' },
        { phone: '0501111115' },
      ],
    });
    expect(res.plan.map((p: any) => p.status)).toContain('circuit_breaker');
  });

  it('enforces 30-minute human takeover pause when manual reply occurs', () => {
    const now = Date.now();
    lindaCampaignGuard.recordManualReply('imran-campaign', '971509998888', now);
    expect(lindaCampaignGuard.isHumanTakeoverActive('imran-campaign', '971509998888', now + 60_000)).toBe(true);
    expect(lindaCampaignGuard.isHumanTakeoverActive('imran-campaign', '971509998888', now + 31 * 60_000)).toBe(false);
  });
});

describe('Phase 2: TUI Stats Reducer, Error Deduplication & AEG-043-P Masking', () => {
  it('groups repeated errors with [x4] counter and masks AEG-043-P fields', () => {
    let errors = createInitialTuiState().errors;
    for (let i = 0; i < 4; i++) {
      errors = reduceDeduplicatedError(errors, {
        errorCode: 'ERR_429',
        campaignId: 'imran-campaign',
        message: 'Rate limit for doorNumber=12B plotNumber=445 phone 0501234567',
      });
    }
    expect(errors).toHaveLength(1);
    expect(errors[0].count).toBe(4);
    expect(errors[0].normalizedMessage).toContain('[REDACTED-AEG-043-P]');
    expect(errors[0].normalizedMessage).not.toContain('0501234567');
  });

  it('masks sensitive property identifiers in TUI text and tracks Part 1 / Part 6 stats', () => {
    const masked = maskAeg043pTuiText('dewaPremiseNo:998877 municipalityNo=554433');
    expect(masked).not.toContain('998877');
    expect(masked).not.toContain('554433');

    const state = createInitialTuiState();
    const p1 = updateCampaignStats(state.part1, { status: 'ACTIVE', total: 100, sent: 42, hotLeads: 5 });
    const p6 = updateCampaignStats(state.part6, { status: 'ACTIVE', total: 50, sent: 12, replied: 3 });
    expect(p1.sent).toBe(42);
    expect(p6.replied).toBe(3);
  });
});
