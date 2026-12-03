export function getPresenceAnalyticsHelper(
  presenceHistory: Array<{ userId: string; status: string; timestamp: Date }>,
  onlineUsersCount: number,
  hoursBack: number = 24
): {
  totalUsers: number;
  onlineUsers: number;
  avgSessionDuration: number;
  peakOnlineTime: number;
} {
    const cutoff = new Date(Date.now() - hoursBack * 60 * 60 * 1000);
    const recentHistory = presenceHistory.filter((p: any) => p.timestamp >= cutoff);

    // Unique users
    const uniqueUsers = new Set(recentHistory.map((p: any) => p.userId)).size;

    // Currently online
    const onlineUsers = onlineUsersCount;

    // Calculate average session duration
    const userSessions = new Map<string, { start: Date; end?: Date }>();

    for (const update of recentHistory) {
      if (!userSessions.has(update.userId)) {
        userSessions.set(update.userId, { start: update.timestamp });
      }

      if (update.status === 'offline') {
        const session = userSessions.get(update.userId)!;
        session.end = update.timestamp;
      }
    }

    let totalDuration = 0;
    let sessionCount = 0;

    for (const session of userSessions.values()) {
      const endTime = session.end || new Date();
      totalDuration += endTime.getTime() - session.start.getTime();
      sessionCount++;
    }

    const avgSessionDuration = sessionCount > 0 ? totalDuration / sessionCount / 1000 / 60 : 0; // minutes

    // Peak online time
    const hourCounts = new Map<number, number>();
    for (const update of recentHistory) {
      if (update.status === 'online') {
        const hour = update.timestamp.getHours();
        const count = hourCounts.get(hour) || 0;
        hourCounts.set(hour, count + 1);
      }
    }

    let peakOnlineTime = 0;
    let maxCount = 0;

    for (const [hour, count] of hourCounts.entries()) {
      if (count > maxCount) {
        maxCount = count;
        peakOnlineTime = hour;
      }
    }

    return {
      totalUsers: uniqueUsers,
      onlineUsers,
      avgSessionDuration,
      peakOnlineTime,
    };
  }
