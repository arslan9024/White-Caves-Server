/**
 * RelationshipEntities.data.ts
 * White Caves Real Estate LLC - All System Entities Seed Data
 * Standard: AEGIS Canonical Architecture (Strict Actor vs Object Separation - Law 010)
 * Single Purpose File Law: < 350 lines
 */

import type { EntityNode } from './RelationshipManager.types';

import { CANONICAL_ACTORS } from './RelationshipEntitiesActors.data';
import { CANONICAL_OBJECTS } from './RelationshipEntitiesObjects.data';

export const CANONICAL_ALL_ENTITIES: EntityNode[] = [...CANONICAL_ACTORS, ...CANONICAL_OBJECTS];

export const ENTITY_TYPE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'All Entities' },
  { id: 'ACTORS', label: '👤 Actors (People & Roles)' },
  { id: 'OBJECTS', label: '📦 Objects (Assets & Contracts)' },
  { id: 'DEVELOPER', label: '🏗️ Master Developers' },
  { id: 'REGISTRATION_TRUSTEE', label: '🏛️ DLD Registration Trustees' },
  { id: 'MORTGAGE_LENDER', label: '🏦 Mortgage & Escrow Banks' },
  { id: 'CORPORATE_SPV', label: '🏢 Corporate SPVs & Holdings' },
  { id: 'MOLLAK_ASSOCIATION', label: '📑 Mollak Associations' },
  { id: 'COMPANY', label: 'Companies & Developers' },
  { id: 'USER', label: 'Internal Staff & Brokers' },
  { id: 'LANDLORD', label: 'Landlords' },
  { id: 'TENANT', label: 'Tenants' },
  { id: 'BUYER', label: 'Buyers' },
  { id: 'SELLER', label: 'Sellers' },
  { id: 'PROPERTY', label: 'Properties & Units' },
  { id: 'TENANCY_CONTRACT', label: 'Contracts & Leases' },
  { id: 'DEAL_PIPELINE', label: 'Deals & Transactions' },
  { id: 'TAX_INVOICE', label: 'Tax Invoices (5% VAT)' },
  { id: 'CHEQUE', label: 'PDC Cheques' },
  { id: 'BANK_ACCOUNT', label: 'Bank Escrow Accounts' },
  { id: 'KYC_RECORD', label: 'KYC Sanctions Dockets' },
  { id: 'TRAKHEESI_PERMIT', label: 'Trakheesi Permits' },
];

