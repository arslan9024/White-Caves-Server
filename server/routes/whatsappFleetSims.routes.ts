/**
 * whatsappFleetSims.routes.ts — Canonical dynamic SIM add/remove endpoints.
 * POST   /api/whatsapp/fleet/sims
 * DELETE /api/whatsapp/fleet/sims/:phoneDigits
 * AEG-042 (<350 lines) | AEG-043-P (masked phone numbers)
 */

import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import {
  formatPhoneSessionId,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { fleetSimCrudService, type FleetCrudPathOptions } from '../services/whatsapp/fleet/fleetSimCrud.service.js';
import type { FleetSimRole } from '../services/whatsapp/fleet/fleetSimCrud.fp.js';

export interface DiskSimRuntimeRecord {
  phoneDigits: string;
  sessionId: string;
  role: 'master' | 'worker';
  label: string;
  maskedPhone: string;
  status: 'CONNECTING' | 'PAIRING' | 'READY' | 'AUTH_EXPIRED' | 'DISCONNECTED';
  pairingCode?: string | null;
  updatedAt: string;
}

export function createWhatsappFleetSimsRouter(opts?: FleetCrudPathOptions): Router {
  const router = Router();
  const pathOpts: FleetCrudPathOptions = {
    authRoot: opts?.authRoot ?? path.resolve(process.cwd(), process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR),
    backupsRoot: opts?.backupsRoot ?? path.resolve(process.cwd(), process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR),
    configPath: opts?.configPath,
  };

  /**
   * POST /api/whatsapp/fleet/sims
   * Creates canonical `phoneDigits` (`.wwebjs_auth/session-${phoneDigits}`),
   * registers `FleetSimPolicy` (`HUNTER` / `PENDING`), and syncs `PoolAccountConfig`.
   */
  router.post('/', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      phoneNumber?: string;
      role?: string;
      label?: string;
      pacingProfile?: string;
    };

    const mappedRole: FleetSimRole | undefined =
      body.role === 'worker' ? 'hunter' : (body.role as FleetSimRole | undefined);

    const result = await fleetSimCrudService.addSimAsync(
      {
        phoneNumber: String(body.phoneNumber ?? ''),
        role: mappedRole,
        label: body.label !== undefined ? String(body.label) : undefined,
        pacingProfile: body.pacingProfile as FleetSimRole extends never ? never : undefined,
      },
      pathOpts,
    );

    if (!result.ok || !result.data) {
      res.status(result.statusCode).json({
        success: false,
        code: result.code,
        error: result.error,
      });
      return;
    }

    const phoneDigits = normalizePhoneDigits(result.data.phoneNumber) ?? result.data.id;
    const sessionId = formatPhoneSessionId(phoneDigits);
    const maskedPhone = maskMsisdnAeg043p(result.data.phoneNumber);
    const policy = await fleetRolePolicyService.getPolicyBySim(phoneDigits);

    const record: DiskSimRuntimeRecord = {
      phoneDigits,
      sessionId,
      role: body.role === 'master' ? 'master' : 'worker',
      label: result.data.displayName,
      maskedPhone,
      status: 'PAIRING',
      pairingCode: null,
      updatedAt: new Date().toISOString(),
    };
    res.status(201).json({
      success: true,
      data: {
        phoneDigits,
        sessionId,
        role: record.role,
        roleTier: policy?.roleTier ?? 'HUNTER',
        approvalStatus: policy?.approvalStatus ?? 'PENDING',
        label: record.label,
        maskedMsisdn: maskedPhone,
        maskedPhone,
        status: record.status,
        method: 'code',
      },
    });
  });

  /**
   * DELETE /api/whatsapp/fleet/sims/:phoneDigits
   * Rejects Sovereign Master (403) and `UNDER_REVIEW` (409), archives snapshot,
   * cleans `.wwebjs_auth/session-${phoneDigits}`, removes policy + `PoolAccountConfig`, and emits update.
   */
  router.delete('/:phoneDigits', async (req: Request, res: Response) => {
    const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
    if (!rawPhoneDigits) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits' });
      return;
    }

    const result = await fleetSimCrudService.deleteSim(rawPhoneDigits, pathOpts);
    if (!result.ok || !result.data) {
      res.status(result.statusCode).json({
        success: false,
        code: result.code,
        error: result.error,
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        phoneDigits: result.data.phoneDigits,
        maskedPhone: result.data.maskedPhone,
        archived: result.data.archived,
        removed: true,
      },
    });
  });

  return router;
}

const defaultRouter = createWhatsappFleetSimsRouter();
export default defaultRouter;
