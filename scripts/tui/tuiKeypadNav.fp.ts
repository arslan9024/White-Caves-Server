/**
 * tuiKeypadNav.fp.ts — Pure Phone Keypad Navigation State Machine for `npm run tui`.
 * Supports 1-9 numbered items, 0 (Back), 00 (Home, 350ms double-zero buffer),
 * and Up/Down arrow synchronization with Enter execution.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export type TuiScreenId =
  | 'HOME'
  | 'FLEET'
  | 'PAIRING'
  | 'CAMPAIGNS'
  | 'HYGIENE'
  | 'BACKUPS';

export type TuiActionId =
  | 'NAV_FLEET'
  | 'NAV_PAIRING'
  | 'NAV_CAMPAIGNS'
  | 'NAV_HYGIENE'
  | 'NAV_BACKUPS'
  | 'RECOVER_MASTER'
  | 'RECONNECT_ALL'
  | 'REFRESH_HEALTH'
  | 'PAIR_PROMPT'
  | 'PAIR_SIM'
  | 'CLEAR_REVIEW'
  | 'CLEAR_REVIEW_SIM'
  | 'CLEAR_OUTPUT'
  | 'AEGIS_HEALTH'
  | 'CHROMIUM_HYGIENE'
  | 'BACK'
  | 'HOME'
  | 'QUIT';

export interface KeypadMenuItem {
  key: string; // '1'..'9', '0', '00', 'q'
  label: string;
  action: TuiActionId;
  targetScreen?: TuiScreenId;
  phoneDigits?: string;
}

export interface KeypadSimOption {
  phoneDigits: string;
  maskedId?: string;
  status: string;
}

export interface KeypadNavState {
  stack: TuiScreenId[];
  selectedIndex: number;
  lastZeroAtMs: number;
  inputBuffer: string;
  sims?: readonly KeypadSimOption[];
}

export const DOUBLE_ZERO_WINDOW_MS = 350;

export const KEYPAD_MENUS: Record<TuiScreenId, readonly KeypadMenuItem[]> = {
  HOME: [
    { key: '1', label: 'Fleet Control', action: 'NAV_FLEET', targetScreen: 'FLEET' },
    { key: '2', label: '8-Digit Pairing', action: 'NAV_PAIRING', targetScreen: 'PAIRING' },
    { key: '3', label: 'Campaigns & Dispatch', action: 'NAV_CAMPAIGNS', targetScreen: 'CAMPAIGNS' },
    { key: '4', label: 'Server & Chromium Hygiene', action: 'NAV_HYGIENE', targetScreen: 'HYGIENE' },
    { key: '5', label: 'Backups & Quarantine', action: 'NAV_BACKUPS', targetScreen: 'BACKUPS' },
    { key: '6', label: 'Refresh Health', action: 'REFRESH_HEALTH' },
    { key: '7', label: 'Clear Output', action: 'CLEAR_OUTPUT' },
    { key: '8', label: 'Aegis Health', action: 'AEGIS_HEALTH' },
    { key: '9', label: 'Quit', action: 'QUIT' },
  ],
  FLEET: [
    { key: '1', label: 'Recover Master Now', action: 'RECOVER_MASTER' },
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
  CAMPAIGNS: [
    { key: '1', label: 'Refresh Dispatch Health', action: 'REFRESH_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
  HYGIENE: [
    { key: '1', label: 'Run Chromium Hygiene', action: 'CHROMIUM_HYGIENE' },
    { key: '2', label: 'Aegis Health Check', action: 'AEGIS_HEALTH' },
    { key: '0', label: 'Back', action: 'BACK' },
    { key: '00', label: 'Home', action: 'HOME' },
  ],
  BACKUPS: [
    { key: '1', label: 'Clear Review / Probation', action: 'CLEAR_REVIEW' },
    { key: '2', label: 'Refresh Quarantine State', action: 'REFRESH_HEALTH' },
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

export function resolveKeypadSimSlotIndex(
  sims: readonly KeypadSimOption[],
  phoneDigits: string,
): number {
  return sims.findIndex((item) => item.phoneDigits === phoneDigits);
}

export function getActiveMenuItems(state: KeypadNavState): readonly KeypadMenuItem[] {
  const screen = getActiveScreen(state);
  const sims = state.sims ?? [];
  if ((screen === 'BACKUPS' || screen === 'PAIRING') && sims.length > 0) {
    const action: TuiActionId = screen === 'BACKUPS' ? 'CLEAR_REVIEW_SIM' : 'PAIR_SIM';
    const visibleSims = sims.slice(0, 9);
    const simItems: KeypadMenuItem[] = visibleSims.map((s) => {
      const slotIndex = resolveKeypadSimSlotIndex(visibleSims, s.phoneDigits);
      const maskedLabel = s.maskedId ?? `***${s.phoneDigits.slice(-4)}`;
      return {
        key: String(slotIndex + 1),
        label: `${maskedLabel} (${s.status})`,
        action,
        phoneDigits: s.phoneDigits,
      };
    });
    return [
      ...simItems,
      { key: '0', label: 'Back', action: 'BACK' },
      { key: '00', label: 'Home', action: 'HOME' },
    ];
  }
  return KEYPAD_MENUS[screen];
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
