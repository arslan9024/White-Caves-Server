import { describe, expect, it } from 'vitest';
import {
  buildZoeFeatureTicket,
  routeBottleneckToAegisDirector,
  validateFeatureTicketInput,
} from './featureBridge.fp.js';

describe('featureBridge.fp (AEG-112)', () => {
  it('routes domain keywords to the accountable AEGIS Director', () => {
    expect(routeBottleneckToAegisDirector('WhatsApp pairing timeout on API')).toBe('aegis-dir-07');
    expect(routeBottleneckToAegisDirector('Inbox3 dashboard drawer RTL glitch')).toBe('aegis-dir-08');
    expect(routeBottleneckToAegisDirector('RBAC auth leak check')).toBe('aegis-dir-04');
    expect(routeBottleneckToAegisDirector('General sprint coordination')).toBe('aegis-dir-01');
  });

  it('validates ticket payloads and rejects short summaries', () => {
    const invalid = validateFeatureTicketInput({
      submittedByZoeId: 'zoe-01',
      departmentCode: 'DEPT-01',
      bottleneckSummary: 'short',
      revenueImpactAed: 1000,
    });
    expect(invalid.ok).toBe(false);

    const valid = validateFeatureTicketInput({
      submittedByZoeId: 'zoe-01',
      departmentCode: 'dept-02',
      bottleneckSummary: 'WhatsApp SIM pairing takes too long for agents',
      revenueImpactAed: 25000,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      const ticket = buildZoeFeatureTicket(valid.data, '2026-12-20T11:00:00.000Z');
      expect(ticket.departmentCode).toBe('DEPT-02');
      expect(ticket.targetAegisDirectorId).toBe('aegis-dir-07');
      expect(ticket.status).toBe('QUEUED');
    }
  });
});
