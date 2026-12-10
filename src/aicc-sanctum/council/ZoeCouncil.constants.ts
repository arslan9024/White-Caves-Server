export interface ZoeDepartmentRoute {
  readonly deptCode: string;
  readonly floorName: string;
  readonly directorCode: string;
  readonly supervisorCode: string;
}

export const ZOE_COO_IDENTITY = {
  actorId: 'ZOE-COO-01',
  displayName: 'AI Zoe',
  title: 'Chief Operating Officer (AICC Sanctum)',
  reportsTo: 'MD-01',
} as const;

export const ZOE_DEPARTMENT_ROUTES: Readonly<Record<string, ZoeDepartmentRoute>> = {
  LEASING: {
    deptCode: 'DEPT-01',
    floorName: 'Residential Leasing',
    directorCode: 'DIR-01',
    supervisorCode: 'SUP-01-1-01-1',
  },
  SALES: {
    deptCode: 'DEPT-02',
    floorName: 'Property Sales & Off-Plan',
    directorCode: 'DIR-02',
    supervisorCode: 'SUP-02-1-01-1',
  },
  COMPLIANCE: {
    deptCode: 'DEPT-04',
    floorName: 'DLD & Ejari Compliance',
    directorCode: 'DIR-04',
    supervisorCode: 'SUP-04-1-01-1',
  },
  OPERATIONS: {
    deptCode: 'DEPT-12',
    floorName: 'Executive Operations & WhatsApp',
    directorCode: 'DIR-12',
    supervisorCode: 'SUP-12-1-01-1',
  },
};
