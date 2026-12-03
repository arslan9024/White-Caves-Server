import fs from 'fs';
import ExcelJS from 'exceljs';

export const COLUMN_MAPPING = {
  'P-NUMBER': 'pNumber',
  PNUMBER: 'pNumber',
  'P NUMBER': 'pNumber',
  AREA: 'area',
  PROJECT: 'project',
  'PLOT NUMBER': 'plotNumber',
  PLOTNUMBER: 'plotNumber',
  Building: 'building',
  BUILDING: 'building',
  'Unit Number': 'unitNumber',
  'UNIT NUMBER': 'unitNumber',
  UNITNUMBER: 'unitNumber',
  Floor: 'floor',
  FLOOR: 'floor',
  Layout: 'layout',
  LAYOUT: 'layout',
  Rooms: 'rooms',
  ROOMS: 'rooms',
  'ACTUAL AREA': 'actualArea',
  ACTUALAREA: 'actualArea',
  'VIEW TYPE': 'viewType',
  VIEWTYPE: 'viewType',
  'Asking Price': 'askingPrice',
  'ASKING PRICE': 'askingPrice',
  ASKINGPRICE: 'askingPrice',
  REGISTRATION: 'registration',
  'MUNICIPALITY NO': 'municipalityNo',
  MUNICIPALITYNO: 'municipalityNo',
  'DEWA PREMISE NUMBER': 'dewaPremiseNumber',
  DEWAPREMISENUMBER: 'dewaPremiseNumber',
  'OTP DUBAI REST': 'otpDubaiRest',
  OTPDUBAIREST: 'otpDubaiRest',
  STATUS: 'status',
  NAME: 'ownerName',
  'OWNER NAME': 'ownerName',
  OWNERNAME: 'ownerName',
  NATIONALITY: 'nationality',
  'EMIRATES ID': 'emiratesId',
  EMIRATESID: 'emiratesId',
  'PASSPORT NUMBER': 'passportNumber',
  PASSPORTNUMBER: 'passportNumber',
  'DATE OF BIRTH': 'dateOfBirth',
  DATEOFBIRTH: 'dateOfBirth',
  Mobile: 'mobile',
  MOBILE: 'mobile',
  Phone: 'phone',
  PHONE: 'phone',
  'SECONDARY MOBILE': 'secondaryMobile',
  SECONDARYMOBILE: 'secondaryMobile',
  Email: 'email',
  EMAIL: 'email',
};

export const STATUS_MAPPING = {
  RENTED: 'rented',
  Rented: 'rented',
  rented: 'rented',
  OCCUPIED: 'rented',
  Occupied: 'rented',
  AVAILABLE: 'available',
  Available: 'available',
  available: 'available',
  Vacant: 'available',
  VACANT: 'available',
  SOLD: 'sold',
  Sold: 'sold',
  RESERVED: 'reserved',
  Reserved: 'reserved',
};

function normalizeHeader(header: any) {
  return String(header || '')
    .trim()
    .replace(/[\s_-]+/g, ' ')
    .toUpperCase();
}

function resolveMappedField(header: any) {
  const normalized = normalizeHeader(header);
  return (
    (COLUMN_MAPPING as Record<string, any>)[header] ||
    (COLUMN_MAPPING as Record<string, any>)[normalized] ||
    (COLUMN_MAPPING as Record<string, any>)[normalized.replace(/\s+/g, '')] ||
    null
  );
}

function normalizeRow(rawRow: any) {
  const normalizedRow: Record<string, any> = {};

  for (const [header, value] of Object.entries(rawRow || {})) {
    const mappedField = resolveMappedField(header);
    if (!mappedField) continue;
    normalizedRow[mappedField] = value;
  }

  const statusRaw = normalizedRow.status;
  const normalizedStatusKey = statusRaw ? String(statusRaw).trim() : '';
  const normalizedStatusUpper = normalizedStatusKey.toUpperCase();

  if (normalizedStatusKey && (STATUS_MAPPING as Record<string, any>)[normalizedStatusKey]) {
    normalizedRow.status = (STATUS_MAPPING as Record<string, any>)[normalizedStatusKey];
  } else if (normalizedStatusUpper && (STATUS_MAPPING as Record<string, any>)[normalizedStatusUpper]) {
    normalizedRow.status = (STATUS_MAPPING as Record<string, any>)[normalizedStatusUpper];
  }

  return normalizedRow;
}

