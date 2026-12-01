// @ts-nocheck
export function getMostUsedAssistantsHelper(history) {
    const assistantCounts = {};

    history.forEach(record => {
      record.assistantsUsed?.forEach(assistant => {
        assistantCounts[assistant] = (assistantCounts[assistant] || 0) + 1;
      });
    });

    return Object.entries(assistantCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([assistant, count]) => ({ assistant, usageCount: count }));
}

export function getOrchestrationAnalyticsHelper(orchestrationHistory, taskCategory = null) {
  let relevantHistory = orchestrationHistory;
    if (taskCategory) {
      relevantHistory = relevantHistory.filter(h => h.taskCategory === taskCategory);
    }

    const totalOrchestrations = relevantHistory.length;
    const successCount = relevantHistory.filter(h => h.success).length;
    const avgTime = relevantHistory.reduce((sum, h) => sum + h.elapsedTime, 0) / totalOrchestrations || 0;

    return {
      totalOrchestrations,
      successCount,
      successRate: (successCount / totalOrchestrations * 100).toFixed(1) + '%',
      averageTime: Math.round(avgTime) + 'ms',
      taskCategories: [...new Set(relevantHistory.map(h => h.taskCategory))],
      mostUsedAssistants: getMostUsedAssistantsHelper(relevantHistory)
  };
}
