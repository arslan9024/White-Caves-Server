import { describe, it, expect } from 'vitest';
import { scrubPiiForTraining } from './piiScrubber.fp.js';
import { runSyntheticStressTest } from './syntheticStressTester.fp.js';

describe('Nina Privacy-Safe Continuous Training', () => {
  it('scrubs Emirates ID, UAE phone, email, and unit number while preserving cluster name', () => {
    const raw =
      'Owner of Villa 142 in DAMAC Hills 2, EID 784-1990-1234567-1, phone +971501234567, email owner@example.com.';
    const res = scrubPiiForTraining(raw);

    expect(res.redactionCount).toBe(4);
    expect(res.scrubbedText).toContain('DAMAC Hills 2');
    expect(res.scrubbedText).not.toContain('784-1990-1234567-1');
    expect(res.scrubbedText).not.toContain('+971501234567');
    expect(res.scrubbedText).not.toContain('owner@example.com');
    expect(res.scrubbedText).not.toContain('Villa 142');
  });

  it('flags stress-test failure when campaign message says 1 cheque only', () => {
    const report = runSyntheticStressTest('Available now, 1 cheque only, act now!');
    expect(report.readyForLiveBlast).toBe(false);
    expect(report.failedCount).toBeGreaterThanOrEqual(2);
  });

  it('passes all synthetic personas for a balanced, flexible campaign message', () => {
    const report = runSyntheticStressTest(
      'We have a 3BR in DAMAC Hills 2 with flexible cheque options and strong net yield. Would you like the comps?'
    );
    expect(report.readyForLiveBlast).toBe(true);
    expect(report.passedCount).toBe(report.totalScenarios);
  });
});
