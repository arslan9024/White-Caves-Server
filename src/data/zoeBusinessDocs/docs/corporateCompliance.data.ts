import type { BusinessDocItem } from '../types.js';
import { corporateComplianceDocs_A } from './corporateCompliance_chunks/docs_a.js';
import { corporateComplianceDocs_B } from './corporateCompliance_chunks/docs_b.js';

export const corporateComplianceDocs: BusinessDocItem[] = [
  ...corporateComplianceDocs_A,
  ...corporateComplianceDocs_B,
];
