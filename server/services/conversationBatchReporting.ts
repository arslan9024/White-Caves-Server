  /**
   * Run batch analysis with retry logic
   * @param {String} jobId
   * @param {Array} candidates
   * @param {Object} repository
   * @param {Number} attemptNumber
   * @returns {Object} Results
   */
export async function runWithRetryHelper(cls: any, jobId: any, candidates: any, repository: any, attemptNumber = 1) {
    try {
      return await cls.processBatch(jobId, candidates, repository);
    } catch (error: any) {
      if (attemptNumber < cls.CONFIG.retryAttempts) {
        console.warn(`⚠️ Batch process failed, retrying (${attemptNumber}/${cls.CONFIG.retryAttempts})...`);
        await new Promise((resolve: any) => 
          setTimeout(resolve, cls.CONFIG.retryDelayMs * attemptNumber)
        );
        return runWithRetryHelper(cls, jobId, candidates, repository, attemptNumber + 1);
      }
      throw error;
    }
  }

  /**
   * Generate batch processing report
   * @param {Object} results - Results from processBatch
   * @returns {String} Formatted report
   */
export function generateReportHelper(cls: any, results: any) {
    const report = `
╔════════════════════════════════════════════════════════════╗
║         CONVERSATION BATCH PROCESSING REPORT               ║
╚════════════════════════════════════════════════════════════╝

Job ID: ${results.jobId}
Started: ${results.startedAt.toISOString()}
Completed: ${results.completedAt?.toISOString() || 'In Progress'}
Duration: ${results.processingTimeMs}ms

📊 STATISTICS
─────────────────────────────────────────────────────────────
Total Processed: ${results.processed}
Successfully Updated: ${results.updated}
Skipped: ${results.skipped}
Failed: ${results.failed}

Success Rate: ${((results.updated / results.processed) * 100).toFixed(1)}%

${results.errors.length > 0 ? `
⚠️ ERRORS (${results.errors.length})
─────────────────────────────────────────────────────────────
${results.errors.map((e: any) => `• ${e.candidateId}: ${e.error}`).join('\n')}
` : ''}

📈 TEMPERATURE BREAKDOWN
─────────────────────────────────────────────────────────────
${getTemperatureBreakdownHelper(cls, results.processedCandidates)}

═════════════════════════════════════════════════════════════
    `;

    return report;
  }

  /**
   * Get breakdown of candidates by temperature
   * @param {Array} candidates
   * @returns {String}
   */
export function getTemperatureBreakdownHelper(cls: any, candidates: any) {
    const breakdown = {
      HOT: 0,
      WARM: 0,
      COLD: 0
    };

    candidates.forEach((c: any) => {
      if (c.temperature) {
        (breakdown as Record<string, any>)[c.temperature]++;
      }
    });

    return `🔴 Hot:  ${breakdown.HOT}  |  🟡 Warm: ${breakdown.WARM}  |  🔵 Cold: ${breakdown.COLD}`;
  }
