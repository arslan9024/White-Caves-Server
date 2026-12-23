export interface SecondarySaleSeedSpec {
  readonly dealNumber: string;
  readonly businessActivity: 'SECONDARY_RESALE' | 'OFF_PLAN_PRIMARY';
  readonly supervisorActorCode: 'SUP-SM-06' | 'SUP-OP-06';
  readonly stage: string;
  readonly propertyTitle: string;
  readonly agreedPriceAed: number;
}

export const SECONDARY_SALE_SEED_SPECS: readonly SecondarySaleSeedSpec[] = [
  {
    dealNumber: 'WC-SEC-2026-0001',
    businessActivity: 'SECONDARY_RESALE',
    supervisorActorCode: 'SUP-SM-06',
    stage: 'CONTRACT_F_SIGNED',
    propertyTitle: 'Marina Gate Tower 2 — Unit 2404',
    agreedPriceAed: 3_450_000,
  },
  {
    dealNumber: 'WC-SEC-2026-0002',
    businessActivity: 'SECONDARY_RESALE',
    supervisorActorCode: 'SUP-SM-06',
    stage: 'TRUSTEE_TRANSFER_SCHEDULED',
    propertyTitle: 'Downtown Views II — Unit 1802',
    agreedPriceAed: 2_890_000,
  },
  {
    dealNumber: 'WC-OP-2026-0001',
    businessActivity: 'OFF_PLAN_PRIMARY',
    supervisorActorCode: 'SUP-OP-06',
    stage: 'DEVELOPER_SPA_SIGNED',
    propertyTitle: 'Emaar Beachfront — Bayview 1205',
    agreedPriceAed: 4_120_000,
  },
];
