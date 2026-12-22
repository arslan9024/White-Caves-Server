/**
 * Department Common Utilities, Constants & Types
 */

import { Request } from 'express';

export type { RouteRequest } from '../shared/routeParams.fp.js';

export interface DepartmentMeta {
  code: string;
  name: string;
  icon: string;
}

export const DEPARTMENTS: DepartmentMeta[] = [
  { code: 'SALES', name: 'Sales & Leasing', icon: '📈' },
  { code: 'FINANCE', name: 'Finance', icon: '💰' },
  { code: 'HR', name: 'Human Resources', icon: '👥' },
];

export const COLORS = ['#3498db', '#2ecc71', '#e74c3c', '#f39c12', '#9b59b6', '#1abc9c'];

export { routeParamToString } from '../shared/routeParams.fp.js';

export interface MonthPeriod {
  label: string;
  start: Date;
  end: Date;
}

export function lastNMonths(n: number): MonthPeriod[] {
  const months: MonthPeriod[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
    const label = d.toLocaleString('en-GB', { month: 'short' });
    months.push({ label, start, end });
  }
  return months;
}

