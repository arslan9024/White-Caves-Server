/**
 * Browser-safe & Node-safe Port & Origin Helper (AEG-044 / TURING-CENTRAL-SECRETS-018)
 * Canonical defaults aligned with White-Caves/secrets/ports.ts.
 */
export type ServiceRole = 'server' | 'frontend' | 'web' | 'aegis' | 'mobile';

const readEnvPort = (key: string, fallback: number): number => {
  const raw = typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const PORTS = {
  SERVER: readEnvPort('PORT', readEnvPort('API_PORT', 5000)),
  FRONTEND: readEnvPort('FRONTEND_PORT', 5173),
  WEB: readEnvPort('WEB_PORT', 3001),
  AEGIS_UI: readEnvPort('AEGIS_UI_PORT', 3333),
  MOBILE: readEnvPort('MOBILE_PORT', 8081),
} as const;

export const getServiceOrigin = (role: ServiceRole, override?: string): string => {
  if (override && override.trim().length > 0) return override.trim().replace(/\/+$/, '');
  switch (role) {
    case 'server': return `http://127.0.0.1:${PORTS.SERVER}`;
    case 'frontend': return `http://localhost:${PORTS.FRONTEND}`;
    case 'web': return `http://localhost:${PORTS.WEB}`;
    case 'aegis': return `http://localhost:${PORTS.AEGIS_UI}`;
    case 'mobile': return `http://localhost:${PORTS.MOBILE}`;
  }
};

export const buildLocalCorsOrigins = (): string[] => {
  const ports = [PORTS.WEB, PORTS.SERVER, PORTS.FRONTEND];
  return ports.flatMap((p) => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]);
};
