import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatQueueSendError,
  processDueQueueBatch,
  resetSimBackoff,
} from '../services/leasing/leasingQueueWorkerService.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';

describe('leasingQueueWorkerService', () => {
  beforeEach(() => {
    resetSimBackoff();
    vi.useFakeTimers();
    // 10:30 GST (06:30 UTC) on a Wednesday — inside Dubai business hours, outside Friday prayer
    vi.setSystemTime(new Date('2026-11-25T06:30:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('formatQueueSendError', () => {
    it('marks non-retryable recipient/number errors as retryable=false', () => {
      expect(formatQueueSendError(new Error('Phone number is not registered on WhatsApp'))).toEqual({
        message: 'Phone number is not registered on WhatsApp',
        retryable: false,
      });
      expect(formatQueueSendError({ code: '400', message: 'invalid_number' })).toEqual({
        message: '[400] invalid_number',
        retryable: false,
      });
      expect(formatQueueSendError('Contact blocked by user')).toEqual({
        message: 'Contact blocked by user',
        retryable: false,
      });
      expect(formatQueueSendError(new Error('Unregistered JID'))).toEqual({
        message: 'Unregistered JID',
        retryable: false,
      });
    });

    it('marks transient errors as retryable=true and normalizes empty/object errors', () => {
      expect(formatQueueSendError(new Error('ETIMEDOUT socket hang up'))).toEqual({
        message: 'ETIMEDOUT socket hang up',
        retryable: true,
      });
      const emptyRes = formatQueueSendError('');
      expect(emptyRes.retryable).toBe(true);
      expect(emptyRes.message).toContain('whatsapp_send_error');
    });
  });

  describe('SIM-level exponential backoff', () => {
    it('applies exponential backoff (60s -> 120s) and skips pool lookup during backoff window', async () => {
      const findAccountSpy = vi.spyOn(lindaMultiSimPool, 'findAccount').mockReturnValue(undefined);
      const mockDb = {
        followUpQueue: {
          findMany: vi.fn(async () => [
            {
              id: 'fq-backoff-1',
              entityId: '971501112233',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 10_000),
              payload: {
                tenantPhone: '+971501112233',
                senderWhatsApp: '+971505760056',
                message: 'Viewing reminder',
              },
            },
          ]),
          updateMany: vi.fn(async () => ({ count: 0 })),
        },
        whatsAppConsent: {
          findUnique: vi.fn(async () => null),
        },
      };

      // 1st tick: SIM offline -> 60s backoff
      const res1 = await processDueQueueBatch(10, mockDb);
      expect(res1.deferredOffline).toBe(1);
      expect(findAccountSpy).toHaveBeenCalledTimes(1);

      // 30s later: still within 60s backoff -> skips findAccount
      vi.advanceTimersByTime(30_000);
      const res2 = await processDueQueueBatch(10, mockDb);
      expect(res2.deferredOffline).toBe(1);
      expect(findAccountSpy).toHaveBeenCalledTimes(1);

      // +31s later (total 61s): backoff expired -> checks findAccount again -> 120s backoff
      vi.advanceTimersByTime(31_000);
      const res3 = await processDueQueueBatch(10, mockDb);
      expect(res3.deferredOffline).toBe(1);
      expect(findAccountSpy).toHaveBeenCalledTimes(2);
    });

    it('logs monotonic exponential backoff (60s -> 120s -> 240s) with zero intermediate countdown spam', async () => {
      vi.spyOn(lindaMultiSimPool, 'findAccount').mockReturnValue(undefined);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mockDb = {
        followUpQueue: {
          findMany: vi.fn(async () => [
            {
              id: 'fq-backoff-log-1',
              entityId: '971501112233',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 10_000),
              payload: {
                tenantPhone: '+971501112233',
                senderWhatsApp: '+971505760056',
                message: 'Viewing reminder',
              },
            },
          ]),
          updateMany: vi.fn(async () => ({ count: 0 })),
        },
        whatsAppConsent: {
          findUnique: vi.fn(async () => null),
        },
      };

      const getBackoffLogs = (): string[] =>
        warnSpy.mock.calls
          .map((args) => args.map(String).join(' '))
          .filter((line) => line.includes('next check in'));

      // 1st offline detection -> 60s backoff logged
      await processDueQueueBatch(10, mockDb);
      expect(getBackoffLogs()).toHaveLength(1);
      expect(getBackoffLogs()[0]).toContain('***0056');
      expect(getBackoffLogs()[0]).toContain('next check in 60s.');

      // Intermediate tick inside 60s window -> zero countdown spam
      vi.advanceTimersByTime(30_000);
      await processDueQueueBatch(10, mockDb);
      expect(getBackoffLogs()).toHaveLength(1);

      // 2nd offline detection after 60s window expires -> 120s backoff logged
      vi.advanceTimersByTime(31_000);
      await processDueQueueBatch(10, mockDb);
      expect(getBackoffLogs()).toHaveLength(2);
      expect(getBackoffLogs()[1]).toContain('next check in 120s.');

      // Intermediate tick inside 120s window -> zero countdown spam
      vi.advanceTimersByTime(60_000);
      await processDueQueueBatch(10, mockDb);
      expect(getBackoffLogs()).toHaveLength(2);

      // 3rd offline detection after 120s window expires -> 240s backoff logged
      vi.advanceTimersByTime(61_000);
      await processDueQueueBatch(10, mockDb);
      expect(getBackoffLogs()).toHaveLength(3);
      expect(getBackoffLogs()[2]).toContain('next check in 240s.');
    });
  });

  describe('dead-lettering and batchUpdateStatus', () => {
    it('dead-letters non-retryable send errors immediately without waiting for MAX_DELIVERY_RETRIES', async () => {
      vi.spyOn(lindaMultiSimPool, 'findAccount').mockReturnValue({ id: '971505760056' } as unknown as ReturnType<typeof lindaMultiSimPool.findAccount>);
      vi.spyOn(lindaMultiSimPool, 'getEngineForAccount').mockReturnValue({
        isConnected: () => true,
        sendMessage: vi.fn(async () => {
          throw new Error('Recipient is not registered on WhatsApp');
        }),
      } as any);

      const updateMock = vi.fn(async () => ({}));
      const mockDb = {
        followUpQueue: {
          findMany: vi.fn(async () => [
            {
              id: 'fq-dead-1',
              entityId: '971509990000',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 5_000),
              payload: {
                tenantPhone: '+971509990000',
                senderWhatsApp: '+971505760056',
                message: 'Hello',
                retryCount: 0,
              },
            },
          ]),
          update: updateMock,
          updateMany: vi.fn(async () => ({ count: 0 })),
        },
        whatsAppConsent: {
          findUnique: vi.fn(async () => null),
        },
      };

      const res = await processDueQueueBatch(10, mockDb);
      expect(res.failed).toBe(1);
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'fq-dead-1' },
          data: expect.objectContaining({
            status: 'failed',
            processedAt: expect.any(Date),
          }),
        })
      );
    });

    it('uses updateMany for batchUpdateStatus when available, and falls back to per-item update', async () => {
      vi.spyOn(lindaMultiSimPool, 'findAccount').mockReturnValue({ id: '971505760056' } as unknown as ReturnType<typeof lindaMultiSimPool.findAccount>);
      vi.spyOn(lindaMultiSimPool, 'getEngineForAccount').mockReturnValue({
        isConnected: () => true,
        sendMessage: vi.fn(async () => 'msg-id-1'),
      } as any);

      const updateManyMock = vi.fn(async () => ({ count: 2 }));
      const dbWithUpdateMany = {
        followUpQueue: {
          findMany: vi.fn(async () => [
            {
              id: 'fq-ok-1',
              entityId: '971501111111',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 5_000),
              payload: { tenantPhone: '+971501111111', message: 'Hi 1' },
            },
            {
              id: 'fq-ok-2',
              entityId: '971502222222',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 5_000),
              payload: { tenantPhone: '+971502222222', message: 'Hi 2' },
            },
          ]),
          updateMany: updateManyMock,
        },
        whatsAppConsent: {
          findUnique: vi.fn(async () => null),
        },
      };

      const res1 = await processDueQueueBatch(10, dbWithUpdateMany);
      expect(res1.processed).toBe(2);
      expect(updateManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['fq-ok-1', 'fq-ok-2'] } },
          data: expect.objectContaining({ status: 'processed' }),
        })
      );

      // Fallback path without updateMany
      const updateMock = vi.fn(async () => ({}));
      const dbWithoutUpdateMany = {
        followUpQueue: {
          findMany: vi.fn(async () => [
            {
              id: 'fq-ok-3',
              entityId: '971503333333',
              status: 'pending',
              scheduledAt: new Date(Date.now() - 5_000),
              payload: { tenantPhone: '+971503333333', message: 'Hi 3' },
            },
          ]),
          update: updateMock,
        },
        whatsAppConsent: {
          findUnique: vi.fn(async () => null),
        },
      };

      const res2 = await processDueQueueBatch(10, dbWithoutUpdateMany);
      expect(res2.processed).toBe(1);
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'fq-ok-3' },
          data: expect.objectContaining({ status: 'processed' }),
        })
      );
    });
  });
});
