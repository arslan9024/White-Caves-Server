import { describe, it, expect } from 'vitest';
import { validateSupervisorChain } from './supervisorChainValidator.fp.js';

describe('supervisorChainValidator.fp — Top-to-Bottom AI Supervisor Chain', () => {
  it('validates complete MD-01 -> AI Zoe -> Director -> Manager -> AM -> Supervisor chain', () => {
    expect(
      validateSupervisorChain({
        md: 'MD-01',
        coo: 'AI Zoe (COO)',
        directorId: 'DIR-08',
        managerId: 'MGR-08-1',
        assistantManagerId: 'AMGR-08-1-01',
        supervisorId: 'SUP-08-1-01-1',
      }),
    ).toEqual({ valid: true, missing: [] });

    expect(validateSupervisorChain({ md: 'MD-01' }).missing).toContain('supervisorId');
  });
});
