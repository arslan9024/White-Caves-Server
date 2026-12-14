/**
 * leadMigration.fp.ts — Pure normalization, role classification, and deduplication
 * functions for historical lead ingestion (Tenant, Landlord, Buyer, Seller).
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP)
 */

export type LeadRole = 'TENANT' | 'LANDLORD' | 'BUYER' | 'SELLER' | 'OTHER';

export interface RawHistoricalLead {
  name: string;
  phone?: string | null;
  email?: string | null;
  role?: string | null;
  roles?: string[] | null;
  budgetAed?: number | string | null;
  cluster?: string | null;
  community?: string | null;
  legacyYear?: number | null;
  source?: string | null;
  notes?: string | null;
}

export interface NormalizedHistoricalLead {
  name: string;
  phone: string | null;
  email: string | null;
  roles: LeadRole[];
  budget: number | null;
  budgetCurrency: 'AED';
  community: string | null;
  tags: string[];
  legacyYear: number | null;
  source: string;
  notes: string | null;
  dedupeKey: string;
}

const VALID_ROLES = new Set<LeadRole>(['TENANT', 'LANDLORD', 'BUYER', 'SELLER', 'OTHER']);

export function normalizeUaePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('971') && digits.length >= 11) return `+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  return digits.length >= 7 ? `+${digits}` : null;
}

export function normalizeEmail(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
}

export function normalizeLeadRoles(role?: string | null, roles?: string[] | null): LeadRole[] {
  const collected = new Set<LeadRole>();
  const candidates = [...(roles ?? []), ...(role ? [role] : [])];
  for (const item of candidates) {
    const upper = String(item).trim().toUpperCase() as LeadRole;
    if (VALID_ROLES.has(upper)) collected.add(upper);
  }
  if (collected.size === 0) collected.add('OTHER');
  return Array.from(collected);
}

export function parseBudgetAed(raw?: number | string | null): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

export function buildLeadTags(roles: LeadRole[], cluster?: string | null, budget?: number | null): string[] {
  const tags = new Set<string>(roles.map((r) => `role:${r.toLowerCase()}`));
  if (cluster && cluster.trim()) {
    tags.add(`cluster:${cluster.trim().toLowerCase().replace(/\s+/g, '_')}`);
  }
  if (budget !== null && budget !== undefined) {
    const tier = budget >= 2_000_000 ? 'high_value' : budget >= 100_000 ? 'mid_tier' : 'standard';
    tags.add(`budget:${tier}`);
  }
  return Array.from(tags);
}

export function normalizeHistoricalLead(raw: RawHistoricalLead): NormalizedHistoricalLead {
  const phone = normalizeUaePhone(raw.phone);
  const email = normalizeEmail(raw.email);
  const roles = normalizeLeadRoles(raw.role, raw.roles);
  const budget = parseBudgetAed(raw.budgetAed);
  const community = raw.community?.trim() || (raw.cluster ? 'DAMAC_HILLS_2' : null);
  const tags = buildLeadTags(roles, raw.cluster, budget);
  const name = raw.name.trim() || 'Unknown Contact';
  const dedupeKey = phone ? `phone:${phone}` : email ? `email:${email}` : `name:${name.toLowerCase()}`;

  return {
    name,
    phone,
    email,
    roles,
    budget,
    budgetCurrency: 'AED',
    community,
    tags,
    legacyYear: raw.legacyYear ?? null,
    source: raw.source?.trim() || 'HISTORICAL_MIGRATION',
    notes: raw.notes?.trim() || null,
    dedupeKey,
  };
}

export function deduplicateHistoricalLeads(rawLeads: RawHistoricalLead[]): NormalizedHistoricalLead[] {
  const byKey = new Map<string, NormalizedHistoricalLead>();
  for (const raw of rawLeads) {
    const norm = normalizeHistoricalLead(raw);
    const existing = byKey.get(norm.dedupeKey);
    if (!existing) {
      byKey.set(norm.dedupeKey, norm);
      continue;
    }
    const mergedRoles = Array.from(new Set([...existing.roles, ...norm.roles])) as LeadRole[];
    const mergedTags = Array.from(new Set([...existing.tags, ...norm.tags]));
    byKey.set(norm.dedupeKey, {
      ...existing,
      email: existing.email ?? norm.email,
      phone: existing.phone ?? norm.phone,
      budget: existing.budget ?? norm.budget,
      community: existing.community ?? norm.community,
      roles: mergedRoles,
      tags: mergedTags,
    });
  }
  return Array.from(byKey.values());
}
