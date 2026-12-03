import { mapLegacyStatusToMultiDimensions, extractFurnishingLevel, extractLegalStatus } from '../../utils/statusAutoMapper.js';
import { assignCluster } from '../../utils/clusterAutoAssigner.js';

export function normalizePhone(phone: any) {
  if (!phone) return null;

  const cleaned = phone.toString().replace(/[^\d+]/g, '');

  // Require at least 7 digits
  if (cleaned.replace(/\D/g, '').length < 7) {
    return null;
  }

  return cleaned;
}

function normalizeTextField(value: any) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  if (!normalized || normalized === '.') return null;
  return normalized;
}

/**
 * Prepare property data from Excel row
 * Extracts and transforms property-specific fields
 * @param {object} excelRow - Row from Excel
 * @param {object} columnMapping - Column to field mapping
 * @param {object} statusMap - Status value mappings
 * @param {object} clusterAssignments - Cluster assignments
 * @returns {object} - Property data ready for InventoryProperty model
 */
export function preparePropertyData(excelRow: any, columnMapping: any, statusMap: any, clusterAssignments: Record<string, any> = {}) {
  // Extract mapped values
  const pNumber = normalizeTextField(excelRow[columnMapping.pNumber]);
  const area = normalizeTextField(excelRow[columnMapping.area]);
  const project = normalizeTextField(excelRow[columnMapping.project]);
  const plotNumber = normalizeTextField(excelRow[columnMapping.plotNumber]);
  const unitNumber = normalizeTextField(excelRow[columnMapping.unitNumber]);
  const building = normalizeTextField(excelRow[columnMapping.building]);
  const floor = normalizeTextField(excelRow[columnMapping.floor]);
  const layout = normalizeTextField(excelRow[columnMapping.layout]);
  const rooms = parseInt(excelRow[columnMapping.rooms]) || null;
  const actualArea = parseInt(excelRow[columnMapping.actualArea]) || null;
  const viewType = normalizeTextField(excelRow[columnMapping.viewType]);
  const askingPrice = parseInt(excelRow[columnMapping.askingPrice]) || 0;
  const registration = normalizeTextField(excelRow[columnMapping.registration]);
  const municipalityNo = normalizeTextField(excelRow[columnMapping.municipalityNo]);
  const dewaPremiseNumber = normalizeTextField(excelRow[columnMapping.dewaPremiseNumber]);
  const otpDubaiRest = normalizeTextField(excelRow[columnMapping.otpDubaiRest]);
  const excelStatus = excelRow[columnMapping.status] || 'Available';

  // Map status to multi-dimensional system
  const statusMapping = mapLegacyStatusToMultiDimensions(excelStatus, {
    registrationField: registration,
    offPlanIndicator: false,
  });

  // Extract furnishing level
  const furnishingLevel = extractFurnishingLevel(area, layout);

  // Extract legal status
  const legalStatus = extractLegalStatus(registration);

  // Assign cluster
  const clusterAssignment = assignCluster(
    plotNumber,
    area,
    project,
    pNumber ? clusterAssignments[pNumber] || null : null
  );

  // Build property object
  const propertyData = {
    pNumber,
    area,
    cluster: clusterAssignment.cluster,
    clusterSource: clusterAssignment.source,
    clusterConfidence: clusterAssignment.confidence,
    project,
    plotNumber,
    building,
    unitNumber,
    floor: floor !== null ? parseInt(floor) : null,
    layout,
    viewType,
    rooms,
    actualArea,

    // Multi-dimensional status
    constructionStage: statusMapping.constructionStage || 'handed_over',
    occupancyStatus: statusMapping.occupancyStatus || 'vacant',
    marketAvailability: statusMapping.marketAvailability || 'available_for_both',
    furnishingLevel: furnishingLevel,
    legalStatus: statusMapping.legalStatus || 'clear_title',

    // Legacy status for backward compatibility
    status: statusMap[excelStatus] || excelStatus.toLowerCase(),

    // Pricing
    askingPrice,
    currency: 'AED',

    // Legal/Compliance
    registration: registration && registration !== '.' ? registration : null,
    municipalityNo: municipalityNo && municipalityNo !== '.' ? municipalityNo : null,
    dewaPremiseNumber: dewaPremiseNumber && dewaPremiseNumber !== '.' ? dewaPremiseNumber : null,
    otpDubaiRest: otpDubaiRest && otpDubaiRest !== '.' ? otpDubaiRest : null,

    // Tracking
    source: 'excel_import',
    importSessionId: null, // Set by executor
    tags: ['imported', new Date().toISOString().split('T')[0]],
    notes: `Imported from Excel: ${new Date().toLocaleString()}`,
  };

  return propertyData;
}

/**
 * Prepare owner data from Excel row
 * Extracts and transforms owner-specific fields
 * @param {object} excelRow - Row from Excel
 * @param {object} columnMapping - Column to field mapping
 * @returns {object} - Owner data ready for Owner model
 */
export function prepareOwnerData(excelRow: any, columnMapping: any) {
  const ownerName = normalizeTextField(excelRow[columnMapping.ownerName]);
  const nationality = normalizeTextField(excelRow[columnMapping.nationality]);
  const emiratesId = normalizeTextField(excelRow[columnMapping.emiratesId]);
  const passportNumber = normalizeTextField(excelRow[columnMapping.passportNumber]);
  const dateOfBirth = normalizeTextField(excelRow[columnMapping.dateOfBirth]);
  const mobile = normalizeTextField(excelRow[columnMapping.mobile]);
  const phone = normalizeTextField(excelRow[columnMapping.phone]);
  const secondaryMobile = normalizeTextField(excelRow[columnMapping.secondaryMobile]);
  const email = normalizeTextField(excelRow[columnMapping.email]);

  let parsedDateOfBirth = null;
  if (dateOfBirth) {
    const parsedDate = new Date(dateOfBirth);
    parsedDateOfBirth = Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
  }

  // Build contacts array
  const contacts: any[] = [];

  const normalizedMobile = normalizePhone(mobile);
  if (normalizedMobile) {
    contacts.push({
      type: 'mobile',
      value: normalizedMobile,
      isPrimary: true,
      label: 'Primary Mobile',
    });
  }

  const normalizedPhone = normalizePhone(phone);
  if (normalizedPhone && normalizedPhone !== normalizedMobile) {
    contacts.push({
      type: 'phone',
      value: normalizedPhone,
      isPrimary: false,
      label: 'Landline',
    });
  }

  const normalizedSecondary = normalizePhone(secondaryMobile);
  if (
    normalizedSecondary &&
    normalizedSecondary !== normalizedMobile &&
    normalizedSecondary !== normalizedPhone
  ) {
    contacts.push({
      type: 'mobile',
      value: normalizedSecondary,
      isPrimary: false,
      label: 'Secondary Mobile',
    });
  }

  if (email && email !== '.' && email !== '') {
    contacts.push({
      type: 'email',
      value: email.toLowerCase().trim(),
      isPrimary: false,
      label: 'Email',
    });
  }

  // Build owner object
  const ownerData = {
    name: ownerName,
    nationality,
    emiratesId,
    passportNumber,
    dateOfBirth: parsedDateOfBirth,
    contacts,
    source: 'excel_import',
    importSessionId: null, // Set by executor
    tags: ['imported', new Date().toISOString().split('T')[0]],
    notes: `Imported from Excel: ${new Date().toLocaleString()}`,
  };

  return ownerData;
}
