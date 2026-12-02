export function formatEodCampaignSummary(stats: {
  dateGst: string;
  sent: number;
  delivered: number;
  replied: number;
  failed: number;
  connectedSims: number;
  totalSims: number;
}): string {
  return [
    `📊 *DH2 EOD Campaign Summary (${stats.dateGst} GST)*`,
    `• Sent: ${stats.sent} | Delivered: ${stats.delivered} | Replied: ${stats.replied} | Failed: ${stats.failed}`,
    `• Fleet: ${stats.connectedSims}/${stats.totalSims} SIMs connected`,
  ].join('\n');
}
