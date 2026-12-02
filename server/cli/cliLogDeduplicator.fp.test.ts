import { describe, expect, it } from 'vitest';
import {
  appendDeduplicatedLog,
  formatDeduplicatedReport,
  maskSensitiveMetadata,
  maskSensitiveText,
} from './cliLogDeduplicator.fp.js';
import { CampaignTelemetryCollector } from '../services/whatsapp/campaignTelemetryCollector.service.js';

describe('cliLogDeduplicator.fp', () => {
  it('deduplicates repeated logs and preserves full unclipped stack traces', () => {
    const stack = 'Error: Boom\n    at send (a.ts:10:5)\n    at run (b.ts:20:3)\n    at main (c.ts:30:1)';
    let entries = appendDeduplicatedLog([], {
      channel: 'DH2 Part 1',
      level: 'ERROR',
      errorCode: 'E_SEND',
      message: 'Failed send to +971501234567',
      stack,
    });
    entries = appendDeduplicatedLog(entries, {
      channel: 'DH2 Part 1',
      level: 'ERROR',
      errorCode: 'E_SEND',
      message: 'Failed send to +971509876543',
      stack,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].count).toBe(2);
    expect(entries[0].fullStack).toContain('at main (c.ts:30:1)');
    expect(entries[0].fullMessage).not.toContain('971509876543');
    expect(entries[0].fullMessage).toContain('***6543');
  });

  it('masks AEG-043-P sensitive fields in text and metadata', () => {
    const maskedText = maskSensitiveText(
      'doorNumber=12B plotNumber=445 sdNumber=SD99 municipalityNo=MUN1 dewaPremiseNo=DEWA88 +971505760056'
    );
    expect(maskedText).toContain('doorNumber=***MASKED***');
    expect(maskedText).toContain('plotNumber=***MASKED***');
    expect(maskedText).toContain('sdNumber=***MASKED***');
    expect(maskedText).toContain('municipalityNo=***MASKED***');
    expect(maskedText).toContain('dewaPremiseNo=***MASKED***');
    expect(maskedText).toContain('***0056');

    const maskedMeta = maskSensitiveMetadata({
      doorNumber: '12B',
      recipientPhone: '+971501112222',
      cluster: 'Amargo',
    });
    expect(maskedMeta).toEqual({
      doorNumber: '***MASKED***',
      recipientPhone: '***2222',
      cluster: 'Amargo',
    });

    const report = formatDeduplicatedReport(
      appendDeduplicatedLog([], { channel: 'CLI', level: 'INFO', message: 'Ready' })
    );
    expect(report).toContain('[x1]');
  });

  it('tracks Part 1 and Part 6 telemetry in CampaignTelemetryCollector', () => {
    const collector = new CampaignTelemetryCollector();
    collector.setWhatsappConnected(true);
    collector.updatePart('camp-damac-hills-2', { status: 'RUNNING', total: 10, queued: 10 });
    collector.recordSend('camp-damac-hills-2', 35);
    collector.recordFailure('camp-damac-hills-2-part6', 'Invalid JID', true);

    const snap = collector.getSnapshot();
    expect(snap.whatsappConnected).toBe(true);
    expect(snap.parts.part1.sent).toBe(1);
    expect(snap.parts.part1.queued).toBe(9);
    expect(snap.parts.part6.skippedInvalidJid).toBe(1);
  });
});
