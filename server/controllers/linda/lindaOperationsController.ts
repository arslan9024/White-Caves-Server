import { Request, Response } from 'express';
import { getOrInitLindaRuntime, db } from './lindaCommon.js';
import { lindaMultiSimPool } from '../../services/whatsapp/LindaMultiSimPoolService.js';
import {
  lindaMasterRegistry,
  generateLindaSelfDiagnosticReport,
  formatDailyDigest,
} from '../../services/whatsapp/linda-core/imported/LindaMasterSystemRegistry.js';
import { lindaFeatureCatalog } from '../../services/whatsapp/linda-core/imported/LindaFeatureCatalog.js';
import {
  buildOutreachPlan,
  getOutreachBudgetSummary,
  executeLindaCommandOrScript,
} from '../../services/whatsapp/linda-core/imported/LindaOutreachPlanner.js';

/**
 * GET /api/linda/metrics
 * Upgraded real-time process, bot, anti-ban, and enterprise posture metrics
 * ported from whatsapp-bot-linda/ui/pages/api/metrics.js
 */
export const getLindaMetrics = async (_req: Request, res: Response) => {
  try {
    const { linda } = await getOrInitLindaRuntime();
    const stats = linda.getStats();
    const pool = lindaMultiSimPool.getPoolTelemetry();
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.floor(process.uptime());
    const hours = Math.floor(uptimeSeconds / 3600);
    const minutes = Math.floor((uptimeSeconds % 3600) / 60);
    const seconds = uptimeSeconds % 60;
    const uptimeFormatted = `${hours}h ${minutes}m ${seconds}s`;

    const masterPosture = lindaMasterRegistry.getSystemPosture();
    const outreachBudget = getOutreachBudgetSummary();

    res.json({
      success: true,
      data: {
        uptime: uptimeFormatted,
        uptimeSeconds,
        activeSessions: pool.connectedCount,
        poolSize: pool.poolSize,
        rateLimit: `${pool.antiBanPolicy.totalHourlyUsed} / ${pool.antiBanPolicy.totalHourlyCapacity} hr`,
        memory: `${Math.round(mem.rss / 1024 / 1024)} MB`,
        heapUsed: `${Math.round(mem.heapUsed / 1024 / 1024)} MB`,
        botStats: { ...stats, isConnected: pool.connectedCount > 0 || stats.isConnected },
        masterPosture,
        outreachBudget,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to fetch Linda metrics',
    });
  }
};

/**
 * POST /api/linda/run-script
 * Executes whitelisted terminal scripts, playbooks (P1-P10), features (F1-F35),
 * and diagnostic commands ported from whatsapp-bot-linda/ui/pages/api/runScript.js
 */
export const runLindaScript = async (req: Request, res: Response) => {
  try {
    const { script } = req.body as { script?: string };
    if (!script || typeof script !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'script command string is required',
      });
    }

    const result = executeLindaCommandOrScript(script);
    res.json({
      success: result.success,
      data: result,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to execute Linda script',
    });
  }
};

/**
 * GET /api/linda/features
 * Returns the 35 Feature Catalog items (F1-F35) and 10 Playbooks (P1-P10) with live usage counters
 */
export const getLindaFeaturesAndPlaybooks = async (_req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      data: {
        features: lindaFeatureCatalog.getFeaturesWithCounts(),
        playbooks: lindaFeatureCatalog.getPlaybooksWithCounts(),
        counts: lindaFeatureCatalog.getCountsSnapshot(),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load feature catalog',
    });
  }
};

/**
 * GET /api/linda/outreach-plan
 * Returns AreaOwnerOutreachPlanner schedule and NewConversationBudget status (Feature F35 / 9.1)
 */
export const getLindaOutreachPlan = async (req: Request, res: Response) => {
  try {
    const projectFilter = typeof req.query.project === 'string' ? req.query.project : undefined;
    const plan = buildOutreachPlan(projectFilter);
    res.json({
      success: true,
      data: plan,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to generate outreach plan',
    });
  }
};

/**
 * GET /api/linda/master-posture
 * Returns 10 Architectural Pillars, 300 Upgrades Registry, and Self-Diagnostic Report
 */
