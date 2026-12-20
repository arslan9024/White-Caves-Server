// server/services/whatsapp/reconcileFleetSession.service.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  FLEET_AUTH_DIR,
  FLEET_DEVICE_STATUS_DIR,
  FLEET_MASTER_SESSION_ID,
} from './fleet.constants.js';
import { promoteSimReadyState } from './promoteSimReadyState.js';
import { getCanonicalMasterDigits } from './sessionIdCodec.fp.js';
import type { ReconcileSessionResult } from './fleet.types.js';

/**
 * Reconciles master session state on boot or reconnect:
 * if `.wwebjs_auth/session-master` exists or `device-status/<master>.json` has `deviceLinked: true`,
 * atomically promotes to READY with canonical `session-master` ID.
 */
export async function reconcileMasterSessionOnBoot(): Promise<ReconcileSessionResult> {
  const masterDigits = getCanonicalMasterDigits();
  const statusPath = path.resolve(process.cwd(), FLEET_DEVICE_STATUS_DIR, `${masterDigits}.json`);
  const authPath = path.resolve(process.cwd(), FLEET_AUTH_DIR, FLEET_MASTER_SESSION_ID);

  let deviceLinked = false;
  try {
    const raw = await fs.readFile(statusPath, 'utf8');
    const parsed = JSON.parse(raw) as { deviceLinked?: boolean };
    deviceLinked = Boolean(parsed.deviceLinked);
  } catch {
    deviceLinked = false;
  }

  let authExists = false;
  try {
    await fs.access(authPath);
    authExists = true;
  } catch {
    authExists = false;
  }

  if (deviceLinked || authExists) {
    await promoteSimReadyState(FLEET_MASTER_SESSION_ID);
    return {
      ok: true,
      status: 'READY',
      sessionId: FLEET_MASTER_SESSION_ID,
      reconciled: true,
    };
  }

  return {
    ok: true,
    status: 'NEEDS_PAIRING',
    sessionId: FLEET_MASTER_SESSION_ID,
    reconciled: false,
  };
}
