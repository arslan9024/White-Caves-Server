// src/aicc-sanctum/council/aurora/aurora.oop.ts (< 350 lines | AEG-042)
import { ERR_CODES } from './aurora.constants';
import { validateExecutionGate, validateProofComplexity } from './aurora.fp';
import type {
  AuroraCommand,
  AuroraReasoningStep,
  AuroraSnapshot,
  EulerBenchmarkMetrics,
} from './aurora.types';
import { runAuroraEulerGate } from './aurora.bench';

export class AuroraReasoningEngine {
  private state: AuroraSnapshot;
  private readonly mementos: AuroraSnapshot[] = [];

  constructor() {
    this.state = Object.freeze({
      status: 'IDLE',
      activeProof: null,
      lastElapsedMs: 0,
      solvedCount: 0,
    });
  }

  public get snapshot(): Readonly<AuroraSnapshot> {
    return this.state;
  }

  public dispatch(cmd: AuroraCommand): Readonly<AuroraSnapshot> {
    this.mementos.push(this.state);

    switch (cmd.type) {
      case 'SUBMIT_PROOF': {
        const check = validateProofComplexity(cmd.proof, 1_000_000);
        if (!check.ok) throw new Error(check.code);
        this.state = Object.freeze({ ...this.state, status: 'PROOF_VERIFIED', activeProof: cmd.proof });
        return this.state;
      }
      case 'EXECUTE_KERNEL': {
        if (!this.state.activeProof) throw new Error(ERR_CODES.NO_PROOF);
        const gate = validateExecutionGate(cmd.elapsedMs);
        if (!gate.ok) throw new Error(gate.code);
        this.state = Object.freeze({
          ...this.state,
          status: 'SOLVED',
          lastElapsedMs: cmd.elapsedMs,
          solvedCount: this.state.solvedCount + 1,
        });
        return this.state;
      }
      case 'REJECT_COMPLEXITY': {
        this.state = Object.freeze({ ...this.state, status: 'HALTED' });
        return this.state;
      }
    }
  }

  public rollback(): Readonly<AuroraSnapshot> {
    const previous = this.mementos.pop();
    if (previous) this.state = previous;
    return this.state;
  }
}

export class AuroraCouncilAggregate {
  private readonly steps: AuroraReasoningStep[] = [];
  private lastBenchmark: EulerBenchmarkMetrics | null = null;

  public recordReasoningStep(step: AuroraReasoningStep): void {
    this.steps.push(Object.freeze({ ...step }));
  }

  public executeComplexityGate(): EulerBenchmarkMetrics {
    this.lastBenchmark = runAuroraEulerGate();
    return this.lastBenchmark;
  }

  public get snapshot() {
    return Object.freeze({
      steps: Object.freeze([...this.steps]),
      lastBenchmark: this.lastBenchmark,
    });
  }
}
