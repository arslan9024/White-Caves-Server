import type { EnterpriseReport } from '../types';

import { projectsAccountantReports_CHUNK_1 } from './projectsAccountant.data_chunks/projectsAccountant.data.c1.js';
import { projectsAccountantReports_CHUNK_2 } from './projectsAccountant.data_chunks/projectsAccountant.data.c2.js';
import { projectsAccountantReports_CHUNK_3 } from './projectsAccountant.data_chunks/projectsAccountant.data.c3.js';

export const projectsAccountantReports: EnterpriseReport[] = [
  ...projectsAccountantReports_CHUNK_1,
  ...projectsAccountantReports_CHUNK_2,
  ...projectsAccountantReports_CHUNK_3,
];

