/**
 * Fallback stub for AdminNotificationBridge.
 */
const adminNotifier: Record<string, any> = {
  async notify(..._args: any[]): Promise<any> {
    return { success: false, skipped: true };
  },
  async sendAlert(..._args: any[]): Promise<any> {
    return { success: false, skipped: true };
  },
};

export default adminNotifier;
