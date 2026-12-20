import { prisma } from '../../database.js';
import logger from '../../utils/logger.js';

const db = prisma as unknown as Record<string, any>;

export interface PermitAlertSummary {
  daysAhead: number;
  listingPermitIssues: number;
  brnExpired: number;
  brnExpiringSoon: number;
}

export interface PermitAlertResult {
  summary: PermitAlertSummary;
  listingPermitIssues: Array<{
    id: string;
    title: string | null;
    status: string;
    municipalityNumber: string | null;
    buildingPermitNumber: string | null;
    createdAt: Date;
  }>;
  brnPermitAlerts: Array<{
    id: string;
    name: string | null;
    email: string;
    role: string;
    brnNumber: string | null;
    brnExpiry: Date | null;
    status: 'expired' | 'expiring_soon';
    daysToExpiry: number;
  }>;
}

let permitAlertRunInProgress = false;

export interface PermitAlertTickResult {
  status: 'ran' | 'skipped';
  summary?: PermitAlertSummary;
}

export async function getPermitAlerts(daysAhead = 30): Promise<PermitAlertResult> {
  const parsedDaysAhead = Math.max(1, Math.min(365, Math.trunc(daysAhead || 30)));
  const now = new Date();
  const cutoff = new Date(now.getTime() + parsedDaysAhead * 24 * 60 * 60 * 1000);

  const listingPermitIssues = await db.property.findMany({
    where: {
      status: 'available',
      OR: [
        { municipalityNumber: null },
        { municipalityNumber: '' },
        { buildingPermitNumber: null },
        { buildingPermitNumber: '' },
      ],
    },
    select: {
      id: true,
      title: true,
      status: true,
      municipalityNumber: true,
      buildingPermitNumber: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  const brnExpiringOrExpired = await db.user.findMany({
    where: {
      role: { in: ['agent', 'owner'] },
      status: 'active',
      brnNumber: { not: null },
      brnExpiry: { not: null, lte: cutoff },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      brnNumber: true,
      brnExpiry: true,
    },
    orderBy: { brnExpiry: 'asc' },
    take: 200,
  });

  const brnPermitAlerts = brnExpiringOrExpired.map((agent: { brnExpiry: Date; id: string; name: string; email: string; role: string; brnNumber?: string | null }) => {
    const expiry = agent.brnExpiry as Date;
    const daysToExpiry = Math.ceil((expiry.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    return {
      ...agent,
      status: (daysToExpiry < 0 ? 'expired' : 'expiring_soon') as 'expired' | 'expiring_soon',
      daysToExpiry,
    };
  });

  return {
    summary: {
      daysAhead: parsedDaysAhead,
      listingPermitIssues: listingPermitIssues.length,
      brnExpired: brnPermitAlerts.filter((a: { status: string }) => a.status === 'expired').length,
      brnExpiringSoon: brnPermitAlerts.filter((a: { status: string }) => a.status === 'expiring_soon').length,
    },
    listingPermitIssues,
    brnPermitAlerts,
  };
}

export async function checkPermitAlertsAndLog(daysAhead = 30): Promise<PermitAlertSummary> {
  const result = await getPermitAlerts(daysAhead);

  const hasIssues =
    result.summary.listingPermitIssues > 0 ||
    result.summary.brnExpired > 0 ||
    result.summary.brnExpiringSoon > 0;

  if (!hasIssues) {
    logger.info('Permit alert scheduler check complete: no issues found', {
      daysAhead: result.summary.daysAhead,
    });
    return result.summary;
  }

  await db.activity.create({
    data: {
      type: 'compliance',
      action: 'permit_alert_snapshot',
      description: `Permit alert snapshot: listings=${result.summary.listingPermitIssues}, brnExpired=${result.summary.brnExpired}, brnExpiringSoon=${result.summary.brnExpiringSoon}`,
      metadata: {
        ...result.summary,
        generatedAt: new Date().toISOString(),
      },
    },
  });

  logger.info('Permit alert scheduler check complete: issues logged', result.summary);
  return result.summary;
}

export async function runPermitAlertSchedulerTick(daysAhead = 30): Promise<PermitAlertTickResult> {
  if (permitAlertRunInProgress) {
    logger.info('Permit alert scheduler tick skipped (previous run still active)', { daysAhead });
    return { status: 'skipped' };
  }

  permitAlertRunInProgress = true;
  try {
    const summary = await checkPermitAlertsAndLog(daysAhead);
    return { status: 'ran', summary };
  } finally {
    permitAlertRunInProgress = false;
  }
}

export function startPermitAlertScheduler(daysAhead = 30): NodeJS.Timeout {
  logger.info('Starting permit alert scheduler (daily)', { daysAhead });

  const interval = setInterval(
    async () => {
      try {
        await runPermitAlertSchedulerTick(daysAhead);
      } catch (error: any) {
        logger.error('Permit alert scheduler error', { error });
      }
    },
    24 * 60 * 60 * 1000
  );

  setTimeout(() => {
    runPermitAlertSchedulerTick(daysAhead).catch((err: any) =>
      logger.error('Initial permit alert check failed', { error: err })
    );
  }, 60_000);

  return interval;
}

export function stopPermitAlertScheduler(interval: NodeJS.Timeout): void {
  clearInterval(interval);
}
