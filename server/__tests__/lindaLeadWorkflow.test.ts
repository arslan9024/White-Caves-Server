import { describe, expect, it, vi } from 'vitest';
import {
  buildLindaBrochureMedia,
  buildLindaQualificationPoll,
  buildLindaViewingPin,
} from '../services/whatsapp/workflows/lindaInteractivePayloads.fp.js';
import { LindaLeadWorkflowService } from '../services/whatsapp/workflows/lindaLeadWorkflow.service.js';
import { WhatsAppSafeGateway } from '../services/whatsapp/gateway/WhatsAppSafeGateway.js';

describe('Linda Interactive Payloads (AEG-043-P)', () => {
  it('builds a sanitized qualification Poll and validates options', () => {
    const poll = buildLindaQualificationPoll({
      question: 'Looking to Buy or Rent near doorNumber 402?',
      options: ['Buy', 'Rent'],
      allowMultipleAnswers: false,
    });

    expect(poll.kind).toBe('Poll');
    expect(poll.pollName).toContain('[REDACTED]');
    expect(poll.pollName).not.toContain('402');
    expect(poll.options.allowMultipleAnswers).toBe(false);
  });

  it('strips plotNumber, sdNumber, municipalityNo, dewaPremiseNo, and landlord contact from Location', () => {
    const pin = buildLindaViewingPin({
      latitude: 25.0657,
      longitude: 55.1713,
      communityLabel: 'DAMAC Hills 2 — Claret Cluster',
      meetingPointAddress:
        'Gatehouse, plotNumber 118, sdNumber 44, municipalityNo 9921, dewaPremiseNo 88321, landlord: +971501234567',
    });

    expect(pin.kind).toBe('Location');
    expect(pin.description).toContain('DAMAC Hills 2 — Claret Cluster');
    expect(pin.description).not.toContain('118');
    expect(pin.description).not.toContain('88321');
    expect(pin.description).not.toContain('+971501234567');
  });

  it('validates MIME/base64 and redacts sensitive fields in MessageMedia captions', () => {
    const media = buildLindaBrochureMedia({
      mimeType: 'application/pdf',
      base64Data: 'JVBERi0xLjQK',
      filename: 'claret-floorplan.pdf',
      caption: '3BR Townhouse | doorNumber 12 | landlord email owner@example.com',
    });

    expect(media.kind).toBe('MessageMedia');
    expect(media.mimetype).toBe('application/pdf');
    expect(media.caption).not.toContain('owner@example.com');
    expect(media.caption).not.toContain('12');

    expect(() =>
      buildLindaBrochureMedia({
        mimeType: 'application/x-msdownload',
        base64Data: 'AAAA',
      }),
    ).toThrow('Unsupported brochure MIME type');
  });
});

describe('LindaLeadWorkflowService (Phase 2)', () => {
  it('dispatches sendPoll, sendLocation, and sendMedia through WhatsAppSafeGateway', async () => {
    const gateway = new WhatsAppSafeGateway();
    const spy = vi.spyOn(gateway, 'sendGuardedPayload');
    const sendMessage = vi.fn(async () => ({ id: 'msg-ok' }));
    const service = new LindaLeadWorkflowService(gateway);

    const pollRes = await service.sendPoll({ sendMessage }, '+971501234567', {
      question: 'Preferred viewing slot?',
      options: ['Morning', 'Afternoon'],
    });
    expect(pollRes.ok).toBe(true);
    expect(pollRes.maskedPhone).toBe('***4567');

    const locRes = await service.sendLocation({ sendMessage }, '+971501234567', {
      latitude: 25.0657,
      longitude: 55.1713,
      communityLabel: 'DAMAC Hills 2',
    });
    expect(locRes.ok).toBe(true);

    const mediaRes = await service.sendMedia({ sendMessage }, '+971501234567', {
      mimeType: 'image/png',
      base64Data: 'iVBORw0KGgo=',
      caption: 'Community Brochure',
    });
    expect(mediaRes.ok).toBe(true);

    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy).toHaveBeenNthCalledWith(1, { sendMessage }, 'Poll', '971501234567@c.us', expect.any(Object));
    expect(spy).toHaveBeenNthCalledWith(2, { sendMessage }, 'Location', '971501234567@c.us', expect.any(Object));
    expect(spy).toHaveBeenNthCalledWith(
      3,
      { sendMessage },
      'MessageMedia',
      '971501234567@c.us',
      expect.any(Object),
      { caption: 'Community Brochure' },
    );
  });
});