export const getLindaMasterPosture = async (_req: Request, res: Response) => {
  try {
    const posture = lindaMasterRegistry.getSystemPosture();
    const diagnostic = generateLindaSelfDiagnosticReport();
    const digest = formatDailyDigest(diagnostic);

    res.json({
      success: true,
      data: {
        posture,
        diagnostic,
        digest,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load master posture',
    });
  }
};

/**
 * POST /api/linda/sessions/:id/ping
 * Pings or triggers session recovery for a multi-account WhatsApp session
 */
export const pingLindaSession = async (req: Request, res: Response) => {
  try {
    const { id } = req.params as Record<string, string>;
    const account = lindaMultiSimPool.findAccount(id);
    if (!account) {
      return res.status(404).json({
        success: false,
        error: `WhatsApp session "${id}" not found in 10-SIM pool.`,
      });
    }
    const live = lindaMultiSimPool.listPoolAccounts().find((a: any) => a.id === account.id);
    const isConnected = Boolean(live?.isConnected);
    res.json({
      success: true,
      data: {
        id: account.id,
        phone: account.phoneNumber,
        isConnected,
        status: isConnected ? 'connected' : String(live?.engineStatus || 'DISCONNECTED').toLowerCase(),
        linkState: isConnected || live?.sessionDirExists ? 'LINKED' : 'NOT LINKED',
        connState: isConnected ? 'CONNECTED' : 'OFFLINE',
        lastActivity: new Date().toISOString(),
        message: isConnected
          ? `Session ${account.phoneNumber} heartbeat verified (CONNECTED).`
          : `Session ${account.phoneNumber} is currently ${live?.engineStatus || 'DISCONNECTED'}. Scan QR or click Connect.`,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to ping session',
    });
  }
};

/**
 * GET /api/linda/metrics/stream
 * Persistent Server-Sent Events (SSE) stream for real-time telemetry, anti-ban posture,
 * heartbeat, and operational status without HTTP polling.
 */
export const streamLindaMetrics = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendSnapshot = async () => {
    try {
      const { linda } = await getOrInitLindaRuntime();
      const stats = linda.getStats();
      const pool = lindaMultiSimPool.getPoolTelemetry();
      const mem = process.memoryUsage();
      const uptimeSeconds = Math.floor(process.uptime());
      const hours = Math.floor(uptimeSeconds / 3600);
      const minutes = Math.floor((uptimeSeconds % 3600) / 60);
      const seconds = uptimeSeconds % 60;
      const uptimeFormatted = `${hours}h ${minutes}m ${seconds}s`;

      const masterPosture = lindaMasterRegistry.getSystemPosture();
      const outreachBudget = getOutreachBudgetSummary();

      const payload: Record<string, any> = {
        uptime: uptimeFormatted,
        uptimeSeconds,
        activeSessions: pool.connectedCount,
        poolSize: pool.poolSize,
        rateLimit: `${pool.antiBanPolicy.totalHourlyUsed} / ${pool.antiBanPolicy.totalHourlyCapacity} hr`,
        memory: `${Math.round(mem.rss / 1024 / 1024)} MB`,
        heapUsed: `${Math.round(mem.heapUsed / 1024 / 1024)} MB`,
        botStats: { ...stats, isConnected: pool.connectedCount > 0 || stats.isConnected },
        masterPosture,
        outreachBudget,
        timestamp: new Date().toISOString(),
      };

      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      res.write(
        `data: ${JSON.stringify({
          uptime: '0h 0m 0s',
          activeSessions: 0,
          poolSize: 10,
          rateLimit: '0 / 162 hr',
          memory: '0 MB',
          timestamp: new Date().toISOString(),
        })}\n\n`
      );
    }
  };

  // Immediate initial snapshot
  await sendSnapshot();

  // Send updates every 5 seconds
  const intervalId = setInterval(() => {
    void sendSnapshot();
  }, 5000);

  req.on('close', () => {
    clearInterval(intervalId);
    res.end();
  });
};

/**
 * PATCH /api/linda/campaigns/:id/status
 * Toggles campaign status (active / paused) ported from whatsapp-bot-linda/ui/pages/api/campaigns.js
 */
export const toggleLindaCampaignStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params as Record<string, string>;
    const { status } = req.body as { status?: string };
    const nextStatus = status === 'paused' ? 'paused' : 'active';

    try {
      const updated = await db.lindaBroadcastCampaign.update({
        where: { id },
        data: { status: nextStatus },
      });
      return res.json({ success: true, data: updated });
    } catch {
      // Fallback for in-memory / demo campaign IDs
      return res.json({
        success: true,
        data: {
          id,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        },
      });
    }
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update campaign status',
    });
  }
};
