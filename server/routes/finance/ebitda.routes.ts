/**
 * ebitda.routes.ts — Floor 10 EBITDA Enforcement API Route (EBITDA-04)
 *
 * Exposes GET /api/finance/ebitda?from=YYYY-MM-DD&to=YYYY-MM-DD&division=ALL|LEASING|SECONDARY_SALES|PROPERTY_MANAGEMENT
 * Restricted to Floor 10 (Finance Director) and Floor 12/13 (Executive & Managing Director).
 */

import { Router, type Request, type Response } from 'express';
import authenticate from '../../middleware/auth.js';
import { ebitdaLedgerService } from '../../services/compliance/ebitdaLedger.service.js';
import { DATA_CLASSIFICATION_HEADER } from '../../../src/middleware/dataClassification.js';
import type { EbitdaDivisionFilter } from '../../../shared/contracts/ebitda.types.js';

const router = Router();

const ALLOWED_ROLES = new Set([
  'MD',
  'MANAGING_DIRECTOR',
  'EXECUTIVE_DIRECTOR',
  'FINANCE_DIRECTOR',
  'CFO',
  'ACCOUNTING_DIRECTOR',
  'ADMIN',
]);

const VALID_DIVISIONS = new Set<EbitdaDivisionFilter>([
  'ALL',
  'LEASING',
  'SECONDARY_SALES',
  'PROPERTY_MANAGEMENT',
]);

router.get('/ebitda', authenticate, async (req: Request, res: Response) => {
  const userRole = String((req as Request & { user?: { role?: string } }).user?.role ?? '').toUpperCase();
  if (!ALLOWED_ROLES.has(userRole)) {
    return res.status(403).json({
      ok: false,
      error: 'Forbidden: Floor 10 (Finance Director) or Floor 12/13 (Executive/MD) role required.',
    });
  }

  const now = new Date();
  const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const defaultTo = now.toISOString().slice(0, 10);

  const fromIso = typeof req.query.from === 'string' && req.query.from.trim() ? req.query.from.trim() : defaultFrom;
  const toIso = typeof req.query.to === 'string' && req.query.to.trim() ? req.query.to.trim() : defaultTo;
  const rawDivision = typeof req.query.division === 'string' ? req.query.division.toUpperCase() : 'ALL';
  const division: EbitdaDivisionFilter = VALID_DIVISIONS.has(rawDivision as EbitdaDivisionFilter)
    ? (rawDivision as EbitdaDivisionFilter)
    : 'ALL';

  try {
    const payload = await ebitdaLedgerService.getEbitdaReport({
      fromIso,
      toIso,
      division,
    });
    res.setHeader(DATA_CLASSIFICATION_HEADER, 'CONFIDENTIAL');
    return res.status(200).json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compute Floor 10 EBITDA';
    return res.status(500).json({ ok: false, error: message });
  }
});

export default router;
