export interface SimCandidate {
  id: string;
  phoneNumber: string;
  status: string;
  active?: boolean;
}

export interface TransientPartitionResult<T> {
  requeueable: T[];
  permanent: T[];
}

const TRANSIENT_ERROR_PATTERNS = [
  /timeout/i,
  /ETIMEDOUT/i,
  /ECONNRESET/i,
  /ECONNREFUSED/i,
  /Protocol error/i,
  /Target closed/i,
  /Session closed/i,
  /Execution context was destroyed/i,
  /rate limit/i,
  /\b429\b/,
  /\b503\b/,
  /SIM_UNAVAILABLE/i,
];

const HEALTHY_SIM_STATUSES = new Set(['CONNECTED', 'READY', 'ONLINE']);

export function isTransientSendError(errorMessage: string): boolean {
  if (!errorMessage) return false;
  return TRANSIENT_ERROR_PATTERNS.some((pattern) => pattern.test(errorMessage));
}

export function selectHealthySimForCampaign(
  sims: SimCandidate[],
  startIndex = 0
): { id: string; phoneNumber: string } | null {
  if (sims.length === 0) return null;
  const offset = ((startIndex % sims.length) + sims.length) % sims.length;
  for (let i = 0; i < sims.length; i += 1) {
    const sim = sims[(offset + i) % sims.length];
    if (sim.active === false) continue;
    if (HEALTHY_SIM_STATUSES.has(String(sim.status).toUpperCase())) {
      return { id: sim.id, phoneNumber: sim.phoneNumber };
    }
  }
  return null;
}

export function partitionTransientFailures<
  T extends { status: string; error?: string | null }
>(items: T[]): TransientPartitionResult<T> {
  const requeueable: T[] = [];
  const permanent: T[] = [];

  for (const item of items) {
    if (String(item.status).toUpperCase() === 'FAILED' && isTransientSendError(item.error ?? '')) {
      requeueable.push(item);
    } else {
      permanent.push(item);
    }
  }

  return { requeueable, permanent };
}
