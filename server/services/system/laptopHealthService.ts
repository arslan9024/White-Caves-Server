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

const normalizeHost = (raw?: string | null): string =>
  String(raw || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');

const isPublicWhiteCavesHost = (host: string): boolean =>
  /(^|\.)whitecaves\.com$/i.test(host);

export function detectTunnelState(req?: Request): {
  status: 'CONNECTED' | 'STANDALONE';
  publicHost: string;
  viaCloudflared: boolean;
} {
  const cfRay = req?.headers['cf-ray'];
  const forwardedHost = normalizeHost(
    String(req?.headers['x-forwarded-host'] || req?.get?.('host') || '')
  );
  const envActive = process.env.CF_TUNNEL_ACTIVE === 'true';
  const viaCloudflared =
    Boolean(cfRay) || envActive || isPublicWhiteCavesHost(forwardedHost);
  const envPublicHost = normalizeHost(
    process.env.CF_TUNNEL_PUBLIC_HOST ||
      process.env.PUBLIC_API_URL ||
      process.env.PUBLIC_SERVER_URL
  );
  const publicHost =
    (isPublicWhiteCavesHost(forwardedHost) ? forwardedHost : '') ||
    envPublicHost ||
    'api.whitecaves.com';

  return {
    status: viaCloudflared ? 'CONNECTED' : 'STANDALONE',
    publicHost,
    viaCloudflared,
  };
}

const HEALTH_COUNT_CACHE_TTL_MS = 10_000;
let cachedHealthCounts: {
  expiresAt: number;
  activeAvailableUnits: number;
  campaignQueueCount: number;
} | null = null;

export async function getLaptopHealthSnapshot(req?: Request): Promise<LaptopHealthSnapshot> {
  const dbStart = Date.now();
  let dbStatus: 'CONNECTED' | 'DEGRADED' = 'CONNECTED';
  let activeAvailableUnits = 0;
  let campaignQueueCount = 0;

  try {
    await prisma.property.findFirst({ select: { id: true } });
    const now = Date.now();
    if (cachedHealthCounts && cachedHealthCounts.expiresAt > now) {
      activeAvailableUnits = cachedHealthCounts.activeAvailableUnits;
      campaignQueueCount = cachedHealthCounts.campaignQueueCount;
    } else {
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
      cachedHealthCounts = {
        expiresAt: now + HEALTH_COUNT_CACHE_TTL_MS,
        activeAvailableUnits,
        campaignQueueCount,
      };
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
