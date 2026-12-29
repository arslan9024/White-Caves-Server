/**
 * whatsappFleetRoles.routes.ts — REST API router for WhatsApp Fleet Roles,
 * 8-switch Nina permissions, and custom Role Presets.
 * AEG-042 (<350 lines) | AEG-043-P (Masked MSISDNs) | AEG-051 (INTERNAL + RBAC)
 */

import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { CLASSIFICATION_HEADER } from '../middleware/classificationGuard.js';
import { requireRole } from '../middleware/rbac.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { fleetStateBroadcaster } from '../services/whatsapp/fleetStateBroadcaster.service.js';
import type {
  FleetPresetCreateInput,
  FleetRoleMutationInput,
  FleetSimRoleDTO,
  WhatsAppFleetRolePresetDTO,
} from '../services/whatsapp/fleet/fleetRoles.types.js';
import type { FleetRolePolicyMutationResult } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import {
  buildFleetRolesOverviewPayload,
  parseCreateFleetRolePresetBody,
  parseFleetPhoneDigitsParam,
  parsePatchFleetSimRoleBody,
  parsePresetIdParam,
  resolveActorUserId,
} from './whatsappFleetRoles.fp.js';

export interface FleetRolesPolicyPort {
  listSimRoles(): Promise<FleetSimRoleDTO[]>;
  listPresets(): Promise<WhatsAppFleetRolePresetDTO[]>;
  updateSimRole(
    phoneDigits: string,
    patch: FleetRoleMutationInput,
    actorUserId?: string,
  ): Promise<FleetRolePolicyMutationResult<FleetSimRoleDTO>>;
  createPreset(
    input: FleetPresetCreateInput,
    actorUserId?: string,
  ): Promise<FleetRolePolicyMutationResult<WhatsAppFleetRolePresetDTO>>;
  deletePreset(presetId: string): Promise<FleetRolePolicyMutationResult<{ id: string }>>;
}

export interface FleetRolesBroadcasterPort {
  emitFleetRoleUpdate(role: FleetSimRoleDTO): unknown;
  emitFleetRolesPresetsUpdate(presets: WhatsAppFleetRolePresetDTO[]): unknown;
}

export interface FleetSnapshotBroadcasterPort {
  broadcastSnapshot(reason?: string): unknown;
}

export interface WhatsAppFleetRolesRouterDeps {
  readonly policyService?: FleetRolesPolicyPort;
  readonly telemetryBroadcaster?: FleetRolesBroadcasterPort;
  readonly stateBroadcaster?: FleetSnapshotBroadcasterPort;
}

function setInternalClassificationHeader(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(CLASSIFICATION_HEADER, 'INTERNAL');
  next();
}

export function createWhatsAppFleetRolesRouter(
  deps: WhatsAppFleetRolesRouterDeps = {},
): Router {
  const policyService = deps.policyService ?? fleetRolePolicyService;
  const telemetryBroadcaster = deps.telemetryBroadcaster ?? fleetTelemetryBroadcaster;
  const stateBroadcaster = deps.stateBroadcaster ?? fleetStateBroadcaster;

  const router = Router();
  router.use(setInternalClassificationHeader);
  router.use(requireRole('owner', 'admin'));

  /**
   * GET /api/whatsapp/fleet/roles
   * Returns AEG-043-P masked SIM role policies, presets, and Nina feature catalog.
   */
  router.get('/roles', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [sims, presets] = await Promise.all([
        policyService.listSimRoles(),
        policyService.listPresets(),
      ]);
      res.status(200).json({
        success: true,
        data: buildFleetRolesOverviewPayload({ sims, presets }),
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/whatsapp/fleet/roles/presets
   * Returns all system and custom WhatsApp fleet role presets.
   */
  router.get('/roles/presets', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const presets = await policyService.listPresets();
      res.status(200).json({
        success: true,
        data: { presets },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/whatsapp/fleet/roles/presets
   * Creates a custom role preset and broadcasts `whatsapp:fleet:roles:presets:update`.
   */
  router.post('/roles/presets', async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseCreateFleetRolePresetBody(req.body);
      if (!parsed.ok) {
        res.status(parsed.statusCode).json({
          success: false,
          code: parsed.code,
          error: parsed.error,
        });
        return;
      }

      const result = await policyService.createPreset(parsed.data, resolveActorUserId(req.user));
      if (!result.ok || !result.data) {
        res.status(result.statusCode).json({
          success: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      const presets = await policyService.listPresets();
      telemetryBroadcaster.emitFleetRolesPresetsUpdate(presets);
      res.status(201).json({
        success: true,
        data: result.data,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * DELETE /api/whatsapp/fleet/roles/presets/:presetId
   * Deletes a custom role preset (403 on system presets) and broadcasts presets update.
   */
  router.delete(
    '/roles/presets/:presetId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsedParam = parsePresetIdParam(req.params.presetId);
        if (!parsedParam.ok) {
          res.status(parsedParam.statusCode).json({
            success: false,
            code: parsedParam.code,
            error: parsedParam.error,
          });
          return;
        }

        const result = await policyService.deletePreset(parsedParam.data);
        if (!result.ok) {
          res.status(result.statusCode).json({
            success: false,
            code: result.code,
            error: result.error,
          });
          return;
        }

        const presets = await policyService.listPresets();
        telemetryBroadcaster.emitFleetRolesPresetsUpdate(presets);
        res.status(200).json({
          success: true,
          data: result.data,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * PATCH /api/whatsapp/fleet/:phoneDigits/role
   * Updates roleTier, approvalStatus, features, presetId, or displayName by canonical phoneDigits.
   * Enforces Sovereign Master lock (403), UNDER_REVIEW lock (409), and AEG-043-P rules (400/403).
   */
  router.patch('/:phoneDigits/role', async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const parsedParam = parseFleetPhoneDigitsParam(req.params.phoneDigits);
      if (!parsedParam.ok) {
        res.status(parsedParam.statusCode).json({
          success: false,
          code: parsedParam.code,
          error: parsedParam.error,
        });
        return;
      }

      const parsedBody = parsePatchFleetSimRoleBody(req.body);
      if (!parsedBody.ok) {
        res.status(parsedBody.statusCode).json({
          success: false,
          code: parsedBody.code,
          error: parsedBody.error,
        });
        return;
      }

      const result = await policyService.updateSimRole(
        parsedParam.data.phoneDigits,
        parsedBody.data,
        resolveActorUserId(req.user),
      );
      if (!result.ok || !result.data) {
        res.status(result.statusCode).json({
          success: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      telemetryBroadcaster.emitFleetRoleUpdate(result.data);
      stateBroadcaster.broadcastSnapshot('fleet_role_updated');
      res.status(200).json({
        success: true,
        data: result.data,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const whatsappFleetRolesRouter = createWhatsAppFleetRolesRouter();
export default whatsappFleetRolesRouter;
