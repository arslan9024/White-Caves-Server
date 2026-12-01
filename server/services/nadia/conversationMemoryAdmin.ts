export function clearOldConversationsHelper(cache: Map<string, any>, memoryTtl: number): void {
  const now = Date.now();
  const keysToDelete: string[] = [];
  for (const [key, state] of cache.entries()) {
    if (now - state.lastUpdateTime.getTime() > memoryTtl) keysToDelete.push(key);
  }
  for (const key of keysToDelete) cache.delete(key);
}

export function getMemoryStatsHelper(cache: Map<string, any>): { totalConversations: number; totalMessages: number; averageThemes: number } {
  let totalMessages = 0;
  let totalThemes = 0;
  for (const state of cache.values()) {
    totalMessages += state.messageHistory.length;
    totalThemes += state.themes.length;
  }
  return { totalConversations: cache.size, totalMessages, averageThemes: cache.size > 0 ? totalThemes / cache.size : 0 };
}
