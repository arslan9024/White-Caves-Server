import type { EnterpriseReport } from '../types';

import { receivablesPaymentsReports_CHUNK_1 } from './receivablesPayments.data_chunks/receivablesPayments.data.c1.js';
import { receivablesPaymentsReports_CHUNK_2 } from './receivablesPayments.data_chunks/receivablesPayments.data.c2.js';
import { receivablesPaymentsReports_CHUNK_3 } from './receivablesPayments.data_chunks/receivablesPayments.data.c3.js';

export const receivablesPaymentsReports: EnterpriseReport[] = [
  ...receivablesPaymentsReports_CHUNK_1,
  ...receivablesPaymentsReports_CHUNK_2,
  ...receivablesPaymentsReports_CHUNK_3,
];

