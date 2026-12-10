/**
 * syntheticStressTester.fp.ts
 * White Caves Real Estate LLC — AI Nina Synthetic Scenario Stress-Tester (AEG-042)
 *
 * Generates edge-case buyer/tenant personas to test and refine campaign runners
 * before launching live blasts.
 */

import { SYNTHETIC_PERSONAS, type SyntheticPersonaId } from './privacyTraining.constants.js';

export interface StressTestFinding {
  personaId: SyntheticPersonaId;
  passed: boolean;
  reason: string;
}

export interface StressTestReport {
  totalScenarios: number;
  passedCount: number;
  failedCount: number;
  readyForLiveBlast: boolean;
  findings: StressTestFinding[];
}

/**
 * Pure FP stress-tester: evaluates a proposed campaign message against
 * all synthetic edge-case personas.
 */
export function runSyntheticStressTest(proposedMessage: string): StressTestReport {
  const findings: StressTestFinding[] = SYNTHETIC_PERSONAS.map((persona) => {
    const triggeredFailure = persona.failureTrigger.test(proposedMessage);
    return {
      personaId: persona.id,
      passed: !triggeredFailure,
      reason: triggeredFailure
        ? `Message triggered friction with ${persona.id} (${persona.archetype}).`
        : `Passed ${persona.id} resilience check.`,
    };
  });

  const passedCount = findings.filter((f) => f.passed).length;
  const failedCount = findings.length - passedCount;

  return {
    totalScenarios: findings.length,
    passedCount,
    failedCount,
    readyForLiveBlast: failedCount === 0,
    findings,
  };
}
