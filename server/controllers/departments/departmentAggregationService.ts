/**
 * Department KPI Aggregation Service
 * Queries Prisma database to compute real-time sales, finance, and HR metrics with caching.
 */

import { prisma } from '../../database.js';
import { cacheService } from '../../services/CacheService.js';
import { COLORS, lastNMonths } from './departmentCommon.js';
import { getHRData } from './departmentHrAggregator.js';
export { getHRData };

export async function getSalesData(): Promise<Record<string, unknown>> {
  const months = lastNMonths(6);

  const [totalLeads, wonLeads, leadsBySource, monthlyCommissions] = await Promise.all([
    // Total leads
    prisma.lead.count(),

    // Won leads
    prisma.lead.count({ where: { status: 'won' } }),

    // Leads grouped by source
    prisma.lead.groupBy({
      by: ['source'],
      _count: { _all: true },
      orderBy: { _count: { source: 'desc' } },
    }),

    // Monthly commission revenue (as a proxy for monthly sales)
    Promise.all(
      months.map(({ start, end }: any) =>
        prisma.commission.aggregate({
          where: {
            status: { in: ['paid', 'approved'] },
            createdAt: { gte: start, lte: end },
          },
          _sum: { amount: true },
        })
      )
    ),
  ]);

  const activeDeals = await prisma.lead.count({
    where: { status: { in: ['hot', 'warm', 'qualified', 'contacted'] } },
  });

  const conversionRate =
    totalLeads > 0 ? parseFloat(((wonLeads / totalLeads) * 100).toFixed(2)) : 0;

  // Map lead sources to chart format (top 5 + "Other")
  const sourceMap: Record<string, number> = {};
  for (const row of leadsBySource) {
    sourceMap[row.source] = row._count._all;
  }

  const sourceLabels: Record<string, string> = {
    direct: 'Direct',
    whatsapp: 'WhatsApp',
    website: 'Website',
    phone: 'Phone',
    referral: 'Referral',
    marketing: 'Marketing',
  };

  const leadSourceEntries = Object.entries(sourceMap)
    .sort((a: any, b: any) => b[1] - a[1])
    .slice(0, 5);

  const leadSources = leadSourceEntries.map(([source, value]: any, i: any) => ({
    label: sourceLabels[source] || source.charAt(0).toUpperCase() + source.slice(1),
    value,
    color: COLORS[i % COLORS.length],
  }));

  // Monthly revenue from commissions
  const monthlyRevenue = monthlyCommissions[monthlyCommissions.length - 1]._sum.amount ?? 0;

  const monthlySales = months.map(({ label }: any, i: any) => ({
    label,
    value: monthlyCommissions[i]._sum.amount ?? 0,
  }));

  return {
    code: 'SALES',
    name: 'Sales & Leasing',
    departmentCode: 'SALES',
    departmentName: 'Sales & Leasing',
    totalLeads,
    activeDeals,
    conversionRate,
    monthlyRevenue,
    leadSources,
    monthlySales,
    kpis: [
      {
        id: 'total_leads',
        label: 'Total Leads',
        value: totalLeads,
        unit: 'leads',
        trend: 'up' as const,
      },
      {
        id: 'active_deals',
        label: 'Active Deals',
        value: activeDeals,
        unit: 'deals',
        trend: 'up' as const,
      },
      {
        id: 'conversion_rate',
        label: 'Conversion Rate',
        value: conversionRate,
        unit: '%',
        trend: 'up' as const,
      },
      {
        id: 'monthly_revenue',
        label: 'Monthly Revenue',
        value: monthlyRevenue,
        unit: 'AED',
        trend: 'up' as const,
      },
    ],
    summary: {
      totalRecords: totalLeads,
      activeRecords: activeDeals,
      inactiveRecords: totalLeads - activeDeals,
      lastUpdated: new Date().toISOString(),
    },
    trends: monthlySales.map((m: any) => ({ date: m.label, value: m.value, label: m.label })),
    lastFetch: Date.now(),
  };
}

