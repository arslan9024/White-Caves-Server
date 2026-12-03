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
const reservationLocks = new Map<string, { version: number; lockedAt: number; lockedBy?: string }>();

export function acquireOptimisticReservationLock(
  propertyId: string,
  expectedVersion?: number,
  lockedBy?: string
): { version: number } {
  const current = reservationLocks.get(propertyId);
  if (inMemoryLeasedIds.has(propertyId)) {
    throw new AppError('Property is already leased or reserved', 409);
  }
  if (expectedVersion !== undefined && (current?.version ?? 0) !== expectedVersion) {
    throw new AppError('Optimistic concurrency conflict on property reservation', 409);
  }
  if (current && Date.now() - current.lockedAt < 30_000) {
    throw new AppError('Property reservation lock is currently held', 409);
  }
  const nextVersion = (current?.version ?? 0) + 1;
  reservationLocks.set(propertyId, { version: nextVersion, lockedAt: Date.now(), lockedBy });
  return { version: nextVersion };
}


router.get(
  '/contracts',
  asyncHandler(async (_req: AuthRequest, res: Response) => {
    res.json({ success: true, data: inMemoryContracts, total: inMemoryContracts.length });
  })
);

router.post(
  '/contracts/close',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    ensureSeedsLoaded();
    const body = (req.body || {}) as Record<string, any>;
    const propertyId = String(body.propertyId || '').trim();
    const leadId = body.leadId ? String(body.leadId).trim() : undefined;
    const annualRentAed = Number(body.annualRentAed || 90000);
    const chequesCount = Number(body.chequesCount || 4);
    const startDate = body.startDate || new Date().toISOString().split('T')[0];
    const endDate =
      body.endDate ||
      new Date(new Date(startDate).getTime() + 365 * 86400000).toISOString().split('T')[0];

    if (!propertyId) throw new AppError('propertyId is required to close a leasing contract', 400);

    const expectedVersion = body.version !== undefined ? Number(body.version) : undefined;
    acquireOptimisticReservationLock(propertyId, expectedVersion, req.user?.id);

    const matchedProp = FALLBACK_PUBLIC_RENTALS.find(
      (p: any) => p.id === propertyId || p.slug === propertyId
    );

    inMemoryLeasedIds.add(propertyId);
    if (matchedProp) {
      inMemoryLeasedIds.add(matchedProp.id);
      inMemoryLeasedIds.add(matchedProp.slug);
    }

    try {
      if (/^[a-f0-9]{24}$/i.test(propertyId)) {
        await db.property.update({
          where: { id: propertyId },
          data: { status: 'LEASED', inventoryStage: 'leased_sold', vacancyStatus: 'OCCUPIED' },
        });
      }
    } catch {
      // in-memory fallback already updated
    }

    const lead = leadId ? inMemoryLeads.find((l: any) => l.id === leadId) : undefined;
    if (lead) lead.status = 'CLOSED_WON';

    const chequesSchedule = buildChequeSchedule(annualRentAed, chequesCount, startDate);
    const contractNumber = `EJARI-WC-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const ejariNumber =
      body.ejariNumber || `01-${new Date().getFullYear()}-${Math.floor(10000000 + Math.random() * 90000000)}`;

    const tenancyContract: Record<string, any> = {
      id: `contract-${Date.now()}`,
      contractNumber,
      ejariNumber,
      propertyId: matchedProp?.id || propertyId,
      propertyTitle: matchedProp?.title || body.propertyTitle || 'DAMAC Hills 2 Verified Villa',
      community: matchedProp?.community || body.community || 'DAMAC Hills 2',
      subCommunity: matchedProp?.subCommunity || body.subCommunity || 'Camelia',
      landlordProfileId: body.landlordProfileId || 'landlord-profile-01',
      landlordName: body.landlordName || 'Humaid Al Falasi',
      tenantProfileId: body.tenantProfileId || 'tenant-profile-01',
      tenantName: body.tenantName || lead?.tenantName || 'Sophie Bernard',
      tenantPhone: body.tenantPhone || lead?.tenantPhone || '+971529876543',
      tenantEmiratesId: body.tenantEmiratesId || '784-1992-4829102-1',
      agentId: req.user?.id || body.agentId || 'wc-agent-arslan',
      startDate,
      endDate,
      annualRentAed,
      securityDepositAed: Number(body.securityDepositAed || Math.round(annualRentAed * 0.05)),
      chequesCount,
      chequesSchedule,
      status: 'ACTIVE',
      documents: body.documents || [
        `/api/documents/dld-unified-tenancy-${contractNumber}.pdf`,
        `/api/documents/ejari-certificate-${ejariNumber}.pdf`,
      ],
      createdAt: new Date().toISOString(),
    };

    inMemoryContracts.unshift(tenancyContract);

    res.status(201).json({
      success: true,
      data: { contract: tenancyContract, propertyStatus: 'LEASED', leadStatus: 'CLOSED_WON' },
    });
  })
);

// ─── LINDA & HENRY MEDIA INGEST + SLASH COMMANDS + 30M TAKEOVER ──────────────

router.post(
  '/kyc/ingest-media',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, any>;
    const docType = String(body.docType || 'EMIRATES_ID').toUpperCase();
    const fileName = String(body.fileName || `${docType.toLowerCase()}-${Date.now()}.jpg`);

    res.status(201).json({
      success: true,
      data: {
        id: `doc-ocr-${Date.now()}`,
        type: docType,
        title: `Tenant ${docType} (${fileName})`,
        status: 'PENDING_OCR',
        leadId: body.leadId || null,
        driveFileUrl: `https://drive.google.com/drive/folders/white-caves-henry-kyc/${fileName}`,
        createdAt: new Date().toISOString(),
      },
    });
  })
);

