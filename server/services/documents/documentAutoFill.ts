export type { AutoFillContext, AutoFillResult, AutoFillableEntity } from './autoFill/autoFillHelpers.js';
export { DOCUMENT_ENTITY_MAP } from './autoFill/autoFillHelpers.js';
import { DOCUMENT_ENTITY_MAP, type AutoFillContext, type AutoFillResult, type AutoFillableEntity } from './autoFill/autoFillHelpers.js';
import { autoFillMoU, autoFillFormF, autoFillNOC } from './autoFill/autoFillContracts.js';
import { autoFillCommissionInvoice, autoFillViewingReport, autoFillOfferLetter, AUTO_FILL_MAP } from './autoFill/autoFillDeals.js';
import { logger } from '../../utils/logger.js';

export async function autoFillVariables(
  type: string,
  context: AutoFillContext,
  overrides?: Record<string, string>,
): Promise<AutoFillResult> {
  const filler = AUTO_FILL_MAP[type];
  if (!filler) {
    throw new Error(`No auto-fill mapping for document type: ${type}. Valid: ${Object.keys(AUTO_FILL_MAP).join(', ')}`);
  }

  logger.info(`[DocumentAutoFill] Auto-filling ${type} from: ${JSON.stringify(context)}`);

  const result = await filler(context);

  // Apply overrides (manual values take precedence)
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (value && value.trim()) {
        result.variables[key] = value;
        // Remove from missing if override provided
        const idx = result.context.missingFields.indexOf(key);
        if (idx >= 0) result.context.missingFields.splice(idx, 1);
      }
    }
  }

  logger.info(
    `[DocumentAutoFill] Filled ${Object.keys(result.variables).length} vars, ` +
    `${result.context.entitiesUsed.length} entities, ` +
    `${result.context.missingFields.length} missing, ` +
    `${Object.keys(result.context.clauseSelections).length} clauses`
  );

  return result;
}

/**
 * Get the entity requirements for a document type.
 */
export function getAutoFillableEntities(): AutoFillableEntity[] {
  return Object.values(DOCUMENT_ENTITY_MAP);
}

/**
 * Get entity requirements for a specific document type.
 */
export function getEntityRequirements(type: string): AutoFillableEntity | null {
  return DOCUMENT_ENTITY_MAP[type] || null;
}

export default {
  autoFillVariables,
  getAutoFillableEntities,
  getEntityRequirements,
  DOCUMENT_ENTITY_MAP,
};

