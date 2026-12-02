export type PdcStatus = 'PENDING' | 'CLEARED' | 'BOUNCED';

export function evaluatePdcReminder(
  chequeNumber: string,
  status: PdcStatus,
  dueDate: Date | string,
  now: Date = new Date(),
): { action: 'NONE' | 'UPCOMING_REMINDER' | 'BOUNCE_ALERT'; message?: string } {
  if (status === 'CLEARED') return { action: 'NONE' };
  if (status === 'BOUNCED') {
    return {
      action: 'BOUNCE_ALERT',
      message: `URGENT: Cheque #${chequeNumber} bounced. Please arrange immediate replacement.`,
    };
  }
  const daysUntilDue = Math.ceil((new Date(dueDate).getTime() - now.getTime()) / 86_400_000);
  if (daysUntilDue <= 7) {
    return {
      action: 'UPCOMING_REMINDER',
      message: `Reminder: Cheque #${chequeNumber} is due in ${Math.max(0, daysUntilDue)} day(s).`,
    };
  }
  return { action: 'NONE' };
}
