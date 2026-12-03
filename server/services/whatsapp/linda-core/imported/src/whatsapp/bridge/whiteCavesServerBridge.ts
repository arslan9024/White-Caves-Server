/**
 * Fallback bridge stub for White-Caves-Server CRM lead sync and campaign telemetry.
 */
export async function syncLeadToCrm(..._args: any[]): Promise<any> {
  return { success: false, skipped: true };
}

export async function emitCampaignTelemetryToServer(..._args: any[]): Promise<any> {
  return { success: false, skipped: true };
}

export default { syncLeadToCrm, emitCampaignTelemetryToServer };
