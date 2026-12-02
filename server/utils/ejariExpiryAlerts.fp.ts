export type EjariAlertWindow = '90D' | '60D' | '30D' | '7D' | 'EXPIRED' | 'OK';

export function getEjariExpiryAlert(expiryDate: Date | string, now: Date = new Date()): {
  daysRemaining: number;
  window: EjariAlertWindow;
  shouldAlert: boolean;
} {
  const expMs = new Date(expiryDate).getTime();
  const daysRemaining = Math.ceil((expMs - now.getTime()) / 86_400_000);
  if (daysRemaining <= 0) return { daysRemaining, window: 'EXPIRED', shouldAlert: true };
  if (daysRemaining <= 7) return { daysRemaining, window: '7D', shouldAlert: true };
  if (daysRemaining <= 30) return { daysRemaining, window: '30D', shouldAlert: true };
  if (daysRemaining <= 60) return { daysRemaining, window: '60D', shouldAlert: true };
  if (daysRemaining <= 90) return { daysRemaining, window: '90D', shouldAlert: true };
  return { daysRemaining, window: 'OK', shouldAlert: false };
}
