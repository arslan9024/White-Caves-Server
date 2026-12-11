import { Router, Request, Response } from 'express';
import { requireRole } from '../middleware/auth.js';
import { whatsappPairingService } from '../services/linda/whatsappPairing.service.js';
import { classifyPairingError } from '../services/linda/pairingTeardown.fp.js';

const router = Router();

/**
 * POST /api/linda/pool/:phone/qr-refresh
 * Tears down any prior pairing/QR session and starts a fresh QR handshake.
 */
router.post('/pool/:phone/qr-refresh', requireRole('owner', 'admin'), async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const data = await whatsappPairingService.startFreshQrSession(phone);
    res.json({ success: true, data });
  } catch (err) {
    const classified = classifyPairingError(err);
    res.status(classified.status).json({
      success: false,
      code: classified.code,
      fallbackToQr: classified.fallbackToQr,
      error: err instanceof Error ? err.message : 'Failed to refresh QR session',
    });
  }
});

/**
 * POST /api/linda/pool/:phone/pair-code
 * Tears down any prior pairing session and requests a fresh 8-digit pairing code.
 */
router.post('/pool/:phone/pair-code', requireRole('owner', 'admin'), async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const data = await whatsappPairingService.requestFreshPairingCode(phone);
    res.json({ success: true, data });
  } catch (err) {
    const classified = classifyPairingError(err);
    res.status(classified.status).json({
      success: false,
      code: classified.code,
      fallbackToQr: classified.fallbackToQr,
      error: err instanceof Error ? err.message : 'Failed to generate pairing code',
    });
  }
});

/**
 * POST /api/linda/pool/:phone/pair-cancel
 * Cancels any active pairing/QR session and cleans up Chromium lockfiles.
 */
router.post('/pool/:phone/pair-cancel', requireRole('owner', 'admin'), async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    await whatsappPairingService.teardownPreviousPairing(phone);
    res.json({ success: true, data: { phone, cancelled: true } });
  } catch (err) {
    const classified = classifyPairingError(err);
    res.status(classified.status).json({
      success: false,
      code: classified.code,
      error: err instanceof Error ? err.message : 'Failed to cancel pairing session',
    });
  }
});

export default router;
