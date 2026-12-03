import { logger } from '../utils/logger.js';
import type { PushNotificationPayload, NotificationPreferences, NotificationLog } from './notificationTypes.js';

export async function sendToDeviceHelper(svc: any, 
    userId: string,
    subscription: PushSubscription,
    payload: PushNotificationPayload,
    type: string
  ): Promise<void> {
    const notificationId = `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const log: NotificationLog = {
      id: notificationId,
      userId,
      type,
      payload,
      sentAt: new Date(),
      status: 'pending',
    };

    svc.notificationLogs.set(notificationId, log);

    try {
      const transportEndpoint =
        process.env.PUSH_NOTIFICATION_WEBHOOK_URL || process.env.PUSH_NOTIFICATION_ENDPOINT;

      if (transportEndpoint) {
        const abortController = new AbortController();
        const timeoutId = setTimeout(() => abortController.abort(), 5000);

        try {
          const response = await fetch(transportEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              notificationId,
              userId,
              type,
              subscription,
              payload,
              sentAt: log.sentAt.toISOString(),
            }),
            signal: abortController.signal,
          });

          if (!response.ok) {
            throw new Error(
              `Push webhook responded with ${response.status} ${response.statusText}`
            );
          }
        } finally {
          clearTimeout(timeoutId);
        }
      } else {
        logger.debug(
          `No push transport configured for user ${userId}; using local delivery log only`
        );
      }

      log.status = 'sent';
      logger.info(`Notification sent to user ${userId}`);
    } catch (error: any) {
      log.status = 'failed';
      log.error = (error as Error).message;
      logger.error(`Failed to send notification to user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * Check if user is in do not disturb window
   */
export function isInDoNotDisturbWindowHelper(svc: any, preferences: NotificationPreferences): boolean {
    if (!preferences.doNotDisturb.enabled) {
      return false;
    }

    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const { startTime, endTime } = preferences.doNotDisturb;

    if (startTime < endTime) {
      // Normal range (e.g., 22:00 to 08:00 next day)
      return currentTime >= startTime && currentTime < endTime;
    } else {
      // Range crosses midnight
      return currentTime >= startTime || currentTime < endTime;
    }
  }

  /**
   * Get default preferences
   */
export function getDefaultPreferencesHelper(svc: any, userId: string): NotificationPreferences {
    return {
      userId,
      pushEnabled: true,
      emailEnabled: false,
      smsEnabled: false,
      doNotDisturb: {
        enabled: false,
        startTime: '22:00',
        endTime: '08:00',
      },
      notificationTypes: {
        messageReceived: true,
        conversationInvite: true,
        systemAlert: true,
        analytics: false,
      },
    };
  }

  /**
   * Setup cleanup for old logs
   */
export function setupCleanupHelper(svc: any, ): void {
    setInterval(
      () => {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        let deleted = 0;

        for (const [id, log] of svc.notificationLogs.entries()) {
          if (log.sentAt < thirtyDaysAgo) {
            svc.notificationLogs.delete(id);
            deleted++;
          }
        }

        if (deleted > 0) {
          logger.info(`Notification cleanup: Removed ${deleted} old logs`);
        }
      },
      24 * 60 * 60 * 1000
    ); // Every 24 hours
  }
