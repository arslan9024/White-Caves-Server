import { prisma } from '../../../database.js';
import logger from '../../../utils/logger.js';
import { UAE_VAT_RATE_PERCENT } from '../../../config/uaeTaxFees.js';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as unknown as Record<string, any>;

// ─── Types ──────────────────────────────────────────────────────────────

export interface AutoFillContext {
  leadId?: string;
  propertyId?: string;
  transactionId?: string;
  commissionId?: string;
  viewingId?: string;
  leaseId?: string;
  offerId?: string;
}

export interface AutoFillResult {
  variables: Record<string, string>;
  context: {
    type: string;
    entitiesUsed: string[];
    clauseSelections: Record<string, string>;
    missingFields: string[];
  };
}

export interface AutoFillableEntity {
  type: string;
  label: string;
  requiredEntities: string[];
  optionalEntities: string[];
}

// ─── Entity Registry ────────────────────────────────────────────────────

/**
 * Maps document types → which entities they need for auto-fill.
 */
export const DOCUMENT_ENTITY_MAP: Record<string, AutoFillableEntity> = {
  mou: {
    type: 'mou',
    label: 'Memorandum of Understanding',
    requiredEntities: ['lead', 'property'],
    optionalEntities: ['transaction'],
  },
  form_f: {
    type: 'form_f',
    label: 'Form F — Tenancy Contract',
    requiredEntities: ['lead', 'property'],
    optionalEntities: ['lease'],
  },
  noc: {
    type: 'noc',
    label: 'No Objection Certificate',
    requiredEntities: ['property'],
    optionalEntities: ['lead', 'transaction'],
  },
  commission_invoice: {
    type: 'commission_invoice',
    label: 'Commission Invoice',
    requiredEntities: ['commission'],
    optionalEntities: ['lead', 'property'],
  },
  viewing_report: {
    type: 'viewing_report',
    label: 'Property Viewing Report',
    requiredEntities: ['lead', 'property'],
    optionalEntities: ['viewing'],
  },
  offer_letter: {
    type: 'offer_letter',
    label: 'Property Offer Letter',
    requiredEntities: ['lead', 'property'],
    optionalEntities: ['offer'],
  },
};

// ─── Helper functions ───────────────────────────────────────────────────

export function formatDate(date: Date | null | undefined): string {
  if (!date) return '';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatCurrency(amount: number | null | undefined, currency = 'AED'): string {
  if (!amount) return '';
  return `${currency} ${amount.toLocaleString('en-AE', { minimumFractionDigits: 2 })}`;
}

export function safe(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

// ─── DB Query Helpers ───────────────────────────────────────────────────

export async function fetchLead(leadId: string) {
  return db.lead.findUnique({
    where: { id: leadId },
    include: {
      assignedTo: { select: { id: true, name: true, email: true, phone: true } },
      property: { select: { id: true, title: true, type: true, location: true } },
    },
  });
}

export async function fetchProperty(propertyId: string) {
  return db.property.findUnique({
    where: { id: propertyId },
  });
}

export async function fetchTransaction(transactionId: string) {
  return db.transaction.findUnique({
    where: { id: transactionId },
    include: {
      lead: { select: { name: true, phone: true, email: true } },
      property: { select: { title: true, location: true, type: true } },
    },
  });
}

export async function fetchCommission(commissionId: string) {
  return db.commission.findUnique({
    where: { id: commissionId },
    include: {
      agent: { select: { name: true, email: true } },
      lead: { select: { name: true, company: true, email: true } },
      property: { select: { title: true } },
    },
  });
}

export async function fetchViewing(viewingId: string) {
  return db.viewing.findUnique({
    where: { id: viewingId },
    include: {
      lead: { select: { name: true, phone: true, budget: true, budgetCurrency: true, score: true } },
      property: { select: { title: true, location: true, price: true, type: true, area: true, sqft: true } },
    },
  });
}

export async function fetchLease(leaseId: string) {
  return db.lease.findUnique({
    where: { id: leaseId },
    include: {
      tenant: { select: { id: true, name: true, email: true, phone: true } },
      property: { select: { title: true, location: true, type: true, area: true, sqft: true } },
    },
  });
}

export async function fetchOffer(offerId: string) {
  return db.offer.findUnique({
    where: { id: offerId },
    include: {
      lead: { select: { name: true, phone: true, email: true } },
      buyer: { select: { id: true, name: true, email: true, phone: true } },
      property: { select: { title: true, location: true, type: true, price: true } },
    },
  });
}

// ─── Auto-Fill per Document Type ────────────────────────────────────────
