import { describe, expect, it } from 'vitest';
import {
  evaluateExperiencedProbationGate,
  evaluateFresherTrainingGate,
  getCandidateTrackGateLabel,
} from './candidateTrackGate.fp.js';

describe('candidateTrackGate.fp', () => {
  it('passes EXPERIENCED candidate when >= required deals closed in probation', () => {
    const res = evaluateExperiencedProbationGate({
      dealsClosedInProbation: 1,
      requiredDeals: 1,
      probationEndsAtIso: '2027-06-01T00:00:00.000Z',
      nowIso: '2027-05-01T00:00:00.000Z',
    });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('PROBATION_PASSED');
    expect(res.data?.cleared).toBe(true);
  });

  it('fails EXPERIENCED candidate when 0 deals closed and probation ended', () => {
    const res = evaluateExperiencedProbationGate({
      dealsClosedInProbation: 0,
      requiredDeals: 1,
      probationEndsAtIso: '2027-06-01T00:00:00.000Z',
      nowIso: '2027-06-02T00:00:00.000Z',
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('PROBATION_FAILED_ZERO_DEALS');
    expect(res.data?.cleared).toBe(false);
  });

  it('blocks FRESHER candidate until mandatory training modules are completed', () => {
    const inProgress = evaluateFresherTrainingGate({
      completedModules: 2,
      totalRequiredModules: 5,
    });
    expect(inProgress.ok).toBe(false);
    expect(inProgress.status).toBe('TRAINING_IN_PROGRESS');

    const completed = evaluateFresherTrainingGate({
      completedModules: 5,
      totalRequiredModules: 5,
    });
    expect(completed.ok).toBe(true);
    expect(completed.status).toBe('TRAINING_COMPLETED');
    expect(completed.data?.cleared).toBe(true);
  });

  it('returns canonical track labels', () => {
    expect(getCandidateTrackGateLabel('EXPERIENCED')).toContain('Deal-Closing Probation Gate');
    expect(getCandidateTrackGateLabel('FRESHER')).toContain('Mandatory Training Gate');
  });
});
