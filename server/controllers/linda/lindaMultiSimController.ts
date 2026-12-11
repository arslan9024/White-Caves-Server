import { Request, Response } from 'express';
import {
  DH2_CLUSTERS,
  DH2_LANDLORD_TEMPLATES,
  lindaMultiSimPool,
} from '../../services/whatsapp/LindaMultiSimPoolService.js';
import { ingestAkoyaOxygenLandlords } from '../../services/whatsapp/dh2AkoyaSheetIngestor.js';
import { processLandlordAvailabilityReply } from '../../services/whatsapp/dh2LandlordReplyVaultSync.js';
import {
  getDueHunterCadenceTouches,
  listSuppressedPhones,
  suppressPhoneOptOut,
} from '../../services/whatsapp/dh2OutreachGovernanceService.js';
import {
  listMdPrimaryMasterQueue,
  updateMdFollowUpQueueItem,
} from '../../services/whatsapp/aiConversationAnalyzerService.js';
import {
  getOutreachJob,
  listOutreachJobs,
  startBackgroundOutreachJob,
} from '../../services/whatsapp/lindaOutreachJobRunner.js';

export const getPoolTelemetry = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: lindaMultiSimPool.getPoolTelemetry() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Telemetry error' });
  }
};

export const listPoolAccounts = async (_req: Request, res: Response) => {
  try {
    const accounts = lindaMultiSimPool.listPoolAccounts();
    res.json({ success: true, data: { accounts, total: accounts.length } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to list pool' });
  }
};

export const switchPoolAccount = async (req: Request, res: Response) => {
  try {
    const accountId = String(req.body?.accountId || req.body?.phone || '');
    if (!accountId) return res.status(400).json({ success: false, error: 'accountId or phone is required' });
    const active = lindaMultiSimPool.switchActiveAccount(accountId);
    res.json({ success: true, data: { activeAccount: active } });
  } catch (err: any) {
    res.status(404).json({ success: false, error: err instanceof Error ? err.message : 'Switch failed' });
  }
};

export const connectPoolAccount = async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const result = await lindaMultiSimPool.connectAccount(phone);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'Connect failed' });
  }
};

export const connectAllPoolAccounts = async (_req: Request, res: Response) => {
  try {
    const results = await lindaMultiSimPool.connectAllAccounts();
    res.json({ success: true, data: { accounts: results, total: results.length } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Connect-all failed' });
  }
};

export const disconnectPoolAccount = async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const result = await lindaMultiSimPool.disconnectAccount(phone);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'Disconnect failed' });
  }
};

export const getPoolAccountQr = async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const result = await lindaMultiSimPool.getAccountQr(phone);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'QR fetch failed' });
  }
};

export const requestPoolAccountPairCode = async (req: Request, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    const result = await lindaMultiSimPool.requestAccountPairingCode(phone);
    res.json({ success: true, data: result });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Pairing code failed';
    const l = msg.toLowerCase();
    const status = l.includes('not found') ? 404 : l.includes('rate-limited') || l.includes('too many attempts') ? 429 : l.includes('still initializing') || l.includes('already connected') ? 409 : 400;
    res.status(status).json({ success: false, error: msg });
  }
};

export const dispatchPoolCampaignNow = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const recipients = Array.isArray(body.recipients)
      ? body.recipients
      : Array.isArray(body.phoneNumbers)
        ? body.phoneNumbers.map((phone: string) => ({ phone }))
        : [];
    if (!recipients.length) {
      return res.status(400).json({ success: false, error: 'recipients (or phoneNumbers) array is required' });
    }
    const templates = Array.isArray(body.templates)
      ? body.templates
      : typeof body.message === 'string' && body.message.trim()
        ? [body.message.trim()]
        : DH2_LANDLORD_TEMPLATES;
    const isDryRun = body.dryRun === true;
    if (!isDryRun && recipients.length > 1 && body.sync !== true) {
      const job = startBackgroundOutreachJob({
        label: `Pool Rotated Outreach (${recipients.length} recipients)`,
        totalRecipients: recipients.length,
        runner: () =>
          lindaMultiSimPool.dispatchRotatedOutreach({
            recipients,
            templates,
            dryRun: false,
            respectBusinessHours: body.respectBusinessHours !== false,
          }),
      });
      return res.status(202).json({ success: true, asyncJob: true, data: job });
    }
    const result = await lindaMultiSimPool.dispatchRotatedOutreach({
      recipients,
      templates,
      dryRun: isDryRun,
      respectBusinessHours: body.respectBusinessHours !== false,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Dispatch failed' });
  }
};

export const previewAkoyaLandlords = async (req: Request, res: Response) => {
  try {
    const cluster = typeof req.query.cluster === 'string' ? req.query.cluster : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const result = await ingestAkoyaOxygenLandlords({ cluster, limit });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Akoya sheet ingestion failed',
    });
  }
};

