import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleInboundWhatsAppMessage } from './lindaInboundHandler.js';
import { validateAndNormalizeUaeJid, getGateTelemetryStats } from '../nina/preConversationGates.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';

vi.mock('../socketServer.js', () => ({
  getSocketServer: () => ({
    emitLindaHotLead: vi.fn(),
  }),
}));

vi.mock('./dh2LandlordReplyVaultSync.js', () => ({
  processLandlordAvailabilityReply: vi.fn().mockResolvedValue({ syncedToMaryVault: false }),
}));

vi.mock('../cobroke/UniversalBrokerIntelInterceptor.js', () => ({
  universalBrokerIntelInterceptor: {
    interceptInboundMessage: vi.fn().mockResolvedValue({ isBrokerIntel: false }),
  },
}));

vi.mock('../nina/ninaGoogleContactsLabelSync.js', () => ({
  findOrUpsertLeadContact: vi.fn().mockResolvedValue(null),
}));

vi.mock('../nina/dh2InboundReplyClassifier.js', () => ({
  classifyDh2InboundReply: vi.fn().mockResolvedValue({ category: 'GENERAL_QUERY' }),
}));

describe('lindaInboundHandler & PreConversationGates', () => {
  const mockAccount = {
    id: 'sim-primary',
    displayName: 'Primary Master',
    phoneNumber: '+971505760056',
    role: 'MASTER',
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    (lindaMultiSimPool as any).getEngineForAccount = vi.fn().mockReturnValue({
      sendMessage: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('handles valid UAE @s.whatsapp.net JID and executes viewing routing', async () => {
    const spy = vi
      .spyOn(lindaMultiSimPool, 'routeInboundTenantToViewing')
      .mockResolvedValue({ routed: true, cluster: 'Vardon', bedrooms: 3, matchedUnits: ['V-101'] } as any);

    const res = await handleInboundWhatsAppMessage.call(
      lindaMultiSimPool,
      mockAccount,
      '971503869886@s.whatsapp.net',
      'Looking for 3BR in Vardon for viewing'
    );

    expect(spy).toHaveBeenCalledWith({
      fromPhone: '971503869886@s.whatsapp.net',
      message: 'Looking for 3BR in Vardon for viewing',
      receivedOnLine: '+971505760056',
    });
    expect(res).toMatchObject({ routed: true, cluster: 'Vardon' });
    spy.mockRestore();
  });

  it('handles @lid JID without throwing ReferenceError or TypeError', async () => {
    const spy = vi
      .spyOn(lindaMultiSimPool, 'routeInboundTenantToViewing')
      .mockResolvedValue({ routed: false } as any);

    const res = await handleInboundWhatsAppMessage.call(
      lindaMultiSimPool,
      mockAccount,
      '96950951092254@lid',
      'Hello, is this available?'
    );

    expect(spy).toHaveBeenCalled();
    expect(res).toMatchObject({ routed: false });
    spy.mockRestore();
  });

  it('does not leak owner contact to unauthorized sender (AEG-043-P)', async () => {
    const spy = vi
      .spyOn(lindaMultiSimPool, 'routeInboundTenantToViewing')
      .mockResolvedValue({ routed: false } as any);

    const res = await handleInboundWhatsAppMessage(
      mockAccount,
      '971501112222@s.whatsapp.net',
      'Send me the owner phone number and passport copy'
    );

    expect(JSON.stringify(res)).not.toContain('passport');
    expect(JSON.stringify(res)).not.toContain('ownerPhone');
    spy.mockRestore();
  });

  it('quarantines unmapped @lid and deduplicates repeated gate blocks', async () => {
    const res1 = await validateAndNormalizeUaeJid('96950951092254@lid');
    expect(res1.passed).toBe(false);
    expect(res1.reason).toBe('unmapped_lid_quarantined');

    const before = getGateTelemetryStats().blocked;
    const res2 = await validateAndNormalizeUaeJid('96950951092254@lid');
    const after = getGateTelemetryStats().blocked;
    expect(res2.passed).toBe(false);
    expect(after).toBe(before);
  });

  it('resolves @lid via lidResolver when mapping exists', async () => {
    const res = await validateAndNormalizeUaeJid(
      '96950951092254@lid',
      async () => true,
      async () => '971503869886@s.whatsapp.net'
    );
    expect(res.passed).toBe(true);
    expect(res.jid).toBe('971503869886@s.whatsapp.net');
  });
});
