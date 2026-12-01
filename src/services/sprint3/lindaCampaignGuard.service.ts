export function canLindaAutoReply(campaignTag?: string, dubaiHour?: number): boolean {
  if (campaignTag === 'imran-campaign') return false;
  if (typeof dubaiHour === 'number' && (dubaiHour < 9 || dubaiHour >= 20.5)) return false;
  return true;
}
