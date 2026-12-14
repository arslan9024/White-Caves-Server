// server/domains/maintenance/maintenance.oop.ts (< 350 lines | AEG-042)
export type MaintenanceApprovalMode = 'AUTO_DISPATCH' | 'LANDLORD_APPROVAL_REQUIRED';

export interface MaintenanceTicketSnapshot {
  readonly ticketId: string;
  readonly estimatedCostAed: number;
  readonly approvalMode: MaintenanceApprovalMode;
  readonly status: 'OPEN' | 'DISPATCHED' | 'AWAITING_LANDLORD' | 'RESOLVED';
}

export const MAINTENANCE_AUTO_DISPATCH_THRESHOLD_AED = 500;

export class MaintenanceTicketAggregate {
  private state: MaintenanceTicketSnapshot;

  constructor(ticketId: string, estimatedCostAed: number) {
    const approvalMode: MaintenanceApprovalMode =
      estimatedCostAed < MAINTENANCE_AUTO_DISPATCH_THRESHOLD_AED
        ? 'AUTO_DISPATCH'
        : 'LANDLORD_APPROVAL_REQUIRED';
    this.state = Object.freeze({
      ticketId,
      estimatedCostAed,
      approvalMode,
      status: approvalMode === 'AUTO_DISPATCH' ? 'DISPATCHED' : 'AWAITING_LANDLORD',
    });
  }

  public get snapshot(): Readonly<MaintenanceTicketSnapshot> {
    return this.state;
  }
}
