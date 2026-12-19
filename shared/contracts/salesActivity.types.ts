/**
 * @file shared/contracts/salesActivity.types.ts
 * @description Canonical Business Activity & Floor 6 Supervisor Routing Types
 * @compliance AEG-042 (< 350 lines), AEG-046 (Pure Types), TURING-ECOSYSTEM-SYNC-016
 */

export type SalesBusinessActivity = 'OFF_PLAN_PRIMARY' | 'SECONDARY_RESALE';

export type BusinessActivity = 'LEASING' | SalesBusinessActivity;

export type RegistrationTrack =
  | 'EJARI_TENANCY'
  | 'DEVELOPER_SPA_OQOOD'
  | 'DLD_TRUSTEE_TRANSFER';

export interface FloorSupervisorBinding {
  readonly activity: BusinessActivity;
  readonly supervisorName: string;
  readonly supervisorCode: 'SUP-LS-06' | 'SUP-OP-06' | 'SUP-SM-06';
  readonly actorId: 'EMP-DAISY' | 'EMP-CLAIRE' | 'EMP-VICTORIA';
  readonly floor: 6;
  readonly deptCode: 'DEPT-05';
  readonly divisionCode: 'MGR-05-1' | 'MGR-05-2' | 'MGR-05-3';
  readonly registrationTrack: RegistrationTrack;
  readonly requiresTrusteeGate: boolean;
}
