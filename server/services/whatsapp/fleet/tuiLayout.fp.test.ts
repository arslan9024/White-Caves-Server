import { describe, expect, it } from 'vitest';
import {
  createInitialKeypadState,
  executeSelectedMenuItem,
  getActiveScreen,
  getBreadcrumb,
  handleKeypadKey,
  moveSelection,
} from '../../../../scripts/tui/tuiKeypadNav.fp.js';
import {
  computeSplitDimensions,
  maskE164Phone,
  renderSplitScreen,
  type TuiSimRow,
} from '../../../../scripts/tui/tuiLayout.fp.js';

describe('tuiKeypadNav.fp & tuiLayout.fp (Wave 2)', () => {
  it('computes exact 1/4 left and 3/4 right split dimensions', () => {
    const dims = computeSplitDimensions(120);
    expect(dims.leftWidth).toBe(30); // 25% of 120
    expect(dims.rightWidth).toBe(89); // 120 - 30 - 1
  });

  it('supports 1-9 navigation, 0 Back, and 00 Home double-tap within 350ms', () => {
    let state = createInitialKeypadState();
    expect(getActiveScreen(state)).toBe('HOME');

    // Press '1' -> Fleet Actions
    const r1 = handleKeypadKey(state, '1', 1000);
    state = r1.nextState;
    expect(getActiveScreen(state)).toBe('FLEET');
    expect(getBreadcrumb(state)).toBe('HOME > FLEET');

    // Press '0' once -> Back to HOME
    const rBack = handleKeypadKey(state, '0', 2000);
    state = rBack.nextState;
    expect(rBack.executedAction).toBe('BACK');
    expect(getActiveScreen(state)).toBe('HOME');

    // Navigate into FLEET again, then rapid '0' + '0' within 350ms -> HOME
    state = handleKeypadKey(state, '1', 3000).nextState;
    const z1 = handleKeypadKey(state, '0', 3100);
    const z2 = handleKeypadKey(z1.nextState, '0', 3250);
    expect(z2.executedAction).toBe('HOME');
    expect(getActiveScreen(z2.nextState)).toBe('HOME');
  });

  it('synchronizes Up/Down arrow movement with Enter execution', () => {
    let state = createInitialKeypadState();
    state = moveSelection(state, 1); // index 1 -> SIM Pairing
    const exec = executeSelectedMenuItem(state);
    expect(getActiveScreen(exec.nextState)).toBe('PAIRING');
  });

  it('masks E.164 phone numbers per AEG-043-P and renders split panels', () => {
    expect(maskE164Phone('+971501230056')).toBe('***0056');
    const output = renderSplitScreen(
      {
        navState: createInitialKeypadState(),
        summary: { total: 2, ready: 1, syncing: 0, needsPairing: 1, underReview: 0, disconnected: 0 },
        masterStatus: 'READY',
        sims: [
          { phoneDigits: '971501230056', maskedPhone: '***0056', role: 'MASTER', status: 'READY' },
          { phoneDigits: '971509996136', maskedPhone: '***6136', role: 'WORKER', status: 'UNDER_REVIEW', reviewGuardReason: '2X_PROBATION' },
        ] as unknown as TuiSimRow[],
        logs: ['Booted cleanly'],
        promptMode: null,
      },
      120,
    );
    expect(output).toContain('***0056');
    expect(output).toContain('***6136');
    expect(output).not.toContain('971501230056');
    expect(output).toContain('KEYPAD: HOME');
    expect(output).toContain('WHITE CAVES SERVER');
  });

  it('renders masterSchedule telemetry fields in the Fleet panel', () => {
    const output = renderSplitScreen(
      {
        navState: createInitialKeypadState(),
        summary: { total: 1, ready: 1, syncing: 0, needsPairing: 0, underReview: 0, disconnected: 0 },
        masterStatus: 'READY',
        masterSchedule: {
          scheduleState: 'DAY_BREAK',
          isWorkAllowed: false,
          nextTransitionAtGst: '15:00 GST',
          queuedOffHoursInboundCount: 4,
        },
        sims: [{ phoneDigits: '971501230056', maskedPhone: '***0056', role: 'MASTER', status: 'READY' }] as unknown as TuiSimRow[],
        logs: [],
        promptMode: null,
      },
      120,
    );
    expect(output).toContain('DAY_BREAK');
    expect(output).toContain('OFF_HOURS');
    expect(output).toContain('15:00 GST');
    expect(output).toContain('Queued:');
    expect(output).toContain('4');
  });
});
