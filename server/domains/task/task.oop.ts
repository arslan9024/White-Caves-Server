// server/domains/task/task.oop.ts (< 350 lines | AEG-042 & AEG-046)
export interface DagTask {
  readonly id: string;
  readonly title: string;
  readonly priority: number; // higher = more urgent
  readonly dependencies: readonly string[];
}

export class TaskDagScheduler {
  private readonly tasks = new Map<string, DagTask>();

  public addTask(task: DagTask): void {
    this.tasks.set(task.id, Object.freeze({ ...task, dependencies: [...task.dependencies] }));
  }

  /** Topological sort with cycle detection and priority ordering (Kahn's algorithm). */
  public schedule(): readonly DagTask[] {
    const inDegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();

    for (const [id] of this.tasks) {
      inDegree.set(id, 0);
      dependents.set(id, []);
    }

    for (const [id, task] of this.tasks) {
      for (const depId of task.dependencies) {
        if (!this.tasks.has(depId)) {
          throw new Error(`TASK_DAG_ERR:MISSING_DEPENDENCY_${depId}_FOR_${id}`);
        }
        inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
        dependents.get(depId)!.push(id);
      }
    }

    const ready: DagTask[] = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) ready.push(this.tasks.get(id)!);
    }

    const ordered: DagTask[] = [];
    while (ready.length > 0) {
      ready.sort((a, b) => b.priority - a.priority);
      const current = ready.shift()!;
      ordered.push(current);

      for (const nextId of dependents.get(current.id) ?? []) {
        const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
        inDegree.set(nextId, nextDeg);
        if (nextDeg === 0) ready.push(this.tasks.get(nextId)!);
      }
    }

    if (ordered.length !== this.tasks.size) {
      throw new Error('TASK_DAG_ERR:CYCLE_DETECTED');
    }

    return Object.freeze(ordered);
  }
}
