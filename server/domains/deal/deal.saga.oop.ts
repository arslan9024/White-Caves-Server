// server/domains/deal/deal.saga.oop.ts (< 350 lines | GAP-01 Memento Rollback)
export interface SagaStep {
  readonly name: string;
  execute(): Promise<void>;
  compensate(): Promise<void>;
}

export class DealClosingSaga {
  private readonly completedSteps: SagaStep[] = [];

  public async run(steps: readonly SagaStep[]): Promise<void> {
    this.completedSteps.length = 0;
    for (const step of steps) {
      try {
        await step.execute();
        this.completedSteps.push(step);
      } catch (error) {
        await this.rollback();
        throw error;
      }
    }
  }

  private async rollback(): Promise<void> {
    while (this.completedSteps.length > 0) {
      const step = this.completedSteps.pop()!;
      await step.compensate();
    }
  }
}
