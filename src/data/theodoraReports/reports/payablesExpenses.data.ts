import type { EnterpriseReport } from '../types';

import { payablesExpensesReports_CHUNK_1 } from './payablesExpenses.data_chunks/payablesExpenses.data.c1.js';
import { payablesExpensesReports_CHUNK_2 } from './payablesExpenses.data_chunks/payablesExpenses.data.c2.js';
import { payablesExpensesReports_CHUNK_3 } from './payablesExpenses.data_chunks/payablesExpenses.data.c3.js';

export const payablesExpensesReports: EnterpriseReport[] = [
  ...payablesExpensesReports_CHUNK_1,
  ...payablesExpensesReports_CHUNK_2,
  ...payablesExpensesReports_CHUNK_3,
];

