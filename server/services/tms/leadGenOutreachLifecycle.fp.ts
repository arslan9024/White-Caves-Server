/**
 * @file leadGenOutreachLifecycle.fp.ts
 * @description Pure-FP TMS & ORMS lifecycle definitions for LEAD_GEN and OUTREACH_DISPATCH (AEG-042).
 */

export type TmsLifecycleTaskType = 'LEAD_GEN' | 'OUTREACH_DISPATCH';
export type LeadTemperatureLevel = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT' | 'BURNING_HOT' | 'DEAL';
export type OutreachDispatchState = 'SAVED_TO_DB' | 'QUEUED' | 'IN_PROCESS' | 'SUCCESS' | 'FAILED';

export interface TmsLifecycleTaskRecord {
  taskType: TmsLifecycleTaskType;
  partNumber: '7' | '8';
  supervisorActor: string;
  departmentCode: 'DEPT-04';
  divisionCode: 'DIV-04-2';
  unitCode: 'UNIT-04-2-01';
  leadTemperature: LeadTemperatureLevel;
  dispatchState: OutreachDispatchState;
}

export function maskPhoneForPrivacy(phone: string | null | undefined): string {
  const raw = String(phone || '').trim();
  if (raw.length <= 6) return '***';
  return `${raw.slice(0, 4)}****${raw.slice(-3)}`;
}

export function transitionLeadGenToOutreach(params: {
  phone: string | null | undefined;
  alreadyDispatched: boolean;
  failed?: boolean;
}): {
  maskedPhone: string;
  leadGenTask: TmsLifecycleTaskRecord;
  outreachTask: TmsLifecycleTaskRecord;
} {
  const maskedPhone = maskPhoneForPrivacy(params.phone);
  const leadGenTask: TmsLifecycleTaskRecord = {
    taskType: 'LEAD_GEN',
    partNumber: '7',
    supervisorActor: 'SQD-04-2-01-1',
    departmentCode: 'DEPT-04',
    divisionCode: 'DIV-04-2',
    unitCode: 'UNIT-04-2-01',
    leadTemperature: 'ICE_COLD',
    dispatchState: 'SAVED_TO_DB',
  };

  const dispatchState: OutreachDispatchState = params.alreadyDispatched
    ? 'SUCCESS'
    : params.failed
      ? 'FAILED'
      : 'QUEUED';

  const outreachTask: TmsLifecycleTaskRecord = {
    taskType: 'OUTREACH_DISPATCH',
    partNumber: '8',
    supervisorActor: 'SQD-04-2-01-2',
    departmentCode: 'DEPT-04',
    divisionCode: 'DIV-04-2',
    unitCode: 'UNIT-04-2-01',
    leadTemperature: params.alreadyDispatched ? 'COLD' : 'ICE_COLD',
    dispatchState,
  };

  return { maskedPhone, leadGenTask, outreachTask };
}
