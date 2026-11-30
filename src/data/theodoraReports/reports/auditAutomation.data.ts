import type { EnterpriseReport } from '../types';

import { auditAutomationReports_CHUNK_1 } from './auditAutomation.data_chunks/auditAutomation.data.c1.js';
import { auditAutomationReports_CHUNK_2 } from './auditAutomation.data_chunks/auditAutomation.data.c2.js';

export const auditAutomationReports: EnterpriseReport[] = [
  ...auditAutomationReports_CHUNK_1,
  ...auditAutomationReports_CHUNK_2,
];

