/**
 * @file featureBridge.types.ts
 * @description AEG-112 One-Way Zoe -> AEGIS Feature Bridge types (Server).
 */

export type FeatureTicketStatus = 'QUEUED' | 'IN_PROGRESS' | 'SHIPPED';

export interface ZoeFeatureTicket {
  readonly id: string;
  readonly submittedByZoeId: string;
  readonly departmentCode: string;
  readonly bottleneckSummary: string;
  readonly revenueImpactAed: number;
  readonly targetAegisDirectorId: string;
  readonly status: FeatureTicketStatus;
  readonly createdAt: string;
}

export interface SubmitFeatureTicketInput {
  readonly submittedByZoeId: string;
  readonly departmentCode: string;
  readonly bottleneckSummary: string;
  readonly revenueImpactAed: number;
}
