export type OrgJobRole =
  | 'MANAGING_DIRECTOR'
  | 'COO'
  | 'DIRECTOR'
  | 'MANAGER'
  | 'ASSISTANT_MANAGER'
  | 'SUPERVISOR'
  | 'TEAM_LEADER'
  | 'LEASING_AGENT'
  | 'DOCUMENT_CONTROLLER'
  | 'LANDLORD'
  | 'TENANT';

export type ClearanceLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type LeasingTaskPermission =
  | 'RUN_HUNTER_OUTREACH_CAMPAIGN'
  | 'ADD_HUNTER_WHATSAPP_SIM'
  | 'LOG_DISCOVERED_INVENTORY'
  | 'VIEW_OWN_DISCOVERED_INVENTORY'
  | 'VIEW_TEAM_DISCOVERED_INVENTORY'
  | 'VIEW_ALL_COMPANY_INVENTORY'
  | 'SUPERVISE_LEASING_SQUAD'
  | 'MANAGE_DEPARTMENT_OPERATIONS'
  | 'SEND_PRIMARY_MASTER_FOLLOWUP'
  | 'NEGOTIATE_LANDLORD_PRICE'
  | 'SCHEDULE_MD_CALENDAR_MEETING'
  | 'PUBLISH_LIVE_WEB_LISTING'
  | 'SCHEDULE_TENANT_VIEWING'
  | 'SUBMIT_TENANT_OFFER'
  | 'APPROVE_LANDLORD_OFFER'
  | 'COLLECT_CHEQUES_AND_FEES'
  | 'VERIFY_PAYMENT_CLEARANCE'
  | 'UPLOAD_EJARI_AND_DEWA'
  | 'VIP_PROXY_UPLOAD_ON_BEHALF'
  | 'ENFORCE_GOOGLE_DRIVE_FORMULA';

export interface RoleClearanceDefinition {
  role: OrgJobRole;
  title: string;
  reportsToRole: OrgJobRole | 'SELF_SOVEREIGN';
  clearanceLevel: ClearanceLevel;
  canSeeAllInventory: boolean;
  canUsePrimaryMasterWhatsApp: boolean;
  canAddOwnHunterWhatsApp: boolean;
  isHumanFilledToday: boolean;
  openHumanPositionsCount: number;
  permissions: LeasingTaskPermission[];
}
