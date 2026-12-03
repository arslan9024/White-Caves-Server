import type { EventData } from './analyticsTypes.js';

  /**
   * Get analytics by time range
   */
export function getAnalyticsByTimeRangeHelper(events: EventData[], 
    startDate: Date,
    endDate: Date
  ): {
    messageCount: number;
    userCount: number;
    conversationCount: number;
    events: EventData[];
  } {
    const rangeEvents = events.filter(
      (e: any) => e.timestamp >= startDate && e.timestamp <= endDate
    );

    const userSet = new Set<string>();
    const conversationSet = new Set<string>();
    let messageCount = 0;

    for (const event of rangeEvents) {
      userSet.add(event.userId);

      if (event.eventType === 'message_sent') {
        messageCount++;
        if (event.metadata?.conversationId) {
          conversationSet.add(event.metadata.conversationId);
        }
      }
    }

    return {
      messageCount,
      userCount: userSet.size,
      conversationCount: conversationSet.size,
      events: rangeEvents,
    };
  }

  /**
   * Get user behavior patterns
   */
export function getUserBehaviorPatternsHelper(events: EventData[], userId: string): {
    peakHours: number[];
    averageMessagesPerHour: number;
    preferredDevices: string[];
    averageResponseTime: number;
  } {
    const userEvents = events.filter((e: any) => e.userId === userId);

    // Peak hours
    const hourCounts = new Map<number, number>();
    for (const event of userEvents) {
      const hour = event.timestamp.getHours();
      const count = hourCounts.get(hour) || 0;
      hourCounts.set(hour, count + 1);
    }

    const peakHours = Array.from(hourCounts.entries())
      .sort((a: any, b: any) => b[1] - a[1])
      .slice(0, 5)
      .map(([hour]: any) => hour);

    // Average messages per hour
    const messageEvents = userEvents.filter((e: any) => e.eventType === 'message_sent');
    const uniqueHours = new Set(userEvents.map((e: any) => {
      const date = new Date(e.timestamp);
      return `${date.getDate()}-${date.getHours()}`;
    })).size;
    const averageMessagesPerHour = uniqueHours > 0 ? messageEvents.length / uniqueHours : 0;

    // Preferred devices
    const deviceCounts = new Map<string, number>();
    for (const event of userEvents) {
      if (event.metadata?.deviceType) {
        const count = deviceCounts.get(event.metadata.deviceType) || 0;
        deviceCounts.set(event.metadata.deviceType, count + 1);
      }
    }

    const preferredDevices = Array.from(deviceCounts.entries())
      .sort((a: any, b: any) => b[1] - a[1])
      .map(([device]: any) => device);

    // Average response time
    const responseTimes = userEvents
      .filter((e: any) => e.metadata?.duration)
      .map((e: any) => e.metadata!.duration as number);

    const averageResponseTime =
      responseTimes.length > 0
        ? responseTimes.reduce((a: any, b: any) => a + b, 0) / responseTimes.length
        : 0;

    return {
      peakHours,
      averageMessagesPerHour,
      preferredDevices,
      averageResponseTime,
    };
  }

  /**
   * Export analytics to CSV
   */
export function exportAnalyticsToCSVHelper(events: EventData[]): string {
    let csv = 'timestamp,userId,eventType,metadata\n';

    for (const event of events) {
      const metadataStr = event.metadata ? JSON.stringify(event.metadata) : '';
      csv += `${event.timestamp.toISOString()},${event.userId},${event.eventType},"${metadataStr}"\n`;
    }

    return csv;
  }
