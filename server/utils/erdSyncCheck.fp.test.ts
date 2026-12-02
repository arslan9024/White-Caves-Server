import { describe, it, expect } from 'vitest';
import { findUndocumentedModels } from './erdSyncCheck.fp.js';

describe('erdSyncCheck.fp — Aegis-Sterling ERD Sync Check', () => {
  it('detects Prisma models missing from ERD documentation', () => {
    expect(findUndocumentedModels(['Lead', 'Deal', 'NewModel'], 'model Lead {}\nmodel Deal {}')).toEqual([
      'NewModel',
    ]);
  });
});
