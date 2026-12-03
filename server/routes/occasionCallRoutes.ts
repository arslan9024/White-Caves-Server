import { Router, type Request, type Response } from 'express';
import {
  forwardWhatsappRejectionToCallSection,
  listOccasionCallQueue,
  recordSecondConsentForCall,
  type CallConsentDecision,
} from '../services/nina/occasionCallConsentService.js';

const router = Router();

/**
 * GET /api/calls/occasion-queue
 * Lists all Level-1 WhatsApp DNC owners forwarded to the MD Personal Occasion Call Section.
 */
router.get('/occasion-queue', async (_req: Request, res: Response) => {
  try {
    const data = await listOccasionCallQueue();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load occasion call queue',
    });
  }
});

/**
 * POST /api/calls/occasion-queue/forward
 * Manually forwards a Level-1 WhatsApp rejection lead to the Personal Occasion Call Section.
 */
router.post('/occasion-queue/forward', async (req: Request, res: Response) => {
  try {
    const { phone, ownerName, cluster, reason, nextOccasionTarget } = req.body || {};
    if (!phone) {
      res.status(400).json({ success: false, error: 'phone is required' });
      return;
    }
    const result = await forwardWhatsappRejectionToCallSection({
      phone: String(phone),
      ownerName: ownerName ? String(ownerName) : undefined,
      cluster: cluster ? String(cluster) : undefined,
      reason: reason ? String(reason) : undefined,
      nextOccasionTarget: nextOccasionTarget ? String(nextOccasionTarget) : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to forward lead to call section',
    });
  }
});

/**
 * PATCH /api/calls/occasion-queue/:phone/consent
 * Records Arslan's Second Consent (Phone Call) decision: GRANTED | CALLBACK_LATER | REJECTED (Level 2 Full DNC).
 */
router.patch('/occasion-queue/:phone/consent', async (req: Request, res: Response) => {
  try {
    const phone = decodeURIComponent(String(req.params.phone || ''));
    const { callConsent, notes, nextOccasionTarget, reEnableWhatsapp } = req.body || {};
    const valid: Array<Exclude<CallConsentDecision, 'PENDING'>> = ['GRANTED', 'CALLBACK_LATER', 'REJECTED'];

    if (!valid.includes(callConsent)) {
      res.status(400).json({
        success: false,
        error: 'callConsent must be one of GRANTED | CALLBACK_LATER | REJECTED',
      });
      return;
    }

    const updated = await recordSecondConsentForCall({
      phone,
      callConsent,
      notes: notes ? String(notes) : undefined,
      nextOccasionTarget: nextOccasionTarget ? String(nextOccasionTarget) : undefined,
      reEnableWhatsapp: Boolean(reEnableWhatsapp),
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save second consent for call',
    });
  }
});

export default router;
