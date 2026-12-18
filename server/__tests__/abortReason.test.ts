// server/__tests__/abortReason.test.ts
import { describe, expect, it } from 'vitest';
import {
  createScopedAbortError,
  extractAbortReason,
  isExpectedAbortError,
} from '../services/whatsapp/abortReason.fp';

describe('abortReason.fp', () => {
  it('createScopedAbortError sets AbortError name and WA_ABORT prefix', () => {
    const err = createScopedAbortError('TEARDOWN_BEFORE_RECONNECT', '***1234');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AbortError');
    expect(err.message).toBe('WA_ABORT:TEARDOWN_BEFORE_RECONNECT: ***1234');
  });

  it('extractAbortReason handles bare controller.abort() without reason', () => {
    const controller = new AbortController();
    controller.abort();
    const reason = extractAbortReason(controller.signal, 'PAIRING_WATCHDOG');
    expect(reason).toBe('This operation was aborted');
  });

  it('extractAbortReason handles explicit Error and string reasons', () => {
    const c1 = new AbortController();
    c1.abort(createScopedAbortError('SUPERSEDED', '***9999'));
    expect(extractAbortReason(c1.signal, 'FALLBACK')).toBe('WA_ABORT:SUPERSEDED: ***9999');

    const c2 = new AbortController();
    c2.abort('MANUAL_CANCEL');
    expect(extractAbortReason(c2.signal, 'FALLBACK')).toBe('MANUAL_CANCEL');
  });

  it('isExpectedAbortError detects AbortError, TimeoutError, and signal is aborted messages', () => {
    expect(isExpectedAbortError(createScopedAbortError('TEST'))).toBe(true);
    expect(isExpectedAbortError(new Error('signal is aborted without reason'))).toBe(true);
    expect(isExpectedAbortError(new Error('Network ECONNREFUSED'))).toBe(false);
    expect(isExpectedAbortError(null)).toBe(false);
  });
});
