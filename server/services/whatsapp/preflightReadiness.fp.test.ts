import { describe, it, expect } from 'vitest';
import { evaluateFleetPreflight } from './preflightReadiness.fp.js';

describe('preflightReadiness.fp — 08:55 GST Fleet Readiness Check', () => {
  it('reports ready=true when connected hunters meet threshold and lists disconnected ones', () => {
    const res = evaluateFleetPreflight(
      [
        { phoneNumber: '+971505760056', isConnected: true, isPrimary: true },
        { phoneNumber: '+971553633595', isConnected: true },
        { phoneNumber: '+971589969886', isConnected: false },
      ],
      2,
    );
    expect(res).toEqual({
      ready: false,
      connectedHunters: 1,
      disconnectedHunters: ['+971589969886'],
    });
  });
});
