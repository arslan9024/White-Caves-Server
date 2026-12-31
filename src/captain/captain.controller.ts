import type { Request, Response } from 'express';
import {
  scopeRecordsToActor,
  stripAeg043pFields,
} from '../middleware/recordOwnershipScope.fp.js';
import { PrismaCaptainRepository } from './captain.repository.js';
import { CaptainPortalService } from './captain.service.js';
import type { CaptainLeadStatus, CaptainOwnerResult } from './captain.types.js';

const captainService = new CaptainPortalService(new PrismaCaptainRepository());

const SUPERVISOR_BY_AVAILABILITY: Record<string, { name: string; code: string; marketSegment: string; leadType: string }> = {
  AVAILABLE_FOR_RENT: { name: 'Amina Al-Nuaimi', code: 'ZOE-SUP-05-07', marketSegment: 'LEASING', leadType: 'LANDLORD' },
  AVAILABLE_FOR_SALE_SECONDARY: { name: 'Nadia Al-Hashimi', code: 'ZOE-SUP-05-03', marketSegment: 'SECONDARY', leadType: 'SELLER' },
  AVAILABLE_FOR_SALE_OFF_PLAN: { name: 'Layla Al-Mansoor', code: 'ZOE-SUP-05-01', marketSegment: 'OFF_PLAN', leadType: 'SELLER' },
  PRIMARY_OFF_PLAN_RESIDENTIAL: { name: 'Layla Al-Mansoor', code: 'ZOE-SUP-05-01', marketSegment: 'OFF_PLAN', leadType: 'SELLER' },
  PRIMARY_READY_RESIDENTIAL: { name: 'Yasmin Al-Suwaidi', code: 'ZOE-SUP-05-02', marketSegment: 'PRIMARY_READY', leadType: 'SELLER' },
  SECONDARY_READY_RESIDENTIAL: { name: 'Nadia Al-Hashimi', code: 'ZOE-SUP-05-03', marketSegment: 'SECONDARY', leadType: 'SELLER' },
  PRIMARY_OFF_PLAN_COMMERCIAL: { name: 'Samira Al-Maktoum', code: 'ZOE-SUP-05-04', marketSegment: 'OFF_PLAN', leadType: 'SELLER' },
  PRIMARY_READY_COMMERCIAL: { name: 'Dalia Al-Qasimi', code: 'ZOE-SUP-05-05', marketSegment: 'PRIMARY_READY', leadType: 'SELLER' },
  SECONDARY_READY_COMMERCIAL: { name: 'Rania Al-Falasi', code: 'ZOE-SUP-05-06', marketSegment: 'SECONDARY', leadType: 'SELLER' },
  RESIDENTIAL_LEASING_EJARI: { name: 'Amina Al-Nuaimi', code: 'ZOE-SUP-05-07', marketSegment: 'LEASING', leadType: 'LANDLORD' },
  HOLIDAY_HOMES_SHORT_TERM: { name: 'Zara Al-Ketbi', code: 'ZOE-SUP-05-08', marketSegment: 'HOLIDAY_HOMES', leadType: 'LANDLORD' },
  COMMERCIAL_LEASING: { name: 'Huda Al-Mazrouei', code: 'ZOE-SUP-05-09', marketSegment: 'LEASING', leadType: 'LANDLORD' },
};

let captainProfileState = {
  id: 'captain-jerry',
  name: 'Mr. Jerry',
  email: 'jerry@whitecaves.ae',
  whatsappContact: '+971 50 000 0000',
  role: 'CAPTAIN',
  bio: 'Damac Hills 2 Akoya PMS Field Captain',
  activeClusters: ['Akoya Oxygen', 'Damac Hills 2'],
  dualRoleTitles: ['Field Captain', 'Leasing & Sales Scout'],
  escalationSupervisors: {
    leasing: { name: 'Daisy', code: 'SUP-04-1-01-1', amgrCode: 'AMGR-04-1-01' },
    sales: { name: 'Deborah L. Jones', code: 'SUP-01-1-01-2', amgrCode: 'AMGR-01-1-01' },
  },
};

