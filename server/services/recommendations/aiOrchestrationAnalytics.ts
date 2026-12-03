export function getMostUsedAssistantsHelper(history: any) {
    const assistantCounts: Record<string, any> = {};

    history.forEach((record: any) => {
      record.assistantsUsed?.forEach((assistant: any) => {
        assistantCounts[assistant] = (assistantCounts[assistant] || 0) + 1;
      });
    });

    return Object.entries(assistantCounts)
      .sort((a: any, b: any) => b[1] - a[1])
      .slice(0, 5)
      .map(([assistant, count]: any) => ({ assistant, usageCount: count }));
}

export function getOrchestrationAnalyticsHelper(orchestrationHistory: any, taskCategory = null) {
  let relevantHistory = orchestrationHistory;
    if (taskCategory) {
      relevantHistory = relevantHistory.filter((h: any) => h.taskCategory === taskCategory);
    }

    const totalOrchestrations = relevantHistory.length;
    const successCount = relevantHistory.filter((h: any) => h.success).length;
    const avgTime = relevantHistory.reduce((sum: any, h: any) => sum + h.elapsedTime, 0) / totalOrchestrations || 0;

    return {
      totalOrchestrations,
      successCount,
      successRate: (successCount / totalOrchestrations * 100).toFixed(1) + '%',
      averageTime: Math.round(avgTime) + 'ms',
      taskCategories: [...new Set(relevantHistory.map((h: any) => h.taskCategory))],
      mostUsedAssistants: getMostUsedAssistantsHelper(relevantHistory)
  };
}
