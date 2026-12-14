import { describe, it, expect } from 'vitest';
import { TaskDagScheduler } from './task.oop';

describe('TaskDagScheduler', () => {
  it('schedules tasks respecting dependencies and priority', () => {
    const dag = new TaskDagScheduler();
    dag.addTask({ id: 'A', title: 'Form A', priority: 10, dependencies: [] });
    dag.addTask({ id: 'B', title: 'Form B', priority: 5, dependencies: ['A'] });
    dag.addTask({ id: 'C', title: 'Form F', priority: 1, dependencies: ['A', 'B'] });

    const order = dag.schedule().map((t) => t.id);
    expect(order).toEqual(['A', 'B', 'C']);
  });

  it('detects cycles and throws TASK_DAG_ERR:CYCLE_DETECTED', () => {
    const dag = new TaskDagScheduler();
    dag.addTask({ id: 'A', title: 'A', priority: 1, dependencies: ['B'] });
    dag.addTask({ id: 'B', title: 'B', priority: 1, dependencies: ['A'] });

    expect(() => dag.schedule()).toThrow(/CYCLE_DETECTED/);
  });
});
