import fs from 'fs/promises';
import path from 'path';
import { logger } from '../../utils/logger.js';

interface PlanEntry {
  id: string;
  filename: string;
  filepath: string;
  preview: string;
  wordCount?: number;
  metadata: {
    title?: string;
    status?: string;
    tags?: string[];
  };
}

export async function listPlansHelper(svc: any, filter: Record<string, any> = {}) {
    try {
      const plans = Array.from(svc.plansIndex.values());

      let filtered = plans;

      // Filter by status
      if (filter.status) {
        filtered = filtered.filter((p: any) => p.metadata.status === filter.status);
      }

      // Filter by tags
      if (filter.tags && filter.tags.length > 0) {
        filtered = filtered.filter((p: any) => {
          const planTags = p.metadata.tags || [];
          return filter.tags.some((tag: any) => planTags.includes(tag));
        });
      }

      // Filter by search text
      if (filter.search) {
        const searchLower = filter.search.toLowerCase();
        const withSearchMatches = await Promise.all(
          filtered.map(async (p: any) => {
            let content = '';
            try {
              const parsed = await svc.getParsedPlanFile(p.filepath);
              content = parsed.content;
            } catch {
              // Best-effort only; keep empty content fallback
            }

            const searchable = [
              p.metadata.title || '',
              p.metadata.tags?.join(' ') || '',
              p.preview,
              content,
            ]
              .join(' ')
              .toLowerCase();
            return { plan: p, matches: searchable.includes(searchLower) };
          })
        );

        filtered = withSearchMatches.filter((entry: any) => entry.matches).map((entry: any) => entry.plan);
      }

      // Sort by updated date (newest first)
      filtered.sort((a: any, b: any) => new Date(b.metadata.updated).getTime() - new Date(a.metadata.updated).getTime());

      logger.info(`Listed ${filtered.length} plans`);

      return filtered.map((p: any) => ({
        id: p.id,
        filename: p.filename,
        title: p.metadata.title || p.filename,
        status: p.metadata.status || 'draft',
        tags: p.metadata.tags || [],
        created: p.metadata.created,
        updated: p.metadata.updated,
        aiImproved: p.metadata.aiImproved || false,
        preview: p.preview,
      }));
    } catch (error: any) {
      logger.error('Failed to list plans', { error: error.message });
      throw error;
    }
  }

  /**
   * SEARCH - Search within plans
   */
export async function searchPlansHelper(svc: any, query: any) {
    try {
      const plans = Array.from(svc.plansIndex.values());
      const results: any[] = [];

      const queryLower = query.toLowerCase();
      const queryTerms = queryLower.split(/\s+/).filter(Boolean);

      for (const plan of plans as unknown as PlanEntry[]) {
        let score = 0;
        let content = '';
        try {
          const parsed = await svc.getParsedPlanFile(plan.filepath);
          content = parsed.content.toLowerCase();
        } catch {
          content = '';
        }

        // Title match (highest weight)
        if (plan.metadata.title?.toLowerCase().includes(queryLower)) {
          score += 10;
        }

        // Tags match
        if (plan.metadata.tags?.some((tag: any) => tag.toLowerCase().includes(queryLower))) {
          score += 5;
        }

        // Content preview match
        if (plan.preview.toLowerCase().includes(queryLower)) {
          score += 2;
        }

        // Full content match
        if (content.includes(queryLower)) {
          score += 4;
        }

        // Partial term matches
        const termMatches = queryTerms.filter((term: any) => content.includes(term)).length;
        score += termMatches;

        if (score > 0) {
          results.push({
            id: plan.id,
            filename: plan.filename,
            title: plan.metadata.title,
            score,
            preview: plan.preview,
            status: plan.metadata.status,
          });
        }
      }

      // Sort by relevance score
      results.sort((a: any, b: any) => b.score - a.score);

      logger.info(`Search "${query}" returned ${results.length} results`);

      return results;
    } catch (error: any) {
      logger.error('Plan search failed', { error: error.message });
      throw error;
    }
  }

  /**
   * MERGE - Merge multiple plans into one
   */
export async function mergePlansHelper(svc: any, planIds: any, outputFilename: any, metadata: Record<string, any> = {}) {
    try {
      let mergedContent = `# Merged Plans\n\nGenerated: ${new Date().toLocaleString()}\n\n`;
      const sourceMetadata: { merged_from: any[]; merged_date: string } = {
        merged_from: [],
        merged_date: new Date().toISOString(),
      };

      // Collect content from each plan
      for (const planId of planIds) {
        try {
          const plan: any = await svc.readPlan(planId);
          mergedContent += `## ${plan.metadata.title || planId}\n\n`;
          mergedContent += plan.content + '\n\n---\n\n';

          sourceMetadata.merged_from.push({
            id: planId,
            title: plan.metadata.title,
          });
        } catch (error: any) {
          logger.warn(`Failed to merge plan ${planId}`, { error: error.message });
        }
      }

      // Create merged plan
      return await svc.createPlan(outputFilename, mergedContent, {
        ...metadata,
        ...sourceMetadata,
        tags: ['merged', ...(metadata.tags || [])],
      });
    } catch (error: any) {
      logger.error('Plan merge failed', { error: error.message });
      throw error;
    }
  }

  /**
   * Get plan statistics
   */
export async function getPlanStatsHelper(svc: any, ) {
    try {
      const plans = Array.from(svc.plansIndex.values());

      const stats: Record<string, any> = {
        totalPlans: plans.length,
        byStatus: {},
        byTag: {},
        totalWords: 0,
        averageWords: 0,
      };

      for (const plan of plans as unknown as PlanEntry[]) {
        // Count by status
        const status = plan.metadata.status || 'draft';
        stats.byStatus[status] = (stats.byStatus[status] || 0) + 1;

        // Count by tags
        if (plan.metadata.tags) {
          plan.metadata.tags.forEach((tag: any) => {
            stats.byTag[tag] = (stats.byTag[tag] || 0) + 1;
          });
        }

        // Count words from full content
        let wordCount = plan.wordCount || 0;
        if (!wordCount) {
          try {
            const parsed = await svc.getParsedPlanFile(plan.filepath);
            wordCount = parsed.content.split(/\s+/).filter(Boolean).length;
          } catch {
            wordCount = plan.preview.split(/\s+/).filter(Boolean).length;
          }
        }
        stats.totalWords += wordCount;
      }

      stats.averageWords = plans.length > 0 ? Math.round(stats.totalWords / plans.length) : 0;

      logger.info('Plan statistics calculated');

      return stats;
    } catch (error: any) {
      logger.error('Failed to calculate plan stats', { error: error.message });
      throw error;
    }
  }
