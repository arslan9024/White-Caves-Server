import { describe, expect, it, vi } from 'vitest';
import { WindowsChromeReaperService } from './windowsChromeReaper.service';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

describe('WindowsChromeReaperService', () => {
  it('finds scoped chrome.exe PIDs via PowerShell and kills them', async () => {
    const execFileFn = vi
      .fn()
      .mockResolvedValueOnce({ stdout: '4120\r\n4188\r\n', stderr: '' }) // findScopedChromePids
      .mockResolvedValue({ stdout: '', stderr: '' }); // Stop-Process calls

    const reaper = new WindowsChromeReaperService({
      execFileFn: execFileFn as never,
      platform: 'win32',
    });

    const result = await reaper.reapAndUnlock(FLEET_MASTER_SESSION_ID);
    expect(result.killedPids).toEqual([4120, 4188]);
    expect(result.unlocked).toBe(true);
    expect(execFileFn).toHaveBeenCalledTimes(3);
  });

  it('falls back to taskkill /F /T /PID when Stop-Process fails', async () => {
    const execFileFn = vi
      .fn()
      .mockResolvedValueOnce({ stdout: '9001\r\n', stderr: '' }) // findScopedChromePids
      .mockRejectedValueOnce(new Error('Access denied')) // Stop-Process fails
      .mockResolvedValueOnce({ stdout: '', stderr: '' }); // taskkill succeeds

    const reaper = new WindowsChromeReaperService({
      execFileFn: execFileFn as never,
      platform: 'win32',
    });

    const result = await reaper.reapAndUnlock(FLEET_MASTER_DISK_SESSION_ID);
    expect(result.killedPids).toEqual([9001]);
    expect(result.unlocked).toBe(true);
    expect(execFileFn).toHaveBeenNthCalledWith(
      3,
      'taskkill',
      ['/F', '/T', '/PID', '9001'],
      { timeout: 4000 },
    );
  });
});
