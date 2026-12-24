import { Router, type Request, type Response } from 'express';
import { AcquisitionChannel, PrismaClient } from '@prisma/client';
import authenticate from '../../middleware/auth.js';
import { DATA_CLASSIFICATION_HEADER } from '../../../src/middleware/dataClassification.js';
import { AcquisitionReportService } from '../../services/finance/acquisitionReport.service.js';

const prisma = new PrismaClient();
const acquisitionReportService = new AcquisitionReportService(prisma);
const router = Router();

const ALLOWED_ROLES = new Set([
  'MD',
  'MANAGING_DIRECTOR',
  'OWNER',
  'EXECUTIVE_DIRECTOR',
  'FINANCE_DIRECTOR',
  'CFO',
  'ACCOUNTING_DIRECTOR',
  'MARKETING_DIRECTOR',
  'ADMIN',
]);

router.get('/acquisition-metrics', authenticate, async (req: Request, res: Response) => {
  const userRole = String((req as Request & { user?: { role?: string } }).user?.role ?? '').toUpperCase();
  if (!ALLOWED_ROLES.has(userRole)) {
    return res.status(403).json({
      ok: false,
      error: 'Forbidden: MD, Floor 2 Marketing Director, or Floor 10 Finance role required.',
    });
  }

  const campaignId = typeof req.query.campaignId === 'string' ? req.query.campaignId : undefined;
  const channelParam = typeof req.query.channel === 'string' ? req.query.channel : undefined;
  const channel =
    channelParam && Object.values(AcquisitionChannel).includes(channelParam as AcquisitionChannel)
      ? (channelParam as AcquisitionChannel)
      : undefined;

  const from = typeof req.query.from === 'string' ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === 'string' ? new Date(req.query.to) : undefined;

  const report = await acquisitionReportService.generateReport({
    campaignId,
    channel,
    from: from && !Number.isNaN(from.getTime()) ? from : undefined,
    to: to && !Number.isNaN(to.getTime()) ? to : undefined,
  });

  res.setHeader(DATA_CLASSIFICATION_HEADER, 'CONFIDENTIAL');
  return res.json({ ok: true, data: report });
});

export default router;
