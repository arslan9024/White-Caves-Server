/**
 * tuiMenuRegistry.fp.ts — Pure FP Dynamic Menu Registry for `npm run tui`.
 * Extensible 1-9 keypad menu with live status badges (:5000 health, ***0056 session, GST window, agent count).
 * Supports dynamic updates from Socket.IO (`whatsapp:fleet:update`, `aegis:status`) and `/menu reload`.
 * AEG-042 (<350 lines) | AEG-043-P (E.164 masking) | AEG-046 (Pure FP)
 */

export type MenuActionType =
  | 'HEALTH_REFRESH'
  | 'MASTER_RECONNECT'
  | 'PAIR_MASTER_QR'
  | 'PAIR_SIM_CODE'
  | 'DISCONNECT_SIM'
  | 'GST_SCHEDULE_CHECK'
  | 'LIST_AGENTS'
  | 'TOGGLE_TAB'
  | 'CLEAR_OUTPUT';

export interface TuiMenuItem {
  readonly key: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
  readonly label: string;
  readonly action: MenuActionType;
  readonly badge?: string;
}

export interface TuiMenuContext {
  readonly serverPort: number;
  readonly serverOnline: boolean;
  readonly masterStatus: string;
  readonly masterMaskedPhone: string;
  readonly gstWindowLabel: string;
  readonly activeAgentCount: number;
  readonly readySims: number;
  readonly totalSims: number;
}

export function formatGstWindowBadge(hourGst: number, minuteGst: number): string {
  const totalMinutes = hourGst * 60 + minuteGst;
  if (totalMinutes >= 23 * 60 || totalMinutes < 7 * 60 + 30) return 'NIGHT REST';
  if (totalMinutes >= 13 * 60 + 30 && totalMinutes < 15 * 60) return 'MIDDAY BREAK';
  if (totalMinutes >= 8 * 60 && totalMinutes < 20 * 60) return 'ACTIVE GST';
  return 'OFF-HOURS';
}

export function getCurrentDubaiGstWindow(now: Date = new Date()): string {
  const dubaiStr = now.toLocaleString('en-GB', {
    timeZone: 'Asia/Dubai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [hStr, mStr] = dubaiStr.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return formatGstWindowBadge(h, m);
}

export function buildDynamicMenu(ctx: TuiMenuContext): readonly TuiMenuItem[] {
  const serverBadge = ctx.serverOnline ? `:${ctx.serverPort} ON` : `:${ctx.serverPort} OFF`;
  const masterBadge = `${ctx.masterMaskedPhone} ${ctx.masterStatus}`;
  const fleetBadge = `${ctx.readySims}/${ctx.totalSims} READY`;

  return [
    { key: '1', label: 'Refresh Fleet Health', action: 'HEALTH_REFRESH', badge: serverBadge },
    { key: '2', label: 'Reconnect Master WA', action: 'MASTER_RECONNECT', badge: masterBadge },
    { key: '3', label: 'Pair Master QR', action: 'PAIR_MASTER_QR' },
    { key: '4', label: 'Pair SIM via Code', action: 'PAIR_SIM_CODE', badge: fleetBadge },
    { key: '5', label: 'Disconnect SIM', action: 'DISCONNECT_SIM' },
    { key: '6', label: 'GST Window Status', action: 'GST_SCHEDULE_CHECK', badge: ctx.gstWindowLabel },
    { key: '7', label: 'Active AI Agents', action: 'LIST_AGENTS', badge: `${ctx.activeAgentCount} ONLINE` },
    { key: '8', label: 'Switch Output Tab', action: 'TOGGLE_TAB' },
    { key: '9', label: 'Clear Output Panel', action: 'CLEAR_OUTPUT' },
  ];
}

export function findMenuItemByKey(
  menu: readonly TuiMenuItem[],
  key: string,
): TuiMenuItem | undefined {
  return menu.find((item) => item.key === key);
}
