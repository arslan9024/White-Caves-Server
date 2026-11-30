/**
 * overviewSalesReports — Barrel Index (AEG-042 <350 lines)
 */
import type { EnterpriseReport } from '../types.js';
import { BUSINESS_OVERVIEW_REPORTS } from './businessOverview.data.js';
import { SALES_REPORTS } from './salesReports.data.js';
import { INVENTORY_VALUATION_REPORTS } from './inventoryValuation.data.js';

export const overviewSalesReports: EnterpriseReport[] = [
  ...BUSINESS_OVERVIEW_REPORTS,
  ...SALES_REPORTS,
  ...INVENTORY_VALUATION_REPORTS,
];

export default overviewSalesReports;
