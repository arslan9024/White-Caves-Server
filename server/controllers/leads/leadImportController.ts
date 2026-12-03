/**
 * leadImportController.ts
 * Handlers for uploading and bulk-importing leads from CSV/XLSX spreadsheets or JSON payloads.
 */

import { Request, Response } from 'express';
import { Readable } from 'node:stream';
import multer from 'multer';
import ExcelJS, { type Cell } from 'exceljs';
import { prisma } from '../../database.js';
import { AppError } from '../../middleware/errorHandler.js';
import { sanitizeString } from '../../utils/sanitize.js';
import {
  RouteRequest,
  VALID_LEAD_STATUSES,
  BulkImportLeadInput,
  BulkImportRowError,
  PreparedBulkLead,
} from './leadCommon.js';

export const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req: any, file: any, cb: any) => {
    const ok =
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.originalname.endsWith('.csv') ||
      file.originalname.endsWith('.xlsx');
    cb(null, ok);
  },
});

function spreadsheetCellText(cell: Cell): string | null {
  return cell.value === null || cell.value === undefined ? null : cell.text;
}

async function readImportRows(
  buffer: Buffer,
  fileName: string
): Promise<Record<string, string | null>[]> {
  const workbook = new ExcelJS.Workbook();
  if (fileName.toLowerCase().endsWith('.csv')) {
    await workbook.csv.read(Readable.from([buffer]));
  } else {
    await workbook.xlsx.load(Uint8Array.from(buffer).buffer);
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new AppError('File contains no worksheet', 400);
  if (worksheet.rowCount > 501) throw new AppError('Maximum 500 rows per import', 400);

  const headerRow = worksheet.getRow(1);
  const headers = Array.from(
    { length: worksheet.columnCount },
    (_: any, index: any) => spreadsheetCellText(headerRow.getCell(index + 1))?.trim() ?? ''
  );
  if (!headers.some(Boolean)) throw new AppError('File contains no header row', 400);

  const rows: Record<string, string | null>[] = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const values: Record<string, string | null> = {};
    let hasData = false;
    for (let column = 0; column < headers.length; column += 1) {
      const header = headers[column];
      if (!header) continue;
      const value = spreadsheetCellText(row.getCell(column + 1));
      values[header] = value;
      if (value?.trim()) hasData = true;
    }
    if (hasData) rows.push(values);
  }
  return rows;
}

export async function importLeadsFile(req: Request, res: Response): Promise<void> {
  if (!req.file) throw new AppError('No file uploaded', 400);

  const rawRows = await readImportRows(req.file.buffer, req.file.originalname);

  if (rawRows.length === 0) throw new AppError('File contains no data rows', 400);
  if (rawRows.length > 500) throw new AppError('Maximum 500 rows per import', 400);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phoneRegex = /^\+?[\d\s\-()]{7,20}$/;

  const perRowErrors: { row: number; field: string; message: string }[] = [];
  const candidates: {
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    status: string;
    source: string;
    budget: number | null;
    score: number;
    notes: string | null;
    tags: string[];
  }[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const rowNum = i + 2;

    const get = (...keys: string[]): string | null => {
      for (const k of keys) {
        const v = r[k] ?? r[k.toLowerCase()] ?? r[k.toUpperCase()];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
      }
      return null;
    };

    const name = get('name', 'Name', 'Full Name', 'full_name');
    if (!name) {
      perRowErrors.push({ row: rowNum, field: 'name', message: 'Name is required' });
      continue;
    }

    const emailRaw = get('email', 'Email', 'email_address');
    const email =
      emailRaw && emailRegex.test(emailRaw) ? emailRaw.toLowerCase().slice(0, 254) : null;
    if (emailRaw && !email) {
      perRowErrors.push({ row: rowNum, field: 'email', message: `Invalid email: ${emailRaw}` });
    }

    const phoneRaw = get('phone', 'Phone', 'mobile', 'Mobile', 'phone_number');
    const phone = phoneRaw && phoneRegex.test(phoneRaw) ? phoneRaw.slice(0, 20) : null;
    if (phoneRaw && !phone) {
      perRowErrors.push({ row: rowNum, field: 'phone', message: `Invalid phone: ${phoneRaw}` });
    }

    const statusRaw = get('status', 'Status') ?? 'new';
    const status = VALID_LEAD_STATUSES.includes(statusRaw as (typeof VALID_LEAD_STATUSES)[number])
      ? statusRaw
      : 'new';

    const budgetRaw = get('budget', 'Budget');
    const budget = budgetRaw ? parseFloat(budgetRaw) || null : null;

    const scoreRaw = get('score', 'Score');
    const score = scoreRaw ? Math.min(100, Math.max(0, Math.round(parseFloat(scoreRaw) || 0))) : 0;

    candidates.push({
      name: sanitizeString(name.slice(0, 200)),
      email,
      phone,
      company: sanitizeString((get('company', 'Company') ?? '').slice(0, 200)) || null,
      status,
      source: sanitizeString((get('source', 'Source') ?? 'import').slice(0, 100)),
      budget,
      score,
      notes: sanitizeString((get('notes', 'Notes') ?? '').slice(0, 5000)) || null,
      tags: [],
    });
  }

  const candidateEmails = candidates.map((c: any) => c.email).filter(Boolean) as string[];
  const candidatePhones = candidates.map((c: any) => c.phone).filter(Boolean) as string[];

  const existing = await prisma.lead.findMany({
    where: {
      OR: [
        ...(candidateEmails.length ? [{ email: { in: candidateEmails } }] : []),
        ...(candidatePhones.length ? [{ phone: { in: candidatePhones } }] : []),
      ],
    },
    select: { email: true, phone: true },
  });

  const existingEmails = new Set(existing.map((e: any) => e.email).filter(Boolean));
  const existingPhones = new Set(existing.map((e: any) => e.phone).filter(Boolean));

  const toInsert = candidates.filter(
    (c: any) => !(c.email && existingEmails.has(c.email)) && !(c.phone && existingPhones.has(c.phone))
  );
  const duplicates = candidates.length - toInsert.length;

  const result = toInsert.length ? await prisma.lead.createMany({ data: toInsert }) : { count: 0 };

  res.status(201).json({
    success: true,
    data: {
      imported: result.count,
      duplicates,
      errors: perRowErrors,
      total: rawRows.length,
    },
  });
}

export { bulkImportLeads } from './leadBulkImportController.js';
