/**
 * Import Execution Engine
 * Core processor for data import with batch processing
 * Separates property and owner data into distinct models
 */

import InventoryProperty from '../models/InventoryProperty.js';
import Owner from '../models/Owner.js';
import OwnerPropertyMapping from '../models/OwnerPropertyMapping.js';
import ImportSession from '../models/ImportSession.js';
import {
  mapLegacyStatusToMultiDimensions,
  extractFurnishingLevel,
  extractLegalStatus,
} from '../utils/statusAutoMapper.js';
import { assignCluster } from '../utils/clusterAutoAssigner.js';

/**
 * Normalize phone number - remove non-numeric except +
 * @param {string} phone - Phone number
 * @returns {string} - Normalized phone
 */
export { preparePropertyData, prepareOwnerData, normalizePhone } from './import/importDataPreparer.js';
import { preparePropertyData, prepareOwnerData, normalizePhone } from './import/importDataPreparer.js';
/**
 */
export async function executeImport(sessionId: any, rows: any, options: Record<string, any> = {}) {
  const normalizedRows = Array.isArray(rows) ? rows : [];

  const stats: Record<string, any> = {
    totalRows: normalizedRows.length,
    processedRows: 0,
    propertiesCreated: 0,
    propertiesUpdated: 0,
    ownersCreated: 0,
    ownersUpdated: 0,
    duplicatesFound: 0,
    duplicatesResolved: 0,
    relationshipsCreated: 0,
    skipped: 0,
    errorsCount: 0,
    errors: [],
    duplicates: [],
    timestamp: new Date(),
  };

  const {
    columnMapping = {},
    statusMap = {},
    clusterAssignments = {},
    deduplicationStrategy = 'keep',
    importStrategy = 'balanced',
    dryRun = false,
    batchSize = 100,
  } = options;

  const safeBatchSize = Number.isInteger(batchSize) && batchSize > 0 ? batchSize : 100;
  const safeDeduplicationStrategy = ['keep', 'overwrite', 'version', 'manual'].includes(
    deduplicationStrategy
  )
    ? deduplicationStrategy
    : 'keep';

  // Load session
  let session: any = null;
  try {
    session = await ImportSession.findById(sessionId);
    if (!session) {
      stats.errors.push({ error: 'Import session not found', sessionId });
      return stats;
    }
  } catch (error: any) {
    stats.errors.push({ error: error.message, sessionId });
    return stats;
  }

  if (!Array.isArray(rows)) {
    stats.errors.push({ error: 'Invalid rows payload: expected an array', sessionId });
    stats.errorsCount++;
    if (!dryRun && session) {
      session.status = 'failed';
      session.totalErrors = stats.errors.length;
      session.importErrors = stats.errors;
      session.totalRows = 0;
      session.totalRowsProcessed = 0;
      session.successRate = 0;
      await session.save();
    }
    return stats;
  }

  // Process in batches
  for (let batchStart = 0; batchStart < normalizedRows.length; batchStart += safeBatchSize) {
    const batchEnd = Math.min(batchStart + safeBatchSize, normalizedRows.length);
    const batch = normalizedRows.slice(batchStart, batchEnd);

    for (let i = 0; i < batch.length; i++) {
      const rowIndex = batchStart + i;
      const excelRow = batch[i];

      try {
        // Prepare data
        const propertyData: any = preparePropertyData(
          excelRow,
          columnMapping,
          statusMap,
          clusterAssignments
        );
        const ownerData = prepareOwnerData(excelRow, columnMapping);

        // Validate required fields
        if (!propertyData.pNumber || !propertyData.area || !ownerData.name) {
          stats.errors.push({
            rowIndex,
            error: 'Missing required fields (pNumber, area, or ownerName)',
            pNumber: propertyData.pNumber,
            ownerName: ownerData.name,
          });
          stats.errorsCount++;
          stats.skipped++;
          continue;
        }

        // Check for duplicates
        const existingProperty = await InventoryProperty.findOne({
          $or: [
            { pNumber: propertyData.pNumber },
            { area: propertyData.area, plotNumber: propertyData.plotNumber },
          ],
        });

        let propertyHandledByOverwrite = false;
        let createVersionRecord = false;
        let property = null;

        if (existingProperty) {
          stats.duplicatesFound++;

          switch (safeDeduplicationStrategy) {
            case 'keep':
              stats.skipped++;
              stats.duplicates.push({
                rowIndex,
                action: 'skipped',
                existingId: existingProperty._id,
                pNumber: propertyData.pNumber,
              });
              continue;

            case 'overwrite':
              if (!dryRun) {
                property = await InventoryProperty.findByIdAndUpdate(
                  existingProperty._id,
                  { ...propertyData, importSessionId: sessionId },
                  { new: true }
                );
              }
              stats.propertiesUpdated++;
              stats.duplicatesResolved++;
              propertyHandledByOverwrite = true;
              break;

            case 'version':
              // Create a new versioned record below
              if (!dryRun) {
                propertyData.versionMetadata = {
                  previousId: existingProperty._id,
                  versionNumber: 1,
                  createdAt: new Date(),
                };
              }
              createVersionRecord = true;
              stats.duplicatesResolved++;
              break;

            case 'manual':
              stats.duplicates.push({
                rowIndex,
                action: 'flagged_for_review',
                existingId: existingProperty._id,
                existingData: existingProperty.toObject(),
                newData: propertyData,
                suggestedAction: 'manual_review',
              });
              continue;
          }
        }

        // Create or update owner
        let owner = null;
        if (!dryRun) {
          const ownerMatchQuery = {
            $or: [
              { name: ownerData.name },
              { 'contacts.value': { $in: ownerData.contacts.map((c: any) => c.value) } },
            ],
          };

          const existingOwner = await Owner.findOne(ownerMatchQuery);

          owner = await Owner.findOneAndUpdate(
            ownerMatchQuery,
            { $set: { ...ownerData, importSessionId: sessionId } },
            { upsert: true, new: true }
          );

          if (existingOwner) {
            stats.ownersUpdated++;
          } else {
            stats.ownersCreated++;
          }
        }

        // Create or update property
        if (!dryRun && createVersionRecord) {
          propertyData.owners = owner ? [owner._id] : [];
          propertyData.primaryOwner = owner ? owner._id : null;
          propertyData.importSessionId = sessionId;

          property = await InventoryProperty.create(propertyData);
          stats.propertiesCreated++;
        } else if (!dryRun && !propertyHandledByOverwrite) {
          propertyData.owners = owner ? [owner._id] : [];
          propertyData.primaryOwner = owner ? owner._id : null;
          propertyData.importSessionId = sessionId;

          const propertyExistsForKey = Boolean(
            existingProperty &&
            existingProperty.pNumber === propertyData.pNumber &&
            existingProperty.area === propertyData.area
          );

          property = await InventoryProperty.findOneAndUpdate(
            { pNumber: propertyData.pNumber, area: propertyData.area },
            { $set: propertyData },
            { upsert: true, new: true }
          );

          if (propertyExistsForKey) {
            stats.propertiesUpdated++;
          } else {
            stats.propertiesCreated++;
          }
        }

        // Create owner-property mapping
        if (!dryRun && owner && property) {
          await OwnerPropertyMapping.findOneAndUpdate(
            { ownerId: owner._id, propertyId: property._id },
            {
              ownerId: owner._id,
              propertyId: property._id,
              ownershipType: 'sole',
              ownershipPercentage: 100,
              relationshipType: 'owner',
              acquisitionDate: new Date(),
              isActive: true,
              importSessionId: sessionId,
            },
            { upsert: true, new: true }
          );
          stats.relationshipsCreated++;
        }

        stats.processedRows++;
      } catch (error: any) {
        stats.errors.push({
          rowIndex,
          error: error.message,
          pNumber: excelRow[columnMapping.pNumber],
        });
        stats.errorsCount++;
      }
    }

    // Update session progress
    if (!dryRun && session) {
      session.processedRows = stats.processedRows;
      await session.save();
    }
  }

  // Update import session with final results
  if (!dryRun && session) {
    const hasErrors = stats.errors.length > 0 || stats.errorsCount > 0;
    const hasSuccessfulWork =
      stats.processedRows > 0 ||
      stats.propertiesCreated > 0 ||
      stats.propertiesUpdated > 0 ||
      stats.ownersCreated > 0 ||
      stats.ownersUpdated > 0 ||
      stats.relationshipsCreated > 0;

    if (hasErrors && hasSuccessfulWork) {
      session.status = 'partial';
    } else if (hasErrors) {
      session.status = 'failed';
    } else {
      session.status = 'completed';
    }

    const attemptedRows = stats.processedRows + stats.skipped;
    const successRate = attemptedRows > 0 ? (stats.processedRows / attemptedRows) * 100 : 0;

    session.totalRows = stats.totalRows;
    session.totalRowsProcessed = stats.processedRows;
    session.successRate = Number(successRate.toFixed(1));
    session.propertiesCreated = stats.propertiesCreated;
    session.propertiesUpdated = stats.propertiesUpdated;
    session.ownersCreated = stats.ownersCreated;
    session.ownersUpdated = stats.ownersUpdated;
    session.duplicatesFound = stats.duplicatesFound;
    session.errorsCount = stats.errorsCount;
    session.totalErrors = stats.errors.length;
    session.importErrors = stats.errors;
    session.duplicates = stats.duplicates;
    session.completedAt = new Date();
    await session.save();
  }

  return stats;
}

export default {
  preparePropertyData,
  prepareOwnerData,
  executeImport,
  normalizePhone,
};