router.post(
  '/linda/takeover',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { conversationId, active = true } = (req.body || {}) as {
      conversationId?: string;
      active?: boolean;
    };
    if (!conversationId) throw new AppError('conversationId is required', 400);

    if (!active) {
      humanTakeoverLocks.delete(conversationId);
      return res.json({ success: true, data: { conversationId, takeoverActive: false, expiresAt: null } });
    }

    const expiresAt = Date.now() + 30 * 60 * 1000;
    humanTakeoverLocks.set(conversationId, { agentName: req.user?.name || 'Arslan Malik', expiresAt });

    res.json({
      success: true,
      data: {
        conversationId,
        takeoverActive: true,
        durationMinutes: 30,
        expiresAt: new Date(expiresAt).toISOString(),
      },
    });
  })
);

router.post(
  '/linda/slash',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { command, conversationId } = (req.body || {}) as { command?: string; conversationId?: string };
    const raw = String(command || '').trim();
    if (!raw.startsWith('/')) {
      throw new AppError('Slash command must start with / (e.g. /property, /viewing, /kyc)', 400);
    }

    const [cmd, ...args] = raw.split(/\s+/);
    const argText = args.join(' ');
    let replyText = '';

    if (cmd === '/property') {
      const available = FALLBACK_PUBLIC_RENTALS.filter(
        (p: any) => !inMemoryLeasedIds.has(p.id) && !inMemoryLeasedIds.has(p.slug)
      ).slice(0, 3);
      replyText = [
        '🏡 *VERIFIED AVAILABLE RENTALS (WHITE CAVES DESK)*',
        ...available.map(
          (p: any) =>
            `• *${p.title}* (${p.subCommunity}, ${p.community}) — AED ${p.annualRentAed.toLocaleString()}/yr (${p.chequesCount} cheques)`
        ),
        'Reply with your preferred option to lock a viewing slot.',
      ].join('\n');
    } else if (cmd === '/viewing') {
      replyText = `📅 *VIEWING SLOT INVITATION*\nWe have reserved a viewing slot for ${
        argText || 'tomorrow at 4:00 PM GST'
      } at the community gate. Reply *CONFIRM* to lock your appointment.`;
    } else if (cmd === '/kyc') {
      replyText =
        '🪪 *TENANT KYC & EJARI FAST-TRACK*\nPlease reply with a clear photo or PDF of your *Emirates ID (Front & Back)* and *Passport*. Our Henry Vault & Browser OCR will prepare your official DLD Unified Tenancy Contract immediately.';
    } else {
      replyText = `⚡ Executed command \`${cmd}\` for conversation ${conversationId || 'active'}.`;
    }

    res.json({
      success: true,
      data: { command: cmd, conversationId: conversationId || 'default', replyText, timestamp: new Date().toISOString() },
    });
  })
);

export default router;
