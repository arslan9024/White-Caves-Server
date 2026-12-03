import { getOrchestrationAnalyticsHelper, getMostUsedAssistantsHelper } from './aiOrchestrationAnalytics.js';
import { createOrchestrationConfig, simulateAssistantOutput } from './orchestrationConfig.js';

export class AIOrchestrationEngine {
  [key: string]: any;
  constructor() {
    Object.assign(this, createOrchestrationConfig());
  }

  async orchestrateTask(taskDescription: any, context: Record<string, any> = {}) {
    const orchestrationId = `ORCH-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();

    try {
      // Step 1: Parse and categorize task
      const taskCategory = this._categorizeTask(taskDescription);
      const route = this.taskRouterMatrix[taskCategory];

      if (!route) {
        return { success: false, error: `Unknown task type: ${taskCategory}` };
      }

      // Step 2: Prepare assistant execution plan
      const executionPlan = this._createExecutionPlan(taskCategory, route, context);

      // Step 3: Execute assistants (sequentially or parallel)
      let results: Record<string, any> = {};
      
      if (route.parallel) {
        results = await this._executeParallel(executionPlan, orchestrationId);
      } else {
        results = await this._executeSequential(executionPlan, orchestrationId);
      }

      // Step 4: Aggregate results
      const aggregatedResult = this._aggregateResults(results, taskCategory);

      // Step 5: Record for learning
      const elapsedTime = Date.now() - startTime;
      this._recordOrchestration(orchestrationId, taskCategory, route, aggregatedResult, elapsedTime);

      return {
        success: true,
        orchestrationId,
        taskCategory,
        results: aggregatedResult,
        elapsedTime,
        assistantsUsed: Object.keys(results),
        recommendedNextStep: this._getNextStep(taskCategory, aggregatedResult)
      };

    } catch (error: any) {
      
      return {
        success: false,
        orchestrationId,
        error: error.message,
        elapsedTime: Date.now() - startTime
      };
    }
  }

  /**
   * Execute assistants in parallel with per-assistant timeout
   */
  async _executeParallel(executionPlan: any, orchestrationId: any) {
    const ASSISTANT_TIMEOUT_MS = 15_000;
    const promises = executionPlan.map((step: any) => {
      const work = this._executeAssistant(step.assistant, step.task, step.input, orchestrationId);
      const timeout = new Promise((_: any, reject: any) =>
        setTimeout(() => reject(new Error(`Assistant ${step.assistant} timed out after ${ASSISTANT_TIMEOUT_MS}ms`)), ASSISTANT_TIMEOUT_MS)
      );
      return Promise.race([work, timeout]);
    });

    const results = await Promise.allSettled(promises);
    const successResults: Record<string, any> = {};

    results.forEach((result: any, index: any) => {
      const assistant = executionPlan[index].assistant;
      if (result.status === 'fulfilled') {
        successResults[assistant] = result.value;
      } else {
        
        successResults[assistant] = { error: result.reason };
      }
    });

    return successResults;
  }

  /**
   * Execute assistants sequentially with passOutputAs dependency guard
   */
  async _executeSequential(executionPlan: any, orchestrationId: any) {
    const successResults: Record<string, any> = {};

    for (const step of executionPlan) {
      try {
        const ASSISTANT_TIMEOUT_MS = 15_000;
        const work = this._executeAssistant(step.assistant, step.task, step.input, orchestrationId);
        const timeout = new Promise((_: any, reject: any) =>
          setTimeout(() => reject(new Error(`Assistant ${step.assistant} timed out after ${ASSISTANT_TIMEOUT_MS}ms`)), ASSISTANT_TIMEOUT_MS)
        );
        const result = await Promise.race([work, timeout]);
        successResults[step.assistant] = result;

        // Use output as input for next step if available
        if (step.passOutputAs && successResults[step.assistant]?.output) {
          const nextStep = executionPlan.find((s: any) => s.inputKey === step.passOutputAs);
          if (nextStep) {
            nextStep.input[step.passOutputAs] = successResults[step.assistant].output;
          }
        }
      } catch (error: any) {
        successResults[step.assistant] = { error: error.message };
        // If this step has passOutputAs, downstream depends on it — halt the chain
        if (step.passOutputAs) {
          successResults[step.assistant].halted = true;
          break;
        }
      }
    }

    return successResults;
  }

  /**
   * Execute a single assistant (simulated)
   */
  async _executeAssistant(assistantId: any, taskType: any, input: any, orchestrationId: any) {
    return new Promise((resolve: any) => {
      // Simulate assistant work (in real implementation, call actual APIs)
      const processingTime = Math.random() * 2000 + 500; // 500-2500ms

      setTimeout(() => {
        const output = this._simulateAssistantOutput(assistantId, taskType, input);
        
        resolve({
          assistantId,
          taskType,
          processingTime,
          output,
          success: true,
          timestamp: new Date()
        });
      }, processingTime);
    });
  }

  /**
   * Simulate assistant output (placeholder for real implementation)
   */
  _simulateAssistantOutput(assistantId: any, taskType: any, input: any) {
    return simulateAssistantOutput(assistantId, taskType, input);
  }

  _categorizeTask(description: any) {
    const lowerDesc = description.toLowerCase();

    if (lowerDesc.includes('find') && (lowerDesc.includes('property') || lowerDesc.includes('villa'))) {
      return 'FIND_PROPERTY';
    } else if (lowerDesc.includes('schedule') || lowerDesc.includes('viewing')) {
      return 'SCHEDULE_VIEWING';
    } else if (lowerDesc.includes('finance') || lowerDesc.includes('payment') || lowerDesc.includes('calculate')) {
      return 'CALCULATE_FINANCE';
    } else if (lowerDesc.includes('search') && lowerDesc.includes('property')) {
      return 'PROPERTY_SEARCH';
    } else if (lowerDesc.includes('qualify') || lowerDesc.includes('lead')) {
      return 'LEAD_QUALIFICATION';
    } else if (lowerDesc.includes('document') || lowerDesc.includes('process')) {
      return 'PROCESS_DOCUMENTS';
    } else if (lowerDesc.includes('market') || lowerDesc.includes('analyze')) {
      return 'MARKET_ANALYSIS';
    } else if (lowerDesc.includes('proposal') || lowerDesc.includes('send')) {
      return 'SEND_PROPOSAL';
    }

    return 'FIND_PROPERTY'; // Default
  }

  /**
   * Create execution plan for orchestration
   */
  _createExecutionPlan(taskCategory: any, route: any, context: any) {
    const plan: any[] = [];

    // Add primary assistants
    route.primary.forEach((assistant: any, index: any) => {
      plan.push({
        stepNumber: index + 1,
        assistant,
        task: taskCategory,
        input: context,
        critical: true,
        passOutputAs: index < route.primary.length - 1 ? `result_${assistant}` : null
      });
    });

    // Could add secondary assistants if needed
    return plan;
  }

  /**
   * Aggregate results from multiple assistants
   */
  _aggregateResults(results: any, taskCategory: any) {
    const aggregated = {
      taskCategory,
      timestamp: new Date(),
      results: results,
      summary: this._createSummary(results, taskCategory)
    };

    return aggregated;
  }

  /**
   * Create human-readable summary of orchestration
   */
  _createSummary(results: any, taskCategory: any) {
    if (taskCategory === 'FIND_PROPERTY' && results.MARY?.output?.properties) {
      return `Found ${results.MARY.output.properties.length} matching properties. Top match: ${results.MARY.output.properties[0]?.name}`;
    } else if (taskCategory === 'SCHEDULE_VIEWING' && results.LINDA?.output?.scheduled) {
      return `Viewing scheduled for ${results.LINDA.output.viewingTime} with ${results.LINDA.output.agent}`;
    }

    return 'Task completed successfully';
  }

  /**
   * Get recommended next step
   */
  _getNextStep(taskCategory: any, result: any) {
    const nextSteps = {
      'FIND_PROPERTY': 'SCHEDULE_VIEWING',
      'SCHEDULE_VIEWING': 'CALCULATE_FINANCE',
      'CALCULATE_FINANCE': 'SEND_PROPOSAL',
      'LEAD_QUALIFICATION': 'SCHEDULE_VIEWING',
      'MARKET_ANALYSIS': 'SEND_PROPOSAL',
      'PROCESS_DOCUMENTS': 'SEND_PROPOSAL'
    };

    return (nextSteps as Record<string, any>)[taskCategory] || 'Complete';
  }

  /**
   * Record orchestration for learning and optimization
   */
  _recordOrchestration(orchestrationId: any, taskCategory: any, route: any, result: any, elapsedTime: any) {
    this.orchestrationHistory.push({
      orchestrationId,
      taskCategory,
      route: route.primary,
      success: result.success !== false,
      elapsedTime,
      timestamp: new Date(),
      assistantsUsed: Object.keys(result.results || {})
    });

    // Update learning metrics
    if (!this.routingLearning[taskCategory]) {
      this.routingLearning[taskCategory] = [];
    }

    this.routingLearning[taskCategory].push({
      route: route.primary.join('+'),
      success: result.success !== false,
      time: elapsedTime
    });
  }

  /**
   * Get optimal route based on learning
   */
  getOptimalRoute(taskCategory: any) {
    if (!this.routingLearning[taskCategory] || this.routingLearning[taskCategory].length === 0) {
      return this.taskRouterMatrix[taskCategory]?.primary || ['ZOE'];
    }

    // Calculate success rate for each route
    const routes: Record<string, any> = {};
    this.routingLearning[taskCategory].forEach((attempt: any) => {
      if (!routes[attempt.route]) {
        routes[attempt.route] = { successes: 0, total: 0, avgTime: 0, times: [] };
      }
      routes[attempt.route].total++;
      routes[attempt.route].times.push(attempt.time);
      if (attempt.success) routes[attempt.route].successes++;
      routes[attempt.route].avgTime = routes[attempt.route].times.reduce((a: any, b: any) => a + b) / routes[attempt.route].times.length;
    });

    // Find best route
    let bestRoute = Object.keys(routes)[0];
    let bestScore = 0;

    Object.entries(routes).forEach(([route, stats]: any) => {
      const successRate = stats.successes / stats.total;
      const speedScore = 1 / (stats.avgTime / 1000); // Higher speed = higher score
      const score = successRate * 0.7 + speedScore * 0.3; // Weight success more

      if (score > bestScore) {
        bestScore = score;
        bestRoute = route;
      }
    });

    return bestRoute.split('+');
  }

  getAnalytics(taskCategory = null) { return getOrchestrationAnalyticsHelper(this.orchestrationHistory, taskCategory); }
  _getMostUsedAssistants(history: any) { return getMostUsedAssistantsHelper(history); }
}
// Export both engine classes
