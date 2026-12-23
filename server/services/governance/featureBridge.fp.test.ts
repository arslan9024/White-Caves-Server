import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildZoeFeatureTicket,
  routeBottleneckToAegisDirector,
  validateFeatureTicketInput,
  validateFeatureTicketStatusInput,
} from './featureBridge.fp.js';
import {
  appendFeatureBridgeTicket,
  updateFeatureBridgeTicketStatus,
} from './featureBridge.service.js';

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

  it('validates and transitions ticket status across QUEUED -> IN_PROGRESS -> SHIPPED', () => {
    expect(validateFeatureTicketStatusInput({ status: 'INVALID' }).ok).toBe(false);
    expect(validateFeatureTicketStatusInput({ status: 'in_progress' })).toEqual({
      ok: true,
      status: 'IN_PROGRESS',
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-bridge-'));
    const queuePath = path.join(tmpDir, 'featureBridgeQueue.jsonl');
    try {
      const created = appendFeatureBridgeTicket(
        {
          submittedByZoeId: 'zoe-01',
          departmentCode: 'DEPT-02',
          bottleneckSummary: 'WhatsApp SIM pairing takes too long',
          revenueImpactAed: 15000,
        },
        '2026-12-20T12:00:00.000Z',
        queuePath,
      );
      const inProgress = updateFeatureBridgeTicketStatus(created.id, 'IN_PROGRESS', queuePath);
      expect(inProgress?.status).toBe('IN_PROGRESS');

      const shipped = updateFeatureBridgeTicketStatus(created.id, 'SHIPPED', queuePath);
      expect(shipped?.status).toBe('SHIPPED');
      expect(updateFeatureBridgeTicketStatus('BRIDGE-MISSING', 'SHIPPED', queuePath)).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
