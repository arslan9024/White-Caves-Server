/**
 * tuiKeypadNav.fp.ts — Pure Phone Keypad Navigation State Machine for `npm run tui`.
 * Supports 1-9 numbered items, 0 (Back), 00 (Home, 350ms double-zero buffer),
 * and Up/Down arrow synchronization with Enter execution.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export type TuiScreenId = 'HOME' | 'FLEET' | 'PAIRING' | 'REVIEW' | 'HEALTH';

export type TuiActionId =
  | 'NAV_FLEET'
  | 'NAV_PAIRING'
  | 'NAV_REVIEW'
  | 'NAV_HEALTH'
  | 'RECOVER_MASTER'
  | 'RECONNECT_ALL'
  | 'REFRESH_HEALTH'
  | 'PAIR_PROMPT'
  | 'CLEAR_REVIEW'
  | 'BACK'
  | 'HOME'
  | 'QUIT';

export interface KeypadMenuItem {
  key: string; // '1'..'9', '0', '00', 'q'
  label: string;
  action: TuiActionId;
  targetScreen?: TuiScreenId;
}

export interface KeypadNavState {
  stack: TuiScreenId[];
  selectedIndex: number;
  lastZeroAtMs: number;
  inputBuffer: string;
}

export const DOUBLE_ZERO_WINDOW_MS = 350;

export const KEYPAD_MENUS: Record<TuiScreenId, readonly KeypadMenuItem[]> = {
  HOME: [
    { key: '1', label: 'Fleet Actions', action: 'NAV_FLEET', targetScreen: 'FLEET' },
    { key: '2', label: 'SIM Pairing (8-Digit)', action: 'NAV_PAIRING', targetScreen: 'PAIRING' },
    { key: '3', label: 'Review & Quarantine', action: 'NAV_REVIEW', targetScreen: 'REVIEW' },
    { key: '4', label: 'Server Health', action: 'NAV_HEALTH', targetScreen: 'HEALTH' },
    { key: '5', label: 'Recover Master Now', action: 'RECOVER_MASTER' },
    { key: '6', label: 'Reconnect All', action: 'RECONNECT_ALL' },
    { key: 'q', label: 'Quit Console', action: 'QUIT' },
  ],
  FLEET: [
    { key: '1', label: 'Recover Master SIM', action: 'RECOVER_MASTER' },
    { key: '2', label: 'Reconnect All Disconnected', action: 'RECONNECT_ALL' },
    { key: '3', label: 'Refresh Fleet Health', action: 'REFRESH_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
  PAIRING: [
    { key: '1', label: 'Pair SIM (8-Digit Code)', action: 'PAIR_PROMPT' },
    { key: '2', label: 'Refresh Pairing State', action: 'REFRESH_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
  REVIEW: [
    { key: '1', label: 'Clear Review / Probation', action: 'CLEAR_REVIEW' },
    { key: '2', label: 'Refresh Review Guard', action: 'REFRESH_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
  HEALTH: [
    { key: '1', label: 'Refresh Health Snapshot', action: 'REFRESH_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
};

export function createInitialKeypadState(): KeypadNavState {
  return {
    stack: ['HOME'],
    selectedIndex: 0,
    lastZeroAtMs: 0,
    inputBuffer: '',
  };
}

export function getActiveScreen(state: KeypadNavState): TuiScreenId {
  return state.stack[state.stack.length - 1] ?? 'HOME';
}

export function getActiveMenuItems(state: KeypadNavState): readonly KeypadMenuItem[] {
  return KEYPAD_MENUS[getActiveScreen(state)];
}

export function getBreadcrumb(state: KeypadNavState): string {
  return state.stack.join(' > ');
}

export function moveSelection(state: KeypadNavState, delta: -1 | 1): KeypadNavState {
  const items = getActiveMenuItems(state);
  if (items.length === 0) return state;
  const nextIndex = (state.selectedIndex + delta + items.length) % items.length;
  return { ...state, selectedIndex: nextIndex };
}

export function navigateBack(state: KeypadNavState): KeypadNavState {
  if (state.stack.length <= 1) return { ...state, selectedIndex: 0 };
  return {
    ...state,
    stack: state.stack.slice(0, -1),
    selectedIndex: 0,
  };
}

export function navigateHome(state: KeypadNavState): KeypadNavState {
  return {
    ...state,
    stack: ['HOME'],
    selectedIndex: 0,
  };
}

export function applyMenuItem(
  state: KeypadNavState,
  item: KeypadMenuItem,
): { nextState: KeypadNavState; executedAction: TuiActionId } {
  if (item.targetScreen) {
    return {
      nextState: {
        ...state,
        stack: [...state.stack, item.targetScreen],
        selectedIndex: 0,
      },
      executedAction: item.action,
    };
  }
  if (item.action === 'BACK') {
    return { nextState: navigateBack(state), executedAction: 'BACK' };
  }
  if (item.action === 'HOME') {
    return { nextState: navigateHome(state), executedAction: 'HOME' };
  }
  return { nextState: state, executedAction: item.action };
}

export function handleZeroKey(
  state: KeypadNavState,
  nowMs: number,
): { nextState: KeypadNavState; executedAction: 'BACK' | 'HOME' } {
  const isDoubleZero = state.lastZeroAtMs > 0 && nowMs - state.lastZeroAtMs <= DOUBLE_ZERO_WINDOW_MS;
  if (isDoubleZero) {
    return {
      nextState: { ...navigateHome(state), lastZeroAtMs: 0 },
      executedAction: 'HOME',
    };
  }
  return {
    nextState: { ...navigateBack(state), lastZeroAtMs: nowMs },
    executedAction: 'BACK',
  };
}

export function handleKeypadKey(
  state: KeypadNavState,
  key: string,
  nowMs = Date.now(),
): { nextState: KeypadNavState; executedAction: TuiActionId | null } {
  if (key === '0') {
    return handleZeroKey(state, nowMs);
  }
  if (key === '00') {
    return {
      nextState: { ...navigateHome(state), lastZeroAtMs: 0 },
      executedAction: 'HOME',
    };
  }
  const items = getActiveMenuItems(state);
  const matchIdx = items.findIndex((i) => i.key === key);
  if (matchIdx === -1) {
    return { nextState: state, executedAction: null };
  }
  const { nextState, executedAction } = applyMenuItem(
    { ...state, selectedIndex: matchIdx },
    items[matchIdx],
  );
  return { nextState, executedAction };
}

export function executeSelectedMenuItem(
  state: KeypadNavState,
): { nextState: KeypadNavState; executedAction: TuiActionId | null } {
  const items = getActiveMenuItems(state);
  const item = items[state.selectedIndex];
  if (!item) return { nextState: state, executedAction: null };
  return applyMenuItem(state, item);
}