export const launchDH2LandlordCampaign = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const cluster = typeof body.cluster === 'string' ? body.cluster : '';
    let recipients = Array.isArray(body.recipients) ? body.recipients : [];
    let ingestionSummary: Record<string, unknown> | null = null;

    if (!recipients.length || body.source === 'akoya_sheet') {
      const ingested = await ingestAkoyaOxygenLandlords({
        cluster: cluster || undefined,
        limit: Number(body.limit || 100),
      });
      recipients = ingested.recipients;
      ingestionSummary = {
        spreadsheetId: ingested.spreadsheetId,
        spreadsheetTitle: ingested.spreadsheetTitle,
        validLandlords: ingested.validLandlords,
        skippedInvalid: ingested.skippedInvalid,
        skippedDuplicates: ingested.skippedDuplicates,
        clustersSummary: ingested.clustersSummary,
      };
    }

    if (!recipients.length) {
      return res.status(400).json({
        success: false,
        error: 'No eligible DH2 landlord recipients found (check cluster filter or Akoya sheet)',
        supportedClusters: DH2_CLUSTERS,
        defaultTemplates: DH2_LANDLORD_TEMPLATES,
      });
    }

    const normalized = recipients.map((r: any) => ({
      phone: String(r.phone || r),
      ownerName: r.ownerName || 'Valued Owner',
      cluster: r.cluster || cluster || 'DAMAC Hills 2',
      unitRef: r.unitRef || `${r.cluster || cluster || 'DH2'} Villa`,
      bedrooms: String(r.bedrooms || '3'),
    }));
    const isDryRun = body.dryRun === true;
    if (!isDryRun && normalized.length > 1 && body.sync !== true) {
      const job = startBackgroundOutreachJob({
        label: `Mission 1 DH2 Landlord Outreach — ${cluster || 'All Clusters'}`,
        totalRecipients: normalized.length,
        runner: () =>
          lindaMultiSimPool.dispatchRotatedOutreach({
            recipients: normalized,
            templates: Array.isArray(body.templates) ? body.templates : DH2_LANDLORD_TEMPLATES,
            dryRun: false,
            respectBusinessHours: body.respectBusinessHours !== false,
          }),
      });
      return res.status(202).json({
        success: true,
        asyncJob: true,
        data: {
          campaign: job.label,
          antiBanPacing: '35–65s Gaussian Jitter across 9 Hunter SIMs (18/hr cap per SIM; +971505760056 hard-protected)',
          ingestionSummary,
          ...job,
        },
      });
    }
    const result = await lindaMultiSimPool.dispatchRotatedOutreach({
      recipients: normalized,
      templates: Array.isArray(body.templates) ? body.templates : DH2_LANDLORD_TEMPLATES,
      dryRun: isDryRun,
      respectBusinessHours: body.respectBusinessHours !== false,
    });
    res.json({
      success: true,
      data: {
        campaign: `Mission 1 DH2 Landlord Outreach — ${cluster || 'All Clusters'}`,
        antiBanPacing: '35–65s Gaussian Jitter across 9 Hunter SIMs (18/hr cap per SIM; +971505760056 hard-protected)',
        ingestionSummary,
        ...result,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'DH2 launch failed' });
  }
};

export const ingestLandlordReply = async (req: Request, res: Response) => {
  try {
    const { hunterSimPhone, landlordPhone, landlordName, message, cluster, unitNumber, bedrooms } = req.body || {};
    if (!hunterSimPhone || !landlordPhone || !message) {
      return res.status(400).json({
        success: false,
        error: 'hunterSimPhone, landlordPhone, and message are required',
      });
    }
    const result = await processLandlordAvailabilityReply({
      hunterSimPhone: String(hunterSimPhone),
      landlordPhone: String(landlordPhone),
      landlordName: landlordName ? String(landlordName) : undefined,
      message: String(message),
      cluster: cluster ? String(cluster) : undefined,
      unitNumber: unitNumber ? String(unitNumber) : undefined,
      bedrooms: bedrooms ? Number(bedrooms) : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Landlord reply sync failed' });
  }
};

export const routeInboundTenantViewing = async (req: Request, res: Response) => {
  try {
    const { fromPhone, message, tenantName, receivedOnLine, preferredDate } = req.body || {};
    if (!fromPhone || !message) {
      return res.status(400).json({ success: false, error: 'fromPhone and message are required' });
    }
    const result = await lindaMultiSimPool.routeInboundTenantToViewing({
      fromPhone: String(fromPhone),
      message: String(message),
      tenantName: tenantName ? String(tenantName) : undefined,
      receivedOnLine: receivedOnLine ? String(receivedOnLine) : undefined,
      preferredDate: preferredDate ? String(preferredDate) : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Viewing routing failed' });
  }
};

export const getDncSuppressionList = async (_req: Request, res: Response) => {
  try {
    const list = await listSuppressedPhones();
    res.json({ success: true, data: { total: list.length, phones: list } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'DNC fetch failed' });
  }
};

export const addDncSuppression = async (req: Request, res: Response) => {
  try {
    const { phone, reason } = req.body || {};
    if (!phone) return res.status(400).json({ success: false, error: 'phone is required' });
    const record = await suppressPhoneOptOut({ phone: String(phone), reason: reason ? String(reason) : 'manual_dnc' });
    res.status(201).json({ success: true, data: record });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'DNC suppress failed' });
  }
};

export const getMdFollowUpQueue = async (req: Request, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
    const items = await listMdPrimaryMasterQueue(status);
    res.json({ success: true, data: { total: items.length, primaryMasterPhone: '+971505760056', items } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'MD queue fetch failed' });
  }
};

export const patchMdFollowUpQueueItem = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '');
    const { status, mdNotes } = req.body || {};
    if (!id || !status) return res.status(400).json({ success: false, error: 'id and status are required' });
    const updated = await updateMdFollowUpQueueItem(id, { status, mdNotes });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'MD queue update failed' });
  }
};

export const getDueCadenceTouchesHandler = async (_req: Request, res: Response) => {
  try {
    const touches = await getDueHunterCadenceTouches();
    res.json({ success: true, data: { total: touches.length, touches } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Due cadence fetch failed' });
  }
};

export const listOutreachJobsHandler = async (req: Request, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const jobs = listOutreachJobs(limit);
  res.json({ success: true, data: { total: jobs.length, jobs } });
};

export const getOutreachJobHandler = async (req: Request, res: Response) => {
  const job = getOutreachJob(String(req.params.jobId || ''));
  if (!job) return res.status(404).json({ success: false, error: 'Outreach job not found' });
  res.json({ success: true, data: job });
};
