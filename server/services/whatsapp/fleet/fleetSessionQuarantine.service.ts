/**
 * fleetSessionQuarantine.service.ts — Dead token archiving & needsPairing transition.
 * Moves expired `.wwebjs_auth/session-<simId>` into `.wwebjs_auth/.retired/<simId>-<ts>`,
 * preserves `.wwebjs_auth_backups/<simId>`, and emits `whatsapp:fleet:update`.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveSimSessionDir } from './fleetChromiumHygiene.fp.js';

export interface QuarantineResult {
  simId: string;
  quarantined: boolean;
  retiredPath: string | null;
  reason: string;
}

export interface FleetQuarantineNotifier {
  emitFleetUpdate(payload: { simId: string; status: 'NEEDS_PAIRING'; reason: string }): void;
}

export class FleetSessionQuarantineService {
  constructor(
    private readonly authRoot = path.resolve(process.cwd(), '.wwebjs_auth'),
    private readonly notifier?: FleetQuarantineNotifier,
  ) {}

  async quarantineExpiredSession(simId: string, reason: string): Promise<QuarantineResult> {
    const sessionDir = resolveSimSessionDir(this.authRoot, simId);
    const retiredRoot = path.join(this.authRoot, '.retired');
    const retiredPath = path.join(retiredRoot, `${simId}-${Date.now()}`);

    try {
      await fs.access(sessionDir);
    } catch {
      this.notifier?.emitFleetUpdate({ simId, status: 'NEEDS_PAIRING', reason });
      return { simId, quarantined: false, retiredPath: null, reason };
    }

    await fs.mkdir(retiredRoot, { recursive: true });
    await fs.rename(sessionDir, retiredPath);
    this.notifier?.emitFleetUpdate({ simId, status: 'NEEDS_PAIRING', reason });

    return { simId, quarantined: true, retiredPath, reason };
  }
}
