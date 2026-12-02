import { describe, it, expect } from 'vitest';
import { checkRssMemoryWatchdog } from './memoryWatchdog.js';

describe('memoryWatchdog — RSS > 1024MB Alert', () => {
  it('returns exceeded=false when RSS is within threshold', () => {
    const res = checkRssMemoryWatchdog(512 * 1024 * 1024, 1024);
    expect(res).toEqual({ rssMb: 512, exceeded: false });
  });

  it('returns exceeded=true when RSS exceeds 1024MB', () => {
    const res = checkRssMemoryWatchdog(1200 * 1024 * 1024, 1024);
    expect(res).toEqual({ rssMb: 1200, exceeded: true });
  });
});