function normalizeCellValue(cell: any) {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString();
  if (typeof cell === 'object') {
    if ('result' in cell) return normalizeCellValue(cell.result);
    if ('text' in cell && typeof cell.text === 'string') return cell.text.trim();
    if ('richText' in cell && Array.isArray(cell.richText)) {
      return cell.richText
        .map((part: any) => part.text)
        .join('')
        .trim();
    }
    return '';
  }
  return String(cell).trim();
}

function buildColumnMapping(rows: any, headers: any[] = []) {
  const mapping: Record<string, any> = {};

  for (const header of headers) {
    const mappedField = resolveMappedField(header);
    if (mappedField && !mapping[mappedField]) {
      mapping[mappedField] = mappedField;
    }
  }

  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!mapping[key]) {
        mapping[key] = key;
      }
    }
  }

  return mapping;
}

async function loadWorkbookFromFile(filePath: any) {
  const workbook = new ExcelJS.Workbook();

  // Use csv.readFile for .csv files, xlsx.readFile for Excel files
  if (filePath.toLowerCase().endsWith('.csv')) {
    await workbook.csv.readFile(filePath);
  } else {
    await workbook.xlsx.readFile(filePath);
  }

  return workbook;
}

function worksheetToObjects(worksheet: any) {
  const headerRow = worksheet.getRow(1);
  const headers: any[] = [];

  for (let col = 1; col <= headerRow.cellCount; col += 1) {
    headers.push(normalizeCellValue(headerRow.getCell(col).value));
  }

  const rows: any[] = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const rowObject: Record<string, any> = {};
    let hasValues = false;

    for (let col = 1; col <= headers.length; col += 1) {
      const header = headers[col - 1];
      if (!header) continue;
      const value = normalizeCellValue(row.getCell(col).value);
      rowObject[header] = value;
      if (value !== '') hasValues = true;
    }

    if (hasValues) rows.push(rowObject);
  }

  return { headers, rows };
}

export async function parseExcelFile(filePath: any, options: Record<string, any> = {}) {
  const { sheetName, previewLimit = 20 } = options;

  if (sheetName !== undefined && sheetName !== null && typeof sheetName !== 'string') {
    throw new Error('Invalid sheetName option: expected a string');
  }

  const safePreviewLimit =
    Number.isInteger(previewLimit) && previewLimit > 0 ? Math.min(previewLimit, 1000) : 20;

  if (!fs.existsSync(filePath)) {
    throw new Error(`Import file not found: ${filePath}`);
  }

  const workbook = await loadWorkbookFromFile(filePath);
  const sheets = workbook.worksheets.map((sheet: any) => sheet.name);

  if (sheets.length === 0) {
    throw new Error('Import file does not contain any worksheets');
  }

  if (sheetName && !sheets.includes(sheetName)) {
    throw new Error(`Worksheet not found: ${sheetName}`);
  }

  const selectedSheet = sheetName || sheets[0];
  const worksheet = workbook.getWorksheet(selectedSheet);

  if (!worksheet) {
    throw new Error(`Worksheet not found: ${selectedSheet}`);
  }

  const { headers: rawHeaders, rows: rawRows } = worksheetToObjects(worksheet);

  const data = rawRows.map(normalizeRow);
  const preview = data.slice(0, safePreviewLimit);
  const columnMapping = buildColumnMapping(data, rawHeaders);

  return {
    sheets,
    sheetName: selectedSheet,
    headers: rawHeaders,
    data,
    preview,
    totalRows: data.length,
    columnMapping,
  };
}

export async function getAllSheetData(filePath: any) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Import file not found: ${filePath}`);
  }

  const workbook = await loadWorkbookFromFile(filePath);

  if (!Array.isArray(workbook.worksheets) || workbook.worksheets.length === 0) {
    throw new Error('Import file does not contain any worksheets');
  }

  return workbook.worksheets.map((worksheet: any) => {
    const { rows } = worksheetToObjects(worksheet);
    return {
      sheetName: worksheet.name,
      rows,
    };
  });
}

export async function validateData(rows: any[] = []) {
  return {
    totalRows: rows.length,
    validRows: rows.filter(Boolean).length,
    invalidRows: 0,
  };
}

export async function importData(rows: any[] = []) {
  return {
    imported: rows.length,
    skipped: 0,
  };
}

export default {
  COLUMN_MAPPING,
  STATUS_MAPPING,
  parseExcelFile,
  getAllSheetData,
  validateData,
  importData,
};
