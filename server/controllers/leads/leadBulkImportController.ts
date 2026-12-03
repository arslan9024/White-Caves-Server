import { Response } from 'express';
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

export async function bulkImportLeads(req: RouteRequest, res: Response): Promise<void> {
  const { leads } = req.body;
  if (!Array.isArray(leads) || leads.length === 0)
    throw new AppError('Provide an array of leads', 400);
  if (leads.length > 500) throw new AppError('Maximum 500 leads per batch', 400);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phoneRegex = /^\+?[\d\s\-()]{7,20}$/;

  const rowErrors: BulkImportRowError[] = [];
  const preparedRows: PreparedBulkLead[] = [];
  const batchEmailIndex = new Set<string>();
  const batchPhoneIndex = new Set<string>();

  for (let idx = 0; idx < leads.length; idx += 1) {
    const raw = leads[idx] as BulkImportLeadInput;
    const row = idx + 1;

    const cleanNameRaw = typeof raw.name === 'string' ? raw.name.trim() : '';
    const cleanName = sanitizeString(cleanNameRaw).slice(0, 200);

    if (!cleanName) {
      rowErrors.push({
        row,
        code: 'missing_name',
        message: 'Missing required field: name',
      });
      continue;
    }

    const normalizedEmail =
      typeof raw.email === 'string' && raw.email.trim().length > 0
        ? raw.email.trim().toLowerCase().slice(0, 254)
        : null;
    const normalizedPhone =
      typeof raw.phone === 'string' && raw.phone.trim().length > 0
        ? raw.phone.trim().slice(0, 20)
        : null;

    if (normalizedEmail && !emailRegex.test(normalizedEmail)) {
      rowErrors.push({
        row,
        code: 'invalid_email',
        message: `Invalid email format: ${normalizedEmail}`,
      });
      continue;
    }

    if (normalizedPhone && !phoneRegex.test(normalizedPhone)) {
      rowErrors.push({
        row,
        code: 'invalid_phone',
        message: `Invalid phone format: ${normalizedPhone}`,
      });
      continue;
    }

    const duplicateKey = normalizedEmail ?? normalizedPhone;
    if (duplicateKey) {
      const duplicateInBatch =
        (normalizedEmail && batchEmailIndex.has(normalizedEmail)) ||
        (normalizedPhone && batchPhoneIndex.has(normalizedPhone));
      if (duplicateInBatch) {
        rowErrors.push({
          row,
          code: 'duplicate_in_batch',
          message: 'Duplicate lead in this import batch (same email/phone)',
        });
        continue;
      }
    }

    if (normalizedEmail) batchEmailIndex.add(normalizedEmail);
    if (normalizedPhone) batchPhoneIndex.add(normalizedPhone);

    const sanitizedSource =
      typeof raw.source === 'string' ? sanitizeString(raw.source.trim().slice(0, 100)) : 'direct';

    preparedRows.push({
      row,
      data: {
        name: cleanName,
        email: normalizedEmail,
        phone: normalizedPhone,
        company:
          sanitizeString(
            (typeof raw.company === 'string' ? raw.company.trim() : '').slice(0, 200)
          ) || null,
        status:
          typeof raw.status === 'string' &&
          VALID_LEAD_STATUSES.includes(raw.status as (typeof VALID_LEAD_STATUSES)[number])
            ? raw.status
            : 'new',
        source: sanitizedSource.length > 0 ? sanitizedSource : 'direct',
        budget:
          typeof raw.budget === 'number'
            ? raw.budget
            : typeof raw.budget === 'string'
              ? parseFloat(raw.budget) || null
              : null,
        score:
          typeof raw.score === 'number' ? Math.min(Math.max(Math.round(raw.score), 0), 100) : 0,
        notes:
          sanitizeString((typeof raw.notes === 'string' ? raw.notes : '').slice(0, 5000)) || null,
        tags: Array.isArray(raw.tags)
          ? raw.tags
              .slice(0, 20)
              .map((t: any) => String(t).slice(0, 50))
              .filter(Boolean)
          : [],
      },
    });
  }

  const incomingEmails = preparedRows
    .map((row: any) => row.data.email)
    .filter((value: any): value is string => Boolean(value));
  const incomingPhones = preparedRows
    .map((row: any) => row.data.phone)
    .filter((value: any): value is string => Boolean(value));

  const existing =
    incomingEmails.length > 0 || incomingPhones.length > 0
      ? await prisma.lead.findMany({
          where: {
            OR: [
              ...(incomingEmails.length > 0 ? [{ email: { in: incomingEmails } }] : []),
              ...(incomingPhones.length > 0 ? [{ phone: { in: incomingPhones } }] : []),
            ],
          },
          select: { email: true, phone: true },
        })
      : [];

  const existingEmails = new Set(
    existing
      .map((item: any) => item.email)
      .filter((value: any): value is string => typeof value === 'string' && value.length > 0)
      .map((value: any) => value.toLowerCase())
  );
  const existingPhones = new Set(
    existing
      .map((item: any) => item.phone)
      .filter((value: any): value is string => typeof value === 'string' && value.length > 0)
  );

  const importableRows: PreparedBulkLead[] = [];
  for (const row of preparedRows) {
    const isDuplicateExisting =
      (row.data.email ? existingEmails.has(row.data.email.toLowerCase()) : false) ||
      (row.data.phone ? existingPhones.has(row.data.phone) : false);

    if (isDuplicateExisting) {
      rowErrors.push({
        row: row.row,
        code: 'duplicate_existing',
        message: 'Lead already exists (matching email/phone)',
      });
      continue;
    }

    importableRows.push(row);
  }

  const results =
    importableRows.length > 0
      ? await prisma.lead.createMany({
          data: importableRows.map((row: any) => row.data),
        })
      : { count: 0 };

  res.status(201).json({
    success: true,
    data: {
      imported: results.count,
      total: leads.length,
      skipped: leads.length - results.count,
      errors: rowErrors.sort((a: any, b: any) => a.row - b.row),
    },
  });
}