export async function getFinanceData(): Promise<Record<string, unknown>> {
  const months = lastNMonths(6);

  const [totalRevenue, commissionsByStatus, commissionsByType, monthlyCommissions] =
    await Promise.all([
      // Total portfolio value (sold/rented properties)
      prisma.property.aggregate({
        where: { status: { in: ['sold', 'rented'] } },
        _sum: { price: true },
      }),

      // Commissions by status
      prisma.commission.groupBy({
        by: ['status'],
        _sum: { amount: true },
        _count: { _all: true },
      }),

      // Commissions by type (used as budget category breakdown)
      prisma.commission.groupBy({
        by: ['type'],
        _sum: { amount: true },
      }),

      // Monthly commission spending
      Promise.all(
        months.map(({ start, end }: any) =>
          prisma.commission.aggregate({
            where: { createdAt: { gte: start, lte: end } },
            _sum: { amount: true },
          })
        )
      ),
    ]);

  const totalBudget = totalRevenue._sum.price ?? 0;

  const spentRow = commissionsByStatus.find((r: any) => r.status === 'paid');
  const spent = spentRow?._sum.amount ?? 0;
  const remaining = Math.max(0, totalBudget - spent);
  const utilizationRate =
    totalBudget > 0 ? parseFloat(((spent / totalBudget) * 100).toFixed(1)) : 0;

  // Department budget breakdown from commission types
  const typeLabels: Record<string, string> = {
    sale: 'Sales',
    lease: 'Leasing',
    referral: 'Referrals',
    renewal: 'Renewals',
    other: 'Other',
  };

  const departmentBudgets = commissionsByType.slice(0, 5).map((row: any, i: any) => ({
    label: typeLabels[row.type] || row.type,
    value: row._sum.amount ?? 0,
    color: COLORS[i % COLORS.length],
  }));

  const monthlySpending = months.map(({ label }: any, i: any) => ({
    label,
    value: monthlyCommissions[i]._sum.amount ?? 0,
  }));

  return {
    code: 'FINANCE',
    name: 'Finance',
    departmentCode: 'FINANCE',
    departmentName: 'Finance',
    totalBudget,
    spent,
    remaining,
    utilizationRate,
    departmentBudgets,
    monthlySpending,
    kpis: [
      {
        id: 'total_budget',
        label: 'Portfolio Value',
        value: totalBudget,
        unit: 'AED',
        trend: 'up' as const,
      },
      { id: 'spent', label: 'Commissions Paid', value: spent, unit: 'AED', trend: 'up' as const },
      {
        id: 'remaining',
        label: 'Remaining Budget',
        value: remaining,
        unit: 'AED',
        trend: 'neutral' as const,
      },
      {
        id: 'utilization',
        label: 'Utilisation Rate',
        value: utilizationRate,
        unit: '%',
        trend: 'up' as const,
      },
    ],
    summary: {
      totalRecords: commissionsByStatus.reduce((s: any, r: any) => s + r._count._all, 0),
      activeRecords: commissionsByStatus.find((r: any) => r.status === 'pending')?._count._all ?? 0,
      inactiveRecords: commissionsByStatus.find((r: any) => r.status === 'paid')?._count._all ?? 0,
      lastUpdated: new Date().toISOString(),
    },
    trends: monthlySpending.map((m: any) => ({ date: m.label, value: m.value, label: m.label })),
    lastFetch: Date.now(),
  };
}

export async function getDepartmentData(code: string): Promise<Record<string, unknown> | null> {
  return await cacheService.getOrSet(
    `wc:departments:${code}:data`,
    async () => {
      switch (code) {
        case 'SALES':
          return await getSalesData();
        case 'FINANCE':
          return await getFinanceData();
        case 'HR':
          return await getHRData();
        default:
          return null;
      }
    },
    300
  );
}


