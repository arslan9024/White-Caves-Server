/**
 * Fail-Fast Environment Validator (AEG-044)
 * Strict in production/staging; allows safe local defaults in development/test.
 */
import { PORTS } from '../../shared/contracts/ports.config';

export interface ValidatedServerEnv {
  NODE_ENV: string;
  API_PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  CORS_ALLOWED_ORIGINS: string[];
  CLOUDFLARE_TUNNEL_ID: string;
}

export function validateServerEnv(
  rawEnv: Record<string, string | undefined> = process.env
): ValidatedServerEnv {
  const nodeEnv = rawEnv.NODE_ENV || 'development';
  const isStrict = nodeEnv === 'production' || nodeEnv === 'staging';
  const errors: string[] = [];

  const apiPortRaw = rawEnv.API_PORT || rawEnv.PORT || String(PORTS.SERVER);
  const apiPort = Number(apiPortRaw);
  if (!Number.isFinite(apiPort) || apiPort <= 0) {
    errors.push(`API_PORT must be a positive integer (got "${apiPortRaw}")`);
  }

  const requireInStrict = (key: string, devFallback: string): string => {
    const val = rawEnv[key]?.trim();
    if (val) return val;
    if (isStrict) {
      errors.push(`Missing required ${nodeEnv} env var: ${key}`);
      return '';
    }
    return devFallback;
  };

  const databaseUrl = requireInStrict('DATABASE_URL', '');
  const jwtSecret = requireInStrict('JWT_SECRET', 'dev-only-jwt-secret');
  const corsRaw = requireInStrict('CORS_ALLOWED_ORIGINS', rawEnv.CORS_ORIGIN || `http://localhost:${PORTS.FRONTEND}`);
  const tunnelId = requireInStrict('CLOUDFLARE_TUNNEL_ID', '1c455631-5076-4685-aa69-64fed903b346');

  if (errors.length > 0) {
    throw new Error(`[envValidator] Startup aborted:\n - ${errors.join('\n - ')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    API_PORT: apiPort,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    CORS_ALLOWED_ORIGINS: corsRaw.split(',').map((s) => s.trim()).filter(Boolean),
    CLOUDFLARE_TUNNEL_ID: tunnelId,
  };
}
