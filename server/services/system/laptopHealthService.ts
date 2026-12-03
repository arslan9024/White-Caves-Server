import type { Request } from 'express';
import { prisma } from '../../database.js';
import { lindaMultiSimPool } from '../whatsapp/LindaMultiSimPoolService.js';

export type LindaSessionState = 'CONNECTED' | 'QR_REQUIRED' | 'DISCONNECTED';

export interface LaptopHealthSnapshot {
  status: 'OK' | 'DEGRADED';
  service: 'white-caves-server';
  timestamp: string;
  uptimeSeconds: number;
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
  database: {
    status: 'CONNECTED' | 'DEGRADED';
    latencyMs: number;
  };
  tunnel: {
    status: 'CONNECTED' | 'STANDALONE';
    publicHost: string;
    viaCloudflared: boolean;
  };
  linda: {
    status: LindaSessionState;
    connectedSims: number;
    totalSims: number;
  };
  dh2: {
    activeAvailableUnits: number;
    campaignQueueCount: number;
    masterCampaignPaused: boolean;
  };
}

let masterCampaignPaused = false;
let masterPauseUpdatedAt: string | null = null;

export function isMasterCampaignPaused(): boolean {
  return masterCampaignPaused;
}

export function getMasterPauseState(): { masterCampaignPaused: boolean; updatedAt: string | null } {
  return { masterCampaignPaused, updatedAt: masterPauseUpdatedAt };
}

export function setMasterCampaignPaused(paused: boolean): {
  masterCampaignPaused: boolean;
  updatedAt: string;
} {
  masterCampaignPaused = paused;
  masterPauseUpdatedAt = new Date().toISOString();
  return { masterCampaignPaused, updatedAt: masterPauseUpdatedAt };
}

export function deriveLindaSessionState(): {
  status: LindaSessionState;
  connectedSims: number;
  totalSims: number;
} {
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const connectedSims = accounts.filter((a) => Boolean(a.isConnected)).length;
  if (connectedSims > 0) {
    return { status: 'CONNECTED', connectedSims, totalSims: accounts.length };
  }
  const hasQrPending = accounts.some((a) => {
    const rec = a as unknown as Record<string, unknown>;
    return Boolean(rec.hasQr || rec.qrDataUrl) || rec.status === 'qr_ready' || rec.status === 'initializing';
  });
  return {
    status: hasQrPending ? 'QR_REQUIRED' : 'DISCONNECTED',
    connectedSims: 0,
    totalSims: accounts.length,
  };
}

export function detectTunnelState(req?: Request): {
  status: 'CONNECTED' | 'STANDALONE';
  publicHost: string;
  viaCloudflared: boolean;
} {
  const cfRay = req?.headers['cf-ray'];
  const forwardedHost = String(req?.headers['x-forwarded-host'] || req?.get?.('host') || '');
  const envActive = process.env.CF_TUNNEL_ACTIVE === 'true';
  const viaCloudflared = Boolean(cfRay) || envActive || forwardedHost.includes('server.whitecaves.com');
  return {
    status: viaCloudflared ? 'CONNECTED' : 'STANDALONE',
    publicHost: process.env.PUBLIC_SERVER_URL?.replace(/^https?:\/\//, '') || 'server.whitecaves.com',
    viaCloudflared,
  };
}

export async function getLaptopHealthSnapshot(req?: Request): Promise<LaptopHealthSnapshot> {
  const dbStart = Date.now();
  let dbStatus: 'CONNECTED' | 'DEGRADED' = 'CONNECTED';
  let activeAvailableUnits = 0;
  let campaignQueueCount = 0;

  try {
    await prisma.property.count();
    try {
      activeAvailableUnits = await prisma.property.count({
        where: { status: { in: ['Available', 'AVAILABLE', 'available'] } },
      });
    } catch {
      activeAvailableUnits = 0;
    }
    try {
      const db = prisma as unknown as {
        lindaBroadcastCampaign?: { count: (args?: unknown) => Promise<number> };
      };
      if (db.lindaBroadcastCampaign?.count) {
        campaignQueueCount = await db.lindaBroadcastCampaign.count({
          where: { status: { in: ['active', 'queued', 'scheduled', 'running'] } },
        });
      }
    } catch {
      campaignQueueCount = 0;
    }
  } catch {
    dbStatus = 'DEGRADED';
  }

  const latencyMs = Date.now() - dbStart;
  const mem = process.memoryUsage();
  const linda = deriveLindaSessionState();
  const tunnel = detectTunnelState(req);

  return {
    status: dbStatus === 'CONNECTED' ? 'OK' : 'DEGRADED',
    service: 'white-caves-server',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    memory: {
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
    },
    database: { status: dbStatus, latencyMs },
    tunnel,
    linda,
    dh2: {
      activeAvailableUnits,
      campaignQueueCount,
      masterCampaignPaused,
    },
  };
}

export function renderRootStatusHtml(s: LaptopHealthSnapshot): string {
  const badge = (ok: boolean, label: string) =>
    `<span style="padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;background:${
      ok ? '#064e3b;color:#6ee7b7' : '#7f1d1d;color:#fca5a5'
    }">${label}</span>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>White Caves Server</title></head>
<body style="margin:0;background:#0F172A;color:#F8FAFC;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px">
<main style="max-width:560px;width:100%;background:#1E293B;border:1px solid #334155;border-radius:16px;padding:24px">
<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
<h1 style="margin:0;font-size:18px;letter-spacing:.02em">WHITE CAVES SERVER</h1>
${badge(s.status === 'OK', s.status)}
</div>
<dl style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0;font-size:13px">
<div><dt style="color:#94A3B8">Database</dt><dd style="margin:4px 0 0">${badge(s.database.status === 'CONNECTED', `${s.database.status} (${s.database.latencyMs}ms)`)}</dd></div>
<div><dt style="color:#94A3B8">Cloudflare Tunnel</dt><dd style="margin:4px 0 0">${badge(s.tunnel.viaCloudflared, s.tunnel.status)}</dd></div>
<div><dt style="color:#94A3B8">Linda WhatsApp</dt><dd style="margin:4px 0 0">${badge(s.linda.status === 'CONNECTED', `${s.linda.status} (${s.linda.connectedSims}/${s.linda.totalSims})`)}</dd></div>
<div><dt style="color:#94A3B8">DH2 Inventory & Queue</dt><dd style="margin:4px 0 0">${s.dh2.activeAvailableUnits} units · ${s.dh2.campaignQueueCount} queued · ${s.dh2.masterCampaignPaused ? 'PAUSED' : 'ACTIVE'}</dd></div>
<div><dt style="color:#94A3B8">Uptime</dt><dd style="margin:4px 0 0">${s.uptimeSeconds}s</dd></div>
<div><dt style="color:#94A3B8">Memory (RSS / Heap)</dt><dd style="margin:4px 0 0">${s.memory.rssMb} MB / ${s.memory.heapUsedMb} MB</dd></div>
</dl>
<p style="margin:16px 0 0;font-size:11px;color:#64748B">AEG-043-P privacy-masked · ${s.timestamp}</p>
</main></body></html>`;
}
