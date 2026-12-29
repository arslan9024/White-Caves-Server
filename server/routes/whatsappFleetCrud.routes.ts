/**
 * whatsappFleetCrud.routes.ts — Create and update routes for WhatsApp SIM Fleet.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import { fleetSimCrudService } from '../services/whatsapp/fleet/fleetSimCrud.service.js';
import { resolveControlMutationProtection, sanitizePoolAccountAeg043p } from './whatsappFleetControl.fp.js';

const router = Router();

/**
 * POST /api/whatsapp/fleet
 * Adds a new fleet SIM slot with E.164 validation, duplicate check, and immediate persistence.
 */
router.post('/', (req: Request, res: Response) => {
  const result = fleetSimCrudService.addSim({
    phoneNumber: String(req.body?.phoneNumber ?? ''),
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(201).json({
    success: true,
    data: result.data ? sanitizePoolAccountAeg043p(result.data) : undefined,
  });
});

/**
 * PATCH /api/whatsapp/fleet/:phoneDigits (and PUT alias)
 * Updates an existing SIM's phoneNumber, label, role, or pacingProfile.
 * Enforces UNDER_REVIEW (409) and SOVEREIGN_MASTER_LOCKED (403) protection.
 */
const handleUpdateSim = async (req: Request, res: Response) => {
  const phoneDigits = String(req.params.phoneDigits ?? '').trim();
  if (!phoneDigits) {
    res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'phoneDigits is required' });
    return;
  }

  const guard = await resolveControlMutationProtection({
    phoneDigits,
    role: req.body?.role,
    phoneNumber: req.body?.phoneNumber,
    confirmPrimaryMasterChange: Boolean(req.body?.confirmPrimaryMasterChange),
  });
  if (!guard.ok) {
    res.status(guard.statusCode).json({
      success: false,
      code: guard.code,
      error: guard.error,
    });
    return;
  }

  const result = await fleetSimCrudService.updateSim(phoneDigits, {
    phoneNumber: req.body?.phoneNumber !== undefined ? String(req.body.phoneNumber) : undefined,
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
    confirmPrimaryMasterChange: Boolean(req.body?.confirmPrimaryMasterChange),
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data ? sanitizePoolAccountAeg043p(result.data) : undefined,
    teardownPerformed: Boolean(result.teardownPerformed),
  });
};

router.patch('/:phoneDigits', handleUpdateSim);
router.put('/:phoneDigits', handleUpdateSim);

export default router;
