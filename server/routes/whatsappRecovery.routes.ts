import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { loadPoolAccountsConfig, normalizePhoneDigits } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { maskSessionId, validateSessionId, type SnapshotTier } from '../services/whatsapp/recovery/sessionVault.fp.js';
import { resolveCanonicalSessionId } from '../services/whatsapp/recovery/sessionIdCodec.fp.js';

function parseRecoverySessionId(raw: unknown, res: Response): string | null {
  try {
    const sessionId = resolveCanonicalSessionId(String(raw ?? ''));
    if (!validateSessionId(sessionId)) {
      res.status(400).json({ success: false, error: 'Invalid sessionId format' });
      return null;
    }
    return sessionId;
  } catch (err) {
    res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'Invalid sessionId format' });
    return null;
  }
}

const router = Router();

/**
 * GET /api/whatsapp/sessions/vault-status
 * Returns 3-generation vault status for all configured SIMs.
 */
router.get('/vault-status', (_req: Request, res: Response) => {
  try {
    const accounts = loadPoolAccountsConfig();
    const sessions = accounts.map((acc) => {
      const digits = normalizePhoneDigits(acc.phoneNumber);
      const sessionId = acc.sessionId || `session-${digits}`;
      const vault = sessionVaultService.getVaultStatus(sessionId);
      return {
        id: acc.id,
        displayName: acc.displayName,
        sessionId,
        maskedSessionId: maskSessionId(sessionId),
        hasGolden: vault.hasGolden,
        hasLatest: vault.hasLatest,
        hasPrevious: vault.hasPrevious,
        golden: vault.golden ?? null,
        latest: vault.latest ?? null,
        previous: vault.previous ?? null,
      };
    });
    res.status(200).json({ success: true, data: { sessions } });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/whatsapp/sessions/:sessionId/snapshot
 * Triggers a manual 'latest' or 'golden' snapshot for a SIM.
 */
router.post('/:sessionId/snapshot', async (req: Request, res: Response) => {
  const sessionId = parseRecoverySessionId(req.params.sessionId, res);
  if (!sessionId) return;
  const tier = req.body?.tier === 'golden' ? 'golden' : 'latest';
  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
  try {
    const meta = await sessionVaultService.createSnapshot(sessionId, sessionDir, tier);
    res.status(200).json({ success: true, data: { sessionId: maskSessionId(sessionId), meta } });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/whatsapp/sessions/:sessionId/restore
 * Restores a SIM's active session directory from 'latest', 'previous', or 'golden'.
 */
router.post('/:sessionId/restore', async (req: Request, res: Response) => {
  const sessionId = parseRecoverySessionId(req.params.sessionId, res);
  if (!sessionId) return;
  const rawTier = req.body?.tier;
  const tier: SnapshotTier =
    rawTier === 'golden' || rawTier === 'previous' || rawTier === 'latest' ? rawTier : 'latest';
  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
  try {
    const result = await sessionVaultService.restoreSnapshot(sessionId, sessionDir, tier);
    res.status(200).json({ success: true, data: { sessionId: maskSessionId(sessionId), ...result } });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * GET /api/whatsapp/sessions/health
 * Returns 200 if at least 1 SIM is connected, 503 otherwise.
 */
router.get('/health', (_req: Request, res: Response) => {
  const sims = lindaMultiSimPool.getVaultHealth();
  const connectedCount = sims.filter((s) => s.isConnected).length;
  res.status(connectedCount > 0 ? 200 : 503).json({
    success: connectedCount > 0,
    data: { connectedCount, totalSims: sims.length, sims },
  });
});

/**
 * GET /api/whatsapp/sessions/:sessionId/verify
 * Dry-run integrity check (tar -tzf + SHA-256) for a SIM's snapshot.
 */
router.get('/:sessionId/verify', async (req: Request, res: Response) => {
  const sessionId = parseRecoverySessionId(req.params.sessionId, res);
  if (!sessionId) return;
  const rawTier = req.query.tier;
  const tier: SnapshotTier =
    rawTier === 'golden' || rawTier === 'previous' || rawTier === 'latest' ? rawTier : 'latest';
  try {
    const result = await sessionVaultService.verifySnapshot(sessionId, tier);
    res.status(result.ok ? 200 : 422).json({ success: result.ok, data: { sessionId: maskSessionId(sessionId), tier, ...result } });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
