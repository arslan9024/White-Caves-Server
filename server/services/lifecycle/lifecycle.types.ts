/**
 * @file lifecycle.types.ts
 * @description Canonical types for White Caves Root-to-Leaf Connected Lifecycle Architecture.
 */

export type LifecycleStage =
  | 'CREATED'
  | 'VALIDATED'
  | 'ACTIVE'
  | 'PAUSED_BLOCKED'
  | 'COMPLETED'
  | 'ARCHIVED'
  | 'TERMINATED';

export interface LifecycleNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly rootId: string;
  readonly actorId: string;
  readonly stage: LifecycleStage;
  readonly ownScore: number;
}

export interface LifecycleOpResult<T> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export interface LifecycleCascadeResult {
  readonly parentId: string;
  readonly pausedChildIds: readonly string[];
}

export interface LifecycleRollupResult {
  readonly nodeId: string;
  readonly ownScore: number;
  readonly subtreeScore: number;
  readonly combinedScore: number;
}
