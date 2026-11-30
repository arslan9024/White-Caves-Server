/**
 * Master 35 AI Assistants Registry — Barrel Index (AEG-042 <350 lines)
 */

import type { AssistantDef } from './types.js';
import { ASSISTANTS_BATCH1 } from './assistantsBatch1.data.js';
import { ASSISTANTS_BATCH2 } from './assistantsBatch2.data.js';
import { ASSISTANTS_BATCH3 } from './assistantsBatch3.data.js';

export * from './types.js';
export * from './departments12.data.js';

export const MASTER_35_AI_ASSISTANTS: AssistantDef[] = [
  ...ASSISTANTS_BATCH1,
  ...ASSISTANTS_BATCH2,
  ...ASSISTANTS_BATCH3,
];

export default MASTER_35_AI_ASSISTANTS;
