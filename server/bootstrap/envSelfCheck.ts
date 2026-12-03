import logger from '../utils/logger.js';

export const REQUIRED_ENV_KEYS = ['DATABASE_URL', 'JWT_SECRET'] as const;

export function checkRequiredEnvKeys(env: Record<string, string | undefined> = process.env): {
  ok: boolean;
  missing: string[];
} {
  const missing = REQUIRED_ENV_KEYS.filter((key: any) => !env[key] || !String(env[key]).trim());
  if (missing.length > 0) {
    logger.warn(`[StartupSelfCheck] Missing required keys in secrets/.env: ${missing.join(', ')}`);
  }
  return { ok: missing.length === 0, missing };
}
