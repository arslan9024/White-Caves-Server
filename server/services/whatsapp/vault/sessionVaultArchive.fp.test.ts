import { describe, expect, it } from 'vitest';
import {
  buildSnapshotSidecarMeta,
  buildTarExcludeArgs,
  computeFsRetryDelayMs,
  hasNonEmptyWaWebAuth,
  isTarListingValid,
  isTransientFsLockError,
  maskE164Digits,
  verifySha256Digest,
} from './sessionVaultArchive.fp.js';

describe('sessionVaultArchive.fp', () => {
  it('masks E.164 digits per AEG-043-P', () => {
    expect(maskE164Digits('+971505760056')).toBe('***0056');
    expect(maskE164Digits('971505766136')).toBe('***6136');
    expect(maskE164Digits(null)).toBe('***unknown');
  });

  it('builds tar exclude args including lockfiles and caches', () => {
    const args = buildTarExcludeArgs();
    expect(args).toContain('--exclude=SingletonLock');
    expect(args).toContain('--exclude=DevToolsActivePort');
    expect(args).toContain('--exclude=Crashpad/pending');
  });

  it('verifies SHA-256 digests strictly', () => {
    const valid = 'a'.repeat(64);
    expect(verifySha256Digest(valid, valid.toUpperCase())).toBe(true);
    expect(verifySha256Digest(valid, 'b'.repeat(64))).toBe(false);
    expect(verifySha256Digest('short', 'short')).toBe(false);
  });

  it('validates non-empty WAWeb auth state', () => {
    expect(hasNonEmptyWaWebAuth({ indexedDbBytes: 1024, cookieBytes: 0, hasDefaultProfile: true })).toBe(true);
    expect(hasNonEmptyWaWebAuth({ indexedDbBytes: 0, cookieBytes: 0, hasDefaultProfile: true })).toBe(false);
    expect(hasNonEmptyWaWebAuth({ indexedDbBytes: 1024, cookieBytes: 512, hasDefaultProfile: false })).toBe(false);
  });

  it('validates tar -tzf listing and sidecar meta', () => {
    expect(isTarListingValid('./Default/Cookies\n')).toBe(true);
    expect(isTarListingValid('   \n')).toBe(false);
    const meta = buildSnapshotSidecarMeta({
      phoneDigits: '971505766136',
      e164Digits: '+971505766136',
      waVersion: '2.3000.1',
    });
    expect(meta.maskedE164).toBe('***6136');
    expect(meta.phoneDigits).toBe('971505766136');
  });

  it('computes bounded exponential retry delays and detects transient fs errors', () => {
    expect(computeFsRetryDelayMs(0, 100, 1000)).toBe(100);
    expect(computeFsRetryDelayMs(3, 100, 1000)).toBe(800);
    expect(computeFsRetryDelayMs(5, 100, 1000)).toBe(1000);
    expect(isTransientFsLockError({ code: 'EPERM' })).toBe(true);
    expect(isTransientFsLockError({ code: 'EBUSY' })).toBe(true);
    expect(isTransientFsLockError({ code: 'ENOENT' })).toBe(false);
  });
});
