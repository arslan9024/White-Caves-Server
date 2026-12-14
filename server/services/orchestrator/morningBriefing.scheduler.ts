// server/services/orchestrator/morningBriefing.scheduler.ts (< 350 lines)
export function isWithinDubaiQuietHours(utcDate: Date = new Date()): boolean {
  const dubaiHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      hour12: false,
    }).format(utcDate)
  );
  return dubaiHour >= 8 && dubaiHour < 21;
}
