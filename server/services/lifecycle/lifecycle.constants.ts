/**
 * @file lifecycle.constants.ts
 * @description Canonical transition table and 30/70 rollup weights for Root-to-Leaf lifecycle governance.
 */

import type { LifecycleStage } from './lifecycle.types.js';

export const ALLOWED_LIFECYCLE_TRANSITIONS: Record<LifecycleStage, readonly LifecycleStage[]> = {
  CREATED: ['VALIDATED', 'PAUSED_BLOCKED', 'TERMINATED'],
  VALIDATED: ['ACTIVE', 'PAUSED_BLOCKED', 'TERMINATED'],
  ACTIVE: ['PAUSED_BLOCKED', 'COMPLETED', 'TERMINATED'],
  PAUSED_BLOCKED: ['VALIDATED', 'ACTIVE', 'TERMINATED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: [],
  TERMINATED: ['ARCHIVED'],
};

export const LIFECYCLE_ROLLUP_WEIGHTS = {
  OWN: 0.3,
  SUBTREE: 0.7,
} as const;
