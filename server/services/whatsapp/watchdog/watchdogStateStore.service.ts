import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('WatchdogStateStore');

export interface PersistedSimAttemptState {
  simId: string;
  attemptCount: number;
  dailyPairingCount: number;
  lastSnapshotAtMs: number;
  updatedAt: string;
}

/**
 * Persists SimAttemptState (attemptCount, dailyPairingCount, lastSnapshotAtMs)
 * atomically to disk so watchdog state survives server restarts.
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
      for (const [simId, state] of Object.entries(parsed)) {
        map.set(simId, state);
      }
    } catch (err) {
      log.warn(`Failed to load watchdog state: ${err instanceof Error ? err.message : String(err)}`);
    }
    return map;
  }

  public saveAll(states: ReadonlyMap<string, PersistedSimAttemptState>): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    const obj: Record<string, PersistedSimAttemptState> = {};
    for (const [simId, state] of states.entries()) {
      obj[simId] = state;
    }
    const tmpPath = `${this.storePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.storePath);
  }

  public upsert(state: Omit<PersistedSimAttemptState, 'updatedAt'>): void {
    const all = this.loadAll();
    all.set(state.simId, {
      ...state,
      updatedAt: new Date().toISOString(),
    });
    this.saveAll(all);
  }
}

export const watchdogStateStoreService = new WatchdogStateStoreService();