export async function getCaptainDashboard(_req: Request, res: Response): Promise<void> {
  try {
    const leadsRes = await captainService.getMyLeads(captainProfileState.name);
    const leads = leadsRes.data ?? [];
    const warmLeads = leads.filter((l) => l.status === 'AVAILABLE_FOR_RENT' || l.status === 'AVAILABLE_FOR_SALE').length;
    res.json({
      captain: captainProfileState,
      progress: {
        isSquadCaptainEligible: true,
        squadCount: leads.length,
        minSquadSize: 5,
        maxSquadSize: 20,
        squadProgressPct: Math.min(100, Math.round((leads.length / 20) * 100)),
        monthlyCommissionAed: 0,
        monthlyTargetAed: 50000,
        annualTargetAed: 600000,
        commissionProgressPct: 0,
        currentSplit: 60,
        targetSplit: 70,
      },
      kpis: {
        monthlyWarmLeads: warmLeads,
        annualWarmLeads: warmLeads,
        monthlyUnlocks: leads.length,
        annualUnlocks: leads.length,
      },
      tasks: leads.map((l) => ({
        id: l.id,
        name: `${l.cluster} ${l.unitNumber} — ${l.ownerName}`,
        status: l.status,
        community: l.area,
        dealType: l.status === 'AVAILABLE_FOR_RENT' ? 'RENT' : 'SALE',
        updatedAt: l.updatedAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function verifyCaptainFiveKeyUnlock(req: Request, res: Response): Promise<void> {
  try {
    const { dewaPremiseNo, unitNumber, clusterName, clusterNumber, municipalityOrRegNo } = req.body as {
      dewaPremiseNo?: string;
      unitNumber?: string;
      clusterName?: string;
      clusterNumber?: string;
      municipalityOrRegNo?: string;
    };
    const result = await captainService.lookupOwner({
      area: clusterName ?? 'DAMAC Hills 2',
      cluster: clusterNumber ?? clusterName,
      unitNumber,
      dewaPremiseNumber: dewaPremiseNo,
      municipalityNumber: municipalityOrRegNo,
      registrationNumber: municipalityOrRegNo,
    });
    if (!result.ok || !result.data) {
      res.status(400).json({ verified: false, error: result.error ?? 'Verification failed', payload: null });
      return;
    }
    res.json({
      verified: true,
      payload: {
        propertyId: result.data.propertyId,
        area: result.data.area,
        unitNumber: result.data.unitNumber,
        clusterName: result.data.cluster,
        clusterNumber: clusterNumber ?? null,
        occupancyStatus: 'UNKNOWN',
        ownerName: result.data.ownerName,
        ownerMobile: result.data.ownerMobile,
        dewaPremiseNumber: result.data.dewaPremiseNumber ?? dewaPremiseNo ?? null,
        municipalityNumber: result.data.municipalityNumber ?? municipalityOrRegNo ?? null,
        registrationNumber: result.data.registrationNumber ?? municipalityOrRegNo ?? null,
        xpAwarded: 500,
      },
    });
  } catch (err) {
    res.status(500).json({ verified: false, error: String(err), payload: null });
  }
}

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function dispatchCaptainTmsHandoff(req: Request, res: Response): Promise<void> {
  const { tasks } = req.body as {
    tasks?: Array<{ departmentCode: string; supervisorId: string; dealId: string; stage: string; title: string }>;
  };
  if (!Array.isArray(tasks) || tasks.length === 0) {
    res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Handoff tasks array is required.' });
    return;
  }
  try {
    const created = await Promise.all(
      tasks.map((t, idx) =>
        prisma.sanctumTaskTicket.create({
          data: {
            ticketCode: `TMS-${t.dealId}-${t.departmentCode}-${Date.now()}-${idx}`,
            sourceChannel: 'DEAL_PIPELINE_KANBAN',
            intent: `TMS_HANDOFF_${t.stage.toUpperCase()}`,
            payload: t,
            status: 'PENDING',
          },
        })
      )
    );
    res.json({
      ok: true,
      status: 'DISPATCHED',
      count: created.length,
      tasks: created,
    });
  } catch (err) {
    res.status(500).json({ ok: false, status: 'PERSISTENCE_ERROR', error: String(err) });
  }
}

export async function updateCaptainLeadAvailability(req: Request, res: Response): Promise<void> {
  try {
    const { availability, marketSegment, pipelineCategory } = req.body as {
      availability?: string;
      marketSegment?: 'LEASING' | 'SECONDARY' | 'OFF_PLAN';
      pipelineCategory?: string;
    };
    if (!availability) {
      res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Availability is required.' });
      return;
    }
    const status = (availability === 'AVAILABLE_FOR_RENT' || availability === 'AVAILABLE_FOR_SALE'
      ? availability
      : 'FOLLOW_UP') as CaptainLeadStatus;

    const result = await captainService.updateLeadStatus(String(req.params.id), status);
    if (!result.ok || !result.data) {
      res.status(404).json(result);
      return;
    }

    const routeKey =
      pipelineCategory && SUPERVISOR_BY_AVAILABILITY[pipelineCategory]
        ? pipelineCategory
        : availability === 'AVAILABLE_FOR_RENT'
          ? 'AVAILABLE_FOR_RENT'
          : marketSegment === 'OFF_PLAN'
            ? 'AVAILABLE_FOR_SALE_OFF_PLAN'
            : 'AVAILABLE_FOR_SALE_SECONDARY';
    const supervisor = SUPERVISOR_BY_AVAILABILITY[routeKey] ?? null;

    res.json({
      ok: true,
      lead: {
        id: result.data.lead.id,
        status: result.data.lead.status,
        leadType: supervisor?.leadType ?? 'LANDLORD',
        marketSegment: supervisor?.marketSegment ?? 'LEASING',
        temperatureStage: 'WARM',
      },
      routing: { supervisorName: supervisor?.name ?? null, supervisorCode: supervisor?.code ?? null },
    });
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function updateCaptainProfile(req: Request, res: Response): Promise<void> {
  const { name, whatsappContact, bio, activeClusters } = req.body as {
    name?: string;
    whatsappContact?: string;
    bio?: string;
    activeClusters?: string[];
  };
  captainProfileState = {
    ...captainProfileState,
    ...(name ? { name } : {}),
    ...(whatsappContact ? { whatsappContact } : {}),
    ...(bio ? { bio } : {}),
    ...(Array.isArray(activeClusters) ? { activeClusters } : {}),
  };
  await getCaptainDashboard(req, res);
}

export async function lookupCaptainOwner(req: Request, res: Response): Promise<void> {
  try {
    const result = await captainService.lookupOwner({
      area: typeof req.query.area === 'string' ? req.query.area : undefined,
      cluster: typeof req.query.cluster === 'string' ? req.query.cluster : undefined,
      unitNumber: typeof req.query.unitNumber === 'string' ? req.query.unitNumber : undefined,
      dewaPremiseNumber: typeof req.query.dewaPremiseNumber === 'string' ? req.query.dewaPremiseNumber : undefined,
      municipalityNumber: typeof req.query.municipalityNumber === 'string' ? req.query.municipalityNumber : undefined,
      registrationNumber: typeof req.query.registrationNumber === 'string' ? req.query.registrationNumber : undefined,
    });
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function claimCaptainLead(req: Request, res: Response): Promise<void> {
  try {
    const { owner, assignedTo } = req.body as { owner?: CaptainOwnerResult; assignedTo?: string };
    if (!owner || !owner.propertyId) {
      res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Owner payload required.' });
      return;
    }
    const result = await captainService.claimLead(owner, assignedTo ?? 'Mr. Jerry');
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function listCaptainLeads(req: Request, res: Response): Promise<void> {
  try {
    const assignedTo =
      typeof req.query.assignedTo === 'string' && req.query.assignedTo.trim()
        ? req.query.assignedTo.trim()
        : 'Mr. Jerry';
    const result = await captainService.getMyLeads(assignedTo);
    const actor = {
      id: String((req as Request & { user?: { id?: string } }).user?.id ?? captainProfileState.id),
      role: String((req as Request & { user?: { role?: string } }).user?.role ?? 'CAPTAIN'),
    };
    const scopedData = Array.isArray(result.data)
      ? scopeRecordsToActor(
          actor,
          result.data.map((l) => ({ ...l, captainId: actor.id }))
        ).map((l) => stripAeg043pFields(actor, l as unknown as Record<string, unknown>))
      : result.data;
    res.json({ ...result, data: scopedData });
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function updateCaptainLeadStatus(req: Request, res: Response): Promise<void> {
  try {
    const { status } = req.body as { status?: CaptainLeadStatus };
    if (!status) {
      res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Status is required.' });
      return;
    }
    const result = await captainService.updateLeadStatus(String(req.params.id), status);
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}

export async function listCaptainInventory(req: Request, res: Response): Promise<void> {
  try {
    const rawType = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : 'RENT';
    const purpose: 'RENT' | 'SALE' = rawType === 'SALE' ? 'SALE' : 'RENT';
    const result = await captainService.getInventory(purpose);
    const actor = {
      id: String((req as Request & { user?: { id?: string } }).user?.id ?? captainProfileState.id),
      role: String((req as Request & { user?: { role?: string } }).user?.role ?? 'CAPTAIN'),
    };
    const scopedData = Array.isArray(result.data)
      ? result.data.map((item) => stripAeg043pFields(actor, item as unknown as Record<string, unknown>))
      : result.data;
    res.json({ ...result, data: scopedData });
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
}
