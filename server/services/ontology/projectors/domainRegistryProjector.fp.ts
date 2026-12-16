/**
 * @file server/services/ontology/projectors/domainRegistryProjector.fp.ts
 * @description Pure FP projectors converting Prisma rows into OntologyNodes with AEG-043-P masking.
 * @governance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-046 (Pure FP), AEG-047
 */

import type {
  EmployeeSeatStatus,
  EmployeeWorkforceType,
  StakeholderCategory,
} from '../../../../shared/contracts/ontologyDomain.contract.js';
import type { OntologyNode } from '../../../../shared/contracts/ontologyRelation.contract.js';

export interface RawEmployeeRow {
  id: string;
  fullName: string;
  departmentId?: string | null;
  workforceType: EmployeeWorkforceType;
  seatStatus: EmployeeSeatStatus;
  tierLevel: number;
  personaCode?: string | null;
}

export interface RawStakeholderRow {
  id: string;
  fullName: string;
  category: StakeholderCategory;
  community?: string | null;
  cluster?: string | null;
  companyName?: string | null;
  phoneNumber?: string | null;
}

export interface RawPropertyRow {
  id: string;
  title: string;
  community?: string | null;
  doorNumber?: string | null;
  plotNumber?: string | null;
  sdNumber?: string | null;
  municipalityNo?: string | null;
  dewaPremiseNo?: string | null;
}

export interface RawLeadRow {
  id: string;
  fullName: string;
  status?: string | null;
  phoneNumber?: string | null;
}

export interface RawDealRow {
  id: string;
  title: string;
  stage?: string | null;
  amountAed?: number | null;
}

export interface RawClientRow {
  id: string;
  fullName: string;
  clientType?: string | null;
  phoneNumber?: string | null;
}

export function maskPhoneNumber(phone?: string | null): string {
  if (!phone || phone.trim().length < 4) return '***-****';
  const trimmed = phone.trim();
  return `***-***-${trimmed.slice(-4)}`;
}

export function maskSensitivePropertyFields(prop: RawPropertyRow): {
  masked: boolean;
  communityLabel: string;
} {
  const hasSensitive = Boolean(
    prop.doorNumber ||
      prop.plotNumber ||
      prop.sdNumber ||
      prop.municipalityNo ||
      prop.dewaPremiseNo,
  );
  return {
    masked: hasSensitive || true,
    communityLabel: prop.community ? `${prop.community} · [AEG-043-P Masked]` : '[AEG-043-P Masked]',
  };
}

export function projectEmployeeNode(row: RawEmployeeRow): OntologyNode {
  const isAi = row.workforceType === 'AI';
  return {
    id: `EMP_${row.id}`,
    kind: 'ACTOR',
    domain: 'EMPLOYEES',
    branchScope: isAi ? 'AICC_SANCTUM' : 'THE_HUB',
    tierLevel: row.tierLevel,
    label: row.fullName,
    subtitle: `${row.workforceType} · ${row.seatStatus}${row.personaCode ? ` · ${row.personaCode}` : ''}`,
    isVacant: row.seatStatus === 'VACANT',
    meta: {
      workforceType: row.workforceType,
      seatStatus: row.seatStatus,
    },
  };
}

export function projectStakeholderNode(row: RawStakeholderRow): OntologyNode {
  return {
    id: `STK_${row.id}`,
    kind: 'ACTOR',
    domain: 'STAKEHOLDERS',
    branchScope: 'SHARED',
    tierLevel: 4,
    label: row.fullName,
    subtitle: `${row.category}${row.community ? ` · ${row.community}` : ''}${row.companyName ? ` · ${row.companyName}` : ''}`,
    masked: true,
    meta: {
      category: row.category,
      maskedPhone: maskPhoneNumber(row.phoneNumber),
    },
  };
}

export function projectPropertyNode(row: RawPropertyRow): OntologyNode {
  const { masked, communityLabel } = maskSensitivePropertyFields(row);
  return {
    id: `PROP_${row.id}`,
    kind: 'OBJECT',
    domain: 'PROPERTIES',
    branchScope: 'SHARED',
    tierLevel: 4,
    label: row.title,
    subtitle: communityLabel,
    masked,
    meta: {
      aeg043pMasked: true,
    },
  };
}

export function projectLeadNode(row: RawLeadRow): OntologyNode {
  return {
    id: `LEAD_${row.id}`,
    kind: 'OBJECT',
    domain: 'LEADS',
    branchScope: 'SHARED',
    tierLevel: 4,
    label: row.fullName,
    subtitle: `${row.status ?? 'NEW'} · ${maskPhoneNumber(row.phoneNumber)}`,
    masked: true,
  };
}

export function projectDealNode(row: RawDealRow): OntologyNode {
  return {
    id: `DEAL_${row.id}`,
    kind: 'OBJECT',
    domain: 'DEALS',
    branchScope: 'SHARED',
    tierLevel: 4,
    label: row.title,
    subtitle: `${row.stage ?? 'ACTIVE'}${row.amountAed !== undefined && row.amountAed !== null ? ` · AED ${row.amountAed.toLocaleString('en-US')}` : ''}`,
    masked: true,
  };
}

export function projectClientNode(row: RawClientRow): OntologyNode {
  return {
    id: `CLIENT_${row.id}`,
    kind: 'OBJECT',
    domain: 'CLIENTS',
    branchScope: 'SHARED',
    tierLevel: 4,
    label: row.fullName,
    subtitle: `${row.clientType ?? 'CLIENT'} · ${maskPhoneNumber(row.phoneNumber)}`,
    masked: true,
  };
}
