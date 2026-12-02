import { describe, it, expect } from 'vitest';
import { evaluateInboundDnc } from './dncInboundListener.fp.js';

describe('dncInboundListener.fp — Multi-SIM DNC/STOP Detection', () => {
  it('flags STOP and Arabic opt-out messages across any SIM', () => {
    expect(evaluateInboundDnc('+971553633595', '+971501112233', 'STOP').shouldSuppress).toBe(true);
    expect(evaluateInboundDnc('+971589969886', '+971501112233', 'توقف').shouldSuppress).toBe(true);
    expect(evaluateInboundDnc('+971553633595', '+971501112233', 'Yes interested').shouldSuppress).toBe(false);
  });
});
