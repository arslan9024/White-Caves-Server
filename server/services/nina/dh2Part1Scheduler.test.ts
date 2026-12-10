import { describe, it, expect } from 'vitest';
import {
  triggerDh2Part1TickNow,
  startDh2Part1LiveRunner,
  stopDh2Part1LiveRunner,
} from './dh2Part1Scheduler.js';

describe('dh2Part1Scheduler', () => {
  it('exports scheduler lifecycle functions', () => {
    expect(typeof triggerDh2Part1TickNow).toBe('function');
    expect(typeof startDh2Part1LiveRunner).toBe('function');
    expect(typeof stopDh2Part1LiveRunner).toBe('function');
  });

  it('stopDh2Part1LiveRunner is idempotent when not started', () => {
    expect(() => stopDh2Part1LiveRunner()).not.toThrow();
  });
});
