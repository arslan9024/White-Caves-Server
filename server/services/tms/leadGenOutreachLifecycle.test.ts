import { describe, expect, it } from 'vitest';
import {
  maskPhoneForPrivacy,
  transitionLeadGenToOutreach,
} from './leadGenOutreachLifecycle.fp.js';

describe('leadGenOutreachLifecycle.fp', () => {
  it('masks phone numbers for privacy', () => {
    expect(maskPhoneForPrivacy('+971505760056')).toBe('+971****056');
    expect(maskPhoneForPrivacy('12345')).toBe('***');
  });

  it('transitions LEAD_GEN (ICE_COLD) to OUTREACH_DISPATCH (QUEUED -> SUCCESS)', () => {
    const queued = transitionLeadGenToOutreach({
      phone: '+971551234567',
      alreadyDispatched: false,
    });
    expect(queued.leadGenTask.taskType).toBe('LEAD_GEN');
    expect(queued.leadGenTask.leadTemperature).toBe('ICE_COLD');
    expect(queued.leadGenTask.dispatchState).toBe('SAVED_TO_DB');
    expect(queued.outreachTask.taskType).toBe('OUTREACH_DISPATCH');
    expect(queued.outreachTask.dispatchState).toBe('QUEUED');

    const sent = transitionLeadGenToOutreach({
      phone: '+971551234567',
      alreadyDispatched: true,
    });
    expect(sent.outreachTask.dispatchState).toBe('SUCCESS');
    expect(sent.outreachTask.leadTemperature).toBe('COLD');
  });
});
