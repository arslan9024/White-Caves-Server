import { describe, it, expect } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  computeLockRetryBackoffMs,
  filterScopedChromiumPids,
  isScopedWhatsAppChromeProcess,
} from './fleetLockHygieneIo.service.js';

describe('fleetLockHygieneIo.service', () => {
  it('matches only chrome processes scoped to .wwebjs_auth or session-<phoneDigits>', () => {
    expect(
      isScopedWhatsAppChromeProcess(
        '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=C:\\app\\.wwebjs_auth\\session-971505760056'
      )
    ).toBe(true);
    expect(
      isScopedWhatsAppChromeProcess(
        '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=C:\\app\\.wwebjs_auth\\session-971505760056',
        FLEET_MASTER_PHONE_DIGITS
      )
    ).toBe(true);
    expect(
      isScopedWhatsAppChromeProcess(
        '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=C:\\app\\.wwebjs_auth\\session-971505760056',
        '971505110636'
      )
    ).toBe(false);
    expect(
      isScopedWhatsAppChromeProcess(
        '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --profile-directory="Default"'
      )
    ).toBe(false);
  });

  it('filters PIDs without touching unrelated user Chrome windows', () => {
    const pids = filterScopedChromiumPids([
      { pid: 101, commandLine: 'chrome.exe --profile-directory="Default"' },
      { pid: 202, commandLine: 'chrome.exe --user-data-dir=C:\\wc\\.wwebjs_auth\\session-971505760056' },
      { pid: 303, commandLine: 'chrome.exe --user-data-dir=C:\\wc\\.wwebjs_auth\\session-971505110636' },
    ]);
    expect(pids).toEqual([202, 303]);
  });

  it('computes bounded exponential backoff for EPERM/EBUSY retries', () => {
    expect(computeLockRetryBackoffMs(0, 150, 2400)).toBe(150);
    expect(computeLockRetryBackoffMs(1, 150, 2400)).toBe(300);
    expect(computeLockRetryBackoffMs(4, 150, 2400)).toBe(2400);
    expect(computeLockRetryBackoffMs(10, 150, 2400)).toBe(2400);
  });
});
