import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';
import {
  createSubDepartment,
  createTeamSquad,
  renameTeamSquad,
  assignMemberToSquad,
  promoteDemotePersonnel,
  updateAIPersonaPrompt,
} from '../../src/app/(dashboard)/departments/actions.js';

const router = Router();
type CorporateRouteRequest = Request<Record<string, string>>;
type AuthCorporateRouteRequest = CorporateRouteRequest & Pick<AuthRequest, 'user'>;

router.post(
  '/:parentDeptId/sub-departments',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const { title, slug, code } = req.body;
    const subDept = await createSubDepartment(
      req.params.parentDeptId,
      title,
      slug,
      code,
      req.user?.email
    );
    res.status(201).json({ success: true, data: subDept });
  })
);

router.post(
  '/squads',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const { subDepartmentId, name, supervisorId } = req.body;
    const squad = await createTeamSquad(subDepartmentId, name, supervisorId, req.user?.email);
    res.status(201).json({ success: true, data: squad });
  })
);

router.patch(
  '/squads/:squadId/rename',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const squad = await renameTeamSquad(req.params.squadId, req.body.newName, req.user?.email);
    res.json({ success: true, data: squad });
  })
);

router.patch(
  '/personnel/:personnelId/assign',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const member = await assignMemberToSquad(
      req.params.personnelId,
      req.body.targetSquadId ?? null,
      req.user?.email
    );
    res.json({ success: true, data: member });
  })
);

router.patch(
  '/personnel/:personnelId/role',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const member = await promoteDemotePersonnel(
      req.params.personnelId,
      req.body.newRole,
      req.user?.email
    );
    res.json({ success: true, data: member });
  })
);

router.patch(
  '/personnel/:personnelId/prompt',
  asyncHandler(async (req: AuthCorporateRouteRequest, res: Response) => {
    const member = await updateAIPersonaPrompt(
      req.params.personnelId,
      req.body.newPrompt,
      req.user?.email
    );
    res.json({ success: true, data: member });
  })
);

export default router;
