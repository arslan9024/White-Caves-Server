import fs from 'fs';
import path from 'path';

export interface JidCacheEntry {
  exists: boolean;
  failCount: number;
  updatedAt: number;
}

const SEVEN_DAYS_MS = 7 * 86_400_000;
const DEFAULT_CACHE_PATH = path.resolve(process.cwd(), 'data/campaign-workspace/jid-validation-cache.json');

export class JidValidationCache {
  private readonly cache = new Map<string, JidCacheEntry>();
  private readonly persistPath: string | null;
  private readonly ttlMs: number;

  constructor(options: { persistPath?: string | null; ttlMs?: number } = {}) {
    this.persistPath = options.persistPath !== undefined
      ? options.persistPath
      : (process.env.NODE_ENV === 'test' ? null : DEFAULT_CACHE_PATH);
    this.ttlMs = options.ttlMs ?? SEVEN_DAYS_MS;
    this.load();
  }

  private load(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as Record<string, JidCacheEntry>;
      const now = Date.now();
      for (const [jid, entry] of Object.entries(raw)) {
        if (entry && typeof entry.updatedAt === 'number' && now - entry.updatedAt < this.ttlMs) {
          this.cache.set(jid, entry);
        }
      }
    } catch {
      // Best-effort load
    }
  }

  private save(): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const payload: Record<string, JidCacheEntry> = {};
      const now = Date.now();
      for (const [jid, entry] of this.cache.entries()) {
        if (now - entry.updatedAt < this.ttlMs) payload[jid] = entry;
      }
      fs.writeFileSync(this.persistPath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Best-effort save
    }
  }

  get(jid: string, now: number = Date.now()): JidCacheEntry | null {
    const entry = this.cache.get(jid);
    if (!entry) return null;
    if (now - entry.updatedAt >= this.ttlMs) {
      this.cache.delete(jid);
      return null;
    }
    return entry;
  }

  isQuarantined(jid: string, now: number = Date.now()): boolean {
    const entry = this.get(jid, now);
    return Boolean(entry && !entry.exists && entry.failCount >= 2);
  }

  async checkJid(
    jid: string,
    lookupFn: (targetJid: string) => Promise<Array<{ exists?: boolean }> | undefined>,
    now: number = Date.now(),
  ): Promise<{ exists: boolean; quarantined: boolean; cached: boolean }> {
    const existing = this.get(jid, now);
    if (existing && (existing.exists || existing.failCount >= 2)) {
      return { exists: existing.exists, quarantined: !existing.exists && existing.failCount >= 2, cached: true };
    }

    const res = await lookupFn(jid);
    const exists = !(Array.isArray(res) && res.length > 0 && res[0]?.exists === false);
    const prevFails = existing?.failCount ?? 0;
    const failCount = exists ? 0 : prevFails + 1;
    this.cache.set(jid, { exists, failCount, updatedAt: now });
    this.save();

    return { exists, quarantined: !exists && failCount >= 2, cached: false };
  }
}

export const jidValidationCache = new JidValidationCache();
