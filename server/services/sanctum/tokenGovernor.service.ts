/**
 * Token Governor Service — Cost circuit breaker for JIT Sanctum agent execution.
 */
export class TokenGovernorService {
  private readonly maxTokensPerTask: number;
  private readonly maxDailyTokens: number;
  private dailyTokensUsed = 0;

  constructor(maxTokensPerTask = 4096, maxDailyTokens = 500_000) {
    this.maxTokensPerTask = maxTokensPerTask;
    this.maxDailyTokens = maxDailyTokens;
  }

  public canSpend(estimatedTokens: number): { allowed: boolean; reason?: string } {
    if (estimatedTokens > this.maxTokensPerTask) {
      return {
        allowed: false,
        reason: `Estimated ${estimatedTokens} tokens exceeds per-task cap (${this.maxTokensPerTask})`,
      };
    }
    if (this.dailyTokensUsed + estimatedTokens > this.maxDailyTokens) {
      return {
        allowed: false,
        reason: `Daily token budget exhausted (${this.dailyTokensUsed}/${this.maxDailyTokens})`,
      };
    }
    return { allowed: true };
  }

  public recordSpend(tokens: number): void {
    this.dailyTokensUsed += Math.max(0, tokens);
  }

  public getDailyUsage(): { used: number; limit: number } {
    return { used: this.dailyTokensUsed, limit: this.maxDailyTokens };
  }
}

export const tokenGovernor = new TokenGovernorService();
