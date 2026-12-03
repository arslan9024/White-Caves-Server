import { Router, type Response } from 'express';
import { prisma } from '../../database.js';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import type { AuthRequest } from '../../middleware/auth.js';
import { getSocketServer } from '../../services/socketServer.js';
import {
  FALLBACK_PUBLIC_RENTALS,
  normalizeE164Phone,
} from '../../services/leasing/publicLeasingSanitizer.js';
import {
  buildChequeSchedule,
  ensureSeedsLoaded,
  humanTakeoverLocks,
  VALID_LEAD_STATUSES,
  VALID_VIEWING_STATUSES,
} from '../../services/leasing/leasingOpsSeeds.js';
import {
  inMemoryContracts,
  inMemoryLeads,
  inMemoryLeasedIds,
  inMemoryViewings,
} from '../publicLeasing.js';
import { getOrInitLindaRuntime } from '../../controllers/linda/lindaCommon.js';

const router = Router();
const db = prisma as any;


router.get(
  '/leads',
  asyncHandler(async (_req: AuthRequest, res: Response) => {
    ensureSeedsLoaded();
    let dbLeads: any[] = [];
    try {
      dbLeads = await db.lead.findMany({
        where: { dealType: 'lease' },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    } catch {
      dbLeads = [];
    }

    const normalizedDb = dbLeads.map((l: any) => ({
      id: l.id,
      tenantName: l.tenantName || l.name,
      tenantPhone: l.tenantPhone || l.phone || '+971500000000',
      tenantEmail: l.tenantEmail || l.email || '',
      propertyId: l.propertyId || '673a10000000000000000101',
      assignedAgentId: l.assignedAgentId || l.assignedToId || 'wc-agent-arslan',
      source: l.source || 'WEB_INQUIRY',
      status: String(l.status || 'NEW').toUpperCase(),
      notes: l.notes || '',
      createdAt: l.createdAt,
    }));

    const combined = [...inMemoryLeads];
    for (const item of normalizedDb) {
      if (!combined.some((c: any) => c.id === item.id)) {
        combined.push(item);
      }
    }

    res.json({ success: true, data: combined, total: combined.length });
  })
);

router.post(
  '/leads',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    ensureSeedsLoaded();
    const body = (req.body || {}) as Record<string, any>;
    const tenantName = String(body.tenantName || body.name || '').trim();
    const rawPhone = String(body.tenantPhone || body.phone || '').trim();
    if (!tenantName || !rawPhone) {
      throw new AppError('tenantName and tenantPhone are required', 400);
    }

    const tenantPhone = normalizeE164Phone(rawPhone);
    const source = body.source || 'MOBILE_FIELD';
    const status = VALID_LEAD_STATUSES.includes(body.status) ? body.status : 'NEW';
    const propertyId = String(body.propertyId || '673a10000000000000000101');
    const matchedProp = FALLBACK_PUBLIC_RENTALS.find(
      (p: any) => p.id === propertyId || p.slug === propertyId
    );

    const newLead: Record<string, any> = {
      id: `lead-${Date.now()}`,
      tenantName,
      name: tenantName,
      tenantPhone,
      phone: tenantPhone,
      tenantEmail: body.tenantEmail || body.email || '',
      propertyId: matchedProp?.id || propertyId,
      propertyTitle: matchedProp?.title || body.propertyTitle || 'DAMAC Hills 2 Verified Rental',
      community: matchedProp?.community || body.community || 'DAMAC Hills 2',
      subCommunity: matchedProp?.subCommunity || body.subCommunity || 'Camelia',
      annualRentAed: Number(body.annualRentAed || matchedProp?.annualRentAed || 90000),
      chequesCount: Number(body.chequesCount || matchedProp?.chequesCount || 4),
      assignedAgentId: req.user?.id || body.assignedAgentId || 'wc-agent-arslan',
      source,
      status,
      notes: body.notes || 'Logged via White Caves Field Leasing Companion',
      createdAt: new Date().toISOString(),
    };

    inMemoryLeads.unshift(newLead);

    try {
      const sock = getSocketServer() as any;
      sock?.io?.to('crm').emit('lead:created', { lead: newLead, timestamp: new Date().toISOString() });
    } catch {
      // non-fatal
    }

    let lindaTriggered = false;
    try {
      const { messageBridge } = await getOrInitLindaRuntime();
      await messageBridge.send({
        phoneNumber: tenantPhone.replace(/\D/g, ''),
        message: `Hello ${tenantName}! Thank you for visiting White Caves Real Estate at ${newLead.community}. Let us know when you'd like to view ${newLead.propertyTitle}.`,
      });
      lindaTriggered = true;
    } catch {
      lindaTriggered = false;
    }

    res.status(201).json({ success: true, data: newLead, lindaFollowUpDispatched: lindaTriggered });
  })
);

const patchLeadHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  ensureSeedsLoaded();
  const leadId = String(req.params.id || req.body?.id || req.body?.leadId || '').trim();
  const nextStatus = String(req.body?.status || '').toUpperCase();
  const notes = req.body?.notes;

  if (!leadId) throw new AppError('leadId is required', 400);
  if (nextStatus && !VALID_LEAD_STATUSES.includes(nextStatus as any)) {
    throw new AppError(`Invalid lead status. Allowed: ${VALID_LEAD_STATUSES.join(', ')}`, 400);
  }

  const idx = inMemoryLeads.findIndex((l: any) => l.id === leadId);
  if (idx >= 0) {
    if (nextStatus) inMemoryLeads[idx].status = nextStatus;
    if (notes !== undefined) inMemoryLeads[idx].notes = String(notes);
    inMemoryLeads[idx].updatedAt = new Date().toISOString();
    return res.json({ success: true, data: inMemoryLeads[idx] });
  }

  try {
    const updated = await db.lead.update({
      where: { id: leadId },
      data: {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(notes !== undefined ? { notes: String(notes) } : {}),
      },
    });
    return res.json({ success: true, data: updated });
  } catch {
    throw new AppError('Lead not found', 404);
  }
});

router.patch('/leads', patchLeadHandler);
router.patch('/leads/:id', patchLeadHandler);

// ─── VIEWINGS (GET / POST / PATCH /api/leasing/viewings) ─────────────────────

router.get(
  '/viewings',
  asyncHandler(async (_req: AuthRequest, res: Response) => {
    ensureSeedsLoaded();
    res.json({ success: true, data: inMemoryViewings, total: inMemoryViewings.length });
  })
);

router.post(
  '/viewings',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    ensureSeedsLoaded();
    const body = (req.body || {}) as Record<string, any>;
    const leadId = String(body.leadId || '').trim();
    const propertyId = String(body.propertyId || '673a10000000000000000101').trim();
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : new Date(Date.now() + 86400000);
    if (!leadId) throw new AppError('leadId is required to schedule a viewing', 400);

    const lead = inMemoryLeads.find((l: any) => l.id === leadId);
    const prop = FALLBACK_PUBLIC_RENTALS.find((p: any) => p.id === propertyId || p.slug === propertyId);

    const viewing: Record<string, any> = {
      id: `view-${Date.now()}`,
      leadId,
      propertyId: prop?.id || propertyId,
      propertyTitle: prop?.title || lead?.propertyTitle || 'DAMAC Hills 2 Verified Rental',
      community: prop?.community || lead?.community || 'DAMAC Hills 2',
      subCommunity: prop?.subCommunity || lead?.subCommunity || 'Camelia',
      tenantName: body.tenantName || lead?.tenantName || 'Valued Tenant',
      tenantPhone: body.tenantPhone || lead?.tenantPhone || '+971500000000',
      agentId: req.user?.id || body.agentId || 'wc-agent-arslan',
      scheduledAt: Number.isNaN(scheduledAt.getTime()) ? new Date().toISOString() : scheduledAt.toISOString(),
      status: VALID_VIEWING_STATUSES.includes(body.status) ? body.status : 'CONFIRMED',
      directions: `${prop?.subCommunity || 'Camelia'} Security Gate, ${prop?.community || 'DAMAC Hills 2'}, Dubai`,
      feedback: body.feedback || '',
      createdAt: new Date().toISOString(),
    };

    inMemoryViewings.unshift(viewing);
    if (lead) lead.status = 'VIEWING_SCHEDULED';

    res.status(201).json({ success: true, data: viewing });
  })
);

const patchViewingHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  ensureSeedsLoaded();
  const viewingId = String(req.params.id || req.body?.id || req.body?.viewingId || '').trim();
  const status = req.body?.status ? String(req.body.status).toUpperCase() : undefined;
  const scheduledAt = req.body?.scheduledAt;
  const feedback = req.body?.feedback;

  if (!viewingId) throw new AppError('viewingId is required', 400);
  if (status && !VALID_VIEWING_STATUSES.includes(status as any)) {
    throw new AppError(`Invalid viewing status. Allowed: ${VALID_VIEWING_STATUSES.join(', ')}`, 400);
  }

  const viewing = inMemoryViewings.find((v: any) => v.id === viewingId);
  if (!viewing) throw new AppError('Viewing appointment not found', 404);

  if (status) viewing.status = status;
  if (scheduledAt) viewing.scheduledAt = new Date(scheduledAt).toISOString();
  if (feedback !== undefined) viewing.feedback = String(feedback);
  viewing.updatedAt = new Date().toISOString();

  if (status === 'COMPLETED') {
    const parentLead = inMemoryLeads.find((l: any) => l.id === viewing.leadId);
    if (parentLead && parentLead.status === 'VIEWING_SCHEDULED') {
      parentLead.status = 'VIEWING_COMPLETED';
    }
  }

  res.json({ success: true, data: viewing });
});

router.patch('/viewings', patchViewingHandler);
router.patch('/viewings/:id', patchViewingHandler);

// ─── CLOSE LEASING DEAL (POST /api/leasing/contracts/close) ──────────────────

export default router;
