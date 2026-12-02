import { describe, it, expect } from 'vitest';
import { callGovApiWithTimeout } from './govApiResilience.js';

describe('govApiResilience — 1500ms External Gov API Timeout', () => {
  it('resolves fast calls and rejects calls exceeding timeoutMs', async () => {
    await expect(callGovApiWithTimeout(async () => 'ok', 1500)).resolves.toBe('ok');
    await expect(
      callGovApiWithTimeout(() => new Promise((r) => setTimeout(() => r('late'), 100)), 20),
    ).rejects.toThrow('GOV_API_TIMEOUT_20MS');
  });
});
