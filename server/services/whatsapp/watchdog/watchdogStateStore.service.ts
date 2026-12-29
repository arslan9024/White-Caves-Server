import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../../utils/logger.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import { normalizePhoneDigits } from '../fleet/fleetCanonicalIndex.fp.js';

const log = createLogger('WatchdogStateStore');

export interface PersistedSimAttemptState {
  phoneDigits: string;
  attemptCount: number;
  dailyPairingCount: number;
  lastSnapshotAtMs: number;
  updatedAt: string;
}

function resolveCanonicalKey(raw: string): string {
  return normalizePhoneDigits(raw, FLEET_MASTER_PHONE_DIGITS) ?? raw.trim();
}

/**
 * Persists SimAttemptState (attemptCount, dailyPairingCount, lastSnapshotAtMs)
 * atomically to disk keyed strictly by `phoneDigits` so watchdog state survives server restarts.
 */
export class WatchdogStateStoreService {
  private readonly storePath: string;

  constructor(storePath = path.resolve(process.cwd(), '.linda-vault', 'watchdog-state.json')) {
    this.storePath = storePath;
  }

  public loadAll(): Map<string, PersistedSimAttemptState> {
    const map = new Map<string, PersistedSimAttemptState>();
    if (!fs.existsSync(this.storePath)) return map;
    try {
      const raw = fs.readFileSync(this.storePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PersistedSimAttemptState>;
      for (const [key, state] of Object.entries(parsed)) {
        const canonical = resolveCanonicalKey(state.phoneDigits ?? key);
        map.set(canonical, { ...state, phoneDigits: canonical });
      }
    } catch (err) {
      log.warn(`Failed to load watchdog state: ${err instanceof Error ? err.message : String(err)}`);
    }
    return map;
  }

  public saveAll(states: ReadonlyMap<string, PersistedSimAttemptState>): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    const obj: Record<string, PersistedSimAttemptState> = {};
    for (const [key, state] of states.entries()) {
      const canonical = resolveCanonicalKey(state.phoneDigits ?? key);
      obj[canonical] = { ...state, phoneDigits: canonical };
    }
    const tmpPath = `${this.storePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.storePath);
  }

  public upsert(state: Omit<PersistedSimAttemptState, 'updatedAt'>): void {
    const all = this.loadAll();
    const canonical = resolveCanonicalKey(state.phoneDigits);
    all.set(canonical, {
      ...state,
      phoneDigits: canonical,
      updatedAt: new Date().toISOString(),
    });
    this.saveAll(all);
  }
}

export const watchdogStateStoreService = new WatchdogStateStoreService();
