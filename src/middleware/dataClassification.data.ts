import type { ServerDataClassification } from './dataClassification.js';

export interface DataClassificationRule {
  readonly sequenceIndex: string;
  readonly routePrefix: string;
  readonly methods: readonly string[];
  readonly classification: ServerDataClassification;
}

export const DEFAULT_UNREGISTERED_CLASSIFICATION: ServerDataClassification = 'INTERNAL';

/**
 * 1. Centralized SSOT matrix mapping API route prefixes to 3-tier classification.
 * Ordered from most-specific to general; unregistered /api/* routes fail closed to INTERNAL.
 */
export const DATA_CLASSIFICATION_MATRIX: readonly DataClassificationRule[] = [
  { sequenceIndex: '1.1', routePrefix: '/api/health', methods: ['GET'], classification: 'PUBLIC' },
  { sequenceIndex: '1.2', routePrefix: '/api/aegis/health', methods: ['GET'], classification: 'PUBLIC' },
  { sequenceIndex: '1.2.1', routePrefix: '/api/services', methods: ['GET'], classification: 'PUBLIC' },
  { sequenceIndex: '1.3', routePrefix: '/api/admin/role-requests', methods: ['*'], classification: 'CONFIDENTIAL' },
  { sequenceIndex: '1.4', routePrefix: '/api/sanctum', methods: ['*'], classification: 'CONFIDENTIAL' },
  { sequenceIndex: '1.5', routePrefix: '/api/finance', methods: ['*'], classification: 'CONFIDENTIAL' },
  { sequenceIndex: '1.6', routePrefix: '/api/hr-offers', methods: ['*'], classification: 'CONFIDENTIAL' },
  { sequenceIndex: '1.7', routePrefix: '/api/lead-dedupe', methods: ['*'], classification: 'CONFIDENTIAL' },
  { sequenceIndex: '1.8', routePrefix: '/api/secondary-sales', methods: ['*'], classification: 'INTERNAL' },
];
