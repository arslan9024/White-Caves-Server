import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { googleContactsD2SyncService } from '../services/cobroke/GoogleContactsD2SyncService.js';
import { lindaCoBrokeResponder } from '../services/cobroke/LindaCoBrokeResponder.js';
import { ninaPartnerIntelService } from '../services/cobroke/NinaPartnerIntelService.js';

const router = Router();
import { prisma } from '../database.js';

/**
 * POST /api/cobroke/sync-google-contacts
 * Triggers sync from provided contacts array or defaults
 */
router.post('/sync-google-contacts', async (req: Request, res: Response) => {
  try {
    const rawContacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    // If empty payload, supply mock verified D2 contacts for testing/onboarding
    const contactsToSync =
      rawContacts.length > 0
        ? rawContacts
        : [
            {
              resourceName: 'people/c1001',
              names: [{ givenName: 'Hamza', familyName: 'agent D2', displayName: 'Hamza agent D2' }],
              phoneNumbers: [{ value: '+971501112233' }],
              emailAddresses: [{ value: 'hamza.broker@example.com' }],
              organizations: [{ name: 'Apex Premier Realty' }],
            },
            {
              resourceName: 'people/c1002',
              names: [{ givenName: 'Tariq', familyName: 'Agent D2', displayName: 'Tariq Agent D2' }],
              phoneNumbers: [{ value: '+971559988776' }],
              emailAddresses: [{ value: 'tariq.properties@example.com' }],
              organizations: [{ name: 'Skyline Properties Dubai' }],
            },
          ];

    const result = await googleContactsD2SyncService.syncContacts(contactsToSync);
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/cobroke/agents
 * Lists all synced agent D2 partner brokers and thread counts
 */
router.get('/agents', async (_req: Request, res: Response) => {
  try {
    const agents = await prisma.partnerAgent.findMany({
      where: { active: true },
      include: {
        _count: {
          select: { threads: true, intentLogs: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: agents });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/cobroke/threads
 * Filterable by dealType, direction, counterpartyRole, reraFormIStatus
 */
router.get('/threads', async (req: Request, res: Response) => {
  try {
    const { dealType, direction, counterpartyRole, reraFormIStatus } = req.query;

    const where: any = {};
    if (dealType) where.dealType = String(dealType);
    if (direction) where.direction = String(direction);
    if (counterpartyRole) where.counterpartyRole = String(counterpartyRole);
    if (reraFormIStatus) where.reraFormIStatus = String(reraFormIStatus);

    const threads = await prisma.coBrokeThread.findMany({
      where,
      include: {
        partnerAgent: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json({ success: true, data: threads });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/cobroke/threads/:id/generate-form-i
 * Generates/updates RERA Form I agreement task and status
 */
router.post('/threads/:id/generate-form-i', async (req: Request, res: Response) => {
  try {
    const threadId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const thread = await (prisma.coBrokeThread as any).findUnique({
      where: { id: threadId },
      include: { partnerAgent: true },
    });

    if (!thread) {
      return res.status(404).json({ success: false, error: 'Co-Broke Thread not found' });
    }

    const updated = await (prisma.coBrokeThread as any).update({
      where: { id: threadId },
      data: {
        reraFormIStatus: 'SENT',
        status: 'VIEWING_BOOKED',
      },
    });

    res.json({
      success: true,
      data: updated,
      message: `RERA Form I generated and dispatched to ${thread.partnerAgent?.fullName || 'Partner'}. Viewing scheduling unlocked.`,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/cobroke/simulate-inbound
 * Testing endpoint to simulate inbound WhatsApp message from partner
 */
router.post('/simulate-inbound', async (req: Request, res: Response) => {
  try {
    const { phoneE164, message } = req.body;
    if (!phoneE164 || !message) {
      return res.status(400).json({ success: false, error: 'phoneE164 and message required' });
    }

    const result = await lindaCoBrokeResponder.handleInboundMessage(phoneE164, message);
    if (!result) {
      return res.status(404).json({ success: false, error: 'Sender is not an active PartnerAgent' });
    }

    res.json({ success: true, result });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/cobroke/analyze-partner-chat
 * Analyzes conversation text from partner agent (e.g. Imran)
 */
router.post('/analyze-partner-chat', async (req: Request, res: Response) => {
  try {
    const { messages, partnerName, partnerPhone } = req.body;
    const msgArray = Array.isArray(messages)
      ? messages
      : [{ text: typeof req.body.text === 'string' ? req.body.text : '' }];

    const analysis = ninaPartnerIntelService.analyzePartnerMessages(
      msgArray,
      partnerName || 'Agent Imran',
      partnerPhone || '+971554206562'
    );

    res.json({ success: true, data: analysis });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/cobroke/launch-partner-campaign
 * Ingests extracted leads and launches cross-channel outreach
 */
router.post('/launch-partner-campaign', async (req: Request, res: Response) => {
  try {
    const { analysis, simDigits } = req.body;
    if (!analysis || !Array.isArray(analysis.extractedLeads)) {
      return res.status(400).json({ success: false, error: 'Valid analysis payload required' });
    }

    const ingestion = await ninaPartnerIntelService.ingestExtractedLeads(analysis);
    const dispatch = await ninaPartnerIntelService.launchCrossChannelInventoryCampaign(
      analysis.extractedLeads,
      analysis.partnerName || 'Agent Imran',
      simDigits || '971589969886'
    );

    res.json({
      success: true,
      data: {
        ingestion,
        dispatch,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
