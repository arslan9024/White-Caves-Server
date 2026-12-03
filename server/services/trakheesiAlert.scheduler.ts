/**
 * Trakheesi 30d/14d/7d/1d Expiry Alert Scheduler (Fix 60)
 */
export type AlertWindowDays = 30 | 14 | 7 | 1;

export interface TrakheesiPermitRecord {
  propertyId: string;
  permitNumber: string;
  expiresAtIso: string;
  agentPhone: string;
}

export interface TrakheesiAlert {
  propertyId: string;
  permitNumber: string;
  windowDays: AlertWindowDays;
  agentPhone: string;
  message: string;
}

const ALERT_WINDOWS: readonly AlertWindowDays[] = [30, 14, 7, 1];

export class TrakheesiAlertScheduler {
  evaluateAlerts(records: readonly TrakheesiPermitRecord[], now: Date = new Date()): TrakheesiAlert[] {
    const alerts: TrakheesiAlert[] = [];
    for (const rec of records) {
      const diffMs = new Date(rec.expiresAtIso).getTime() - now.getTime();
      const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
      if (daysLeft <= 0) continue;

      const matchedWindow = ALERT_WINDOWS.find((w: any) => daysLeft <= w && daysLeft > (w === 1 ? 0 : w === 7 ? 1 : w === 14 ? 7 : 14));
      if (matchedWindow) {
        alerts.push({
          propertyId: rec.propertyId,
          permitNumber: rec.permitNumber,
          windowDays: matchedWindow,
          agentPhone: rec.agentPhone,
          message: `Trakheesi permit ${rec.permitNumber} expires in ${daysLeft} day(s) (${matchedWindow}d alert).`,
        });
      }
    }
    return alerts;
  }
}
