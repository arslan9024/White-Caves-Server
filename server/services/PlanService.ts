import { listPlansHelper, searchPlansHelper, mergePlansHelper, getPlanStatsHelper } from './plans/planQueryHelpers.js';
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection */
import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger.js';

const SAFE_PLAN_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.md$/;
const SAFE_PLAN_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const IMPLEMENTED_STATUSES = new Set(['complete', 'completed', 'done', 'implemented', 'green']);

function normalizeStatus(value: any) {
  return String(value || '').trim().toLowerCase();
}

function hasImplementedMarker(metadata: any, content: any) {
  const status = normalizeStatus(metadata?.status);
  if (IMPLEMENTED_STATUSES.has(status)) {
    return true;
  }

  if (typeof content === 'string' && content.length > 0) {
    if (/\b(✅\s*complete|fully implemented|implementation complete)\b/i.test(content)) {
      return true;
    }
    if (/^\s*status\s*:\s*(✅\s*)?(complete|completed|done|implemented|green)\b/im.test(content)) {
      return true;
    }
  }

  return false;
}

function hasArchivedMarker(metadata: any) {
  if (metadata?.archived === true) {
    return true;
  }

  const status = normalizeStatus(metadata?.status);
  if (status.includes('archived')) {
    return true;
  }

  const tags = Array.isArray(metadata?.tags) ? metadata.tags : [];
  return tags.some((tag: any) => String(tag || '').trim().toLowerCase() === 'archived');
}

/**
 * PlanService - Handles CRUD operations for markdown plan files
 * Plans are stored in the /plans directory with YAML frontmatter metadata
 */
class PlanService {
  plansFolder: any;
  plansIndex: any;

  constructor(plansFolder = './plans') {
    this.plansFolder = path.resolve(plansFolder);
    this.plansIndex = new Map();
  }

  validateFilename(filename: any) {
    if (!SAFE_PLAN_FILENAME_REGEX.test(filename)) {
      throw new Error(`Invalid plan filename: ${filename}`);
    }
    return filename;
  }

  validateIdentifier(identifier: any) {
    if (identifier.includes('.md')) {
      this.validateFilename(identifier);
      return identifier;
    }

    if (!SAFE_PLAN_ID_REGEX.test(identifier)) {
      throw new Error(`Invalid plan identifier: ${identifier}`);
    }

    return identifier;
  }

  resolvePlanPath(filename: any) {
    const safeFilename = this.validateFilename(filename);
    const resolvedPath = path.resolve(this.plansFolder, safeFilename);

    const plansRootWithSep = `${this.plansFolder}${path.sep}`;
    if (!(resolvedPath === this.plansFolder || resolvedPath.startsWith(plansRootWithSep))) {
      throw new Error('Invalid plan path: outside plans directory');
    }

    return resolvedPath;
  }

  async getParsedPlanFile(filepath: any) {
    const fileContent = await fs.readFile(filepath, 'utf8');
    const { data: metadata, content } = matter(fileContent);
    return { metadata, content, fileContent };
  }

  /**
   * Initialize plans folder and index existing plans
   */
  async initializePlansFolder() {
    try {
      // Ensure plans folder exists
      await fs.ensureDir(this.plansFolder);

      // Index existing plans
      this.plansIndex.clear();
      await this.indexPlans();

      logger.info(`PlanService initialized with ${this.plansIndex.size} plans`);
    } catch (error: any) {
      logger.error('PlanService initialization failed', { error: error.message });
      throw error;
    }
  }

  /**
   * Index all existing plans
   */
  async indexPlans() {
    try {
      const files = await fs.readdir(this.plansFolder);
      const mdFiles = files.filter((f: any) => f.endsWith('.md'));

      for (const file of mdFiles) {
        try {
          const filepath = this.resolvePlanPath(file);
          const { metadata, content } = await this.getParsedPlanFile(filepath);

          const planId = metadata.id || uuidv4();

          this.plansIndex.set(planId, {
            id: planId,
            filename: file,
            filepath,
            metadata: {
              ...metadata,
              id: planId,
              created: metadata.created || new Date().toISOString(),
              updated: metadata.updated || new Date().toISOString(),
            },
            preview: content.substring(0, 200),
            wordCount: content.split(/\s+/).filter(Boolean).length,
          });
        } catch (error: any) {
          logger.warn(`Failed to index plan: ${file}`, { error: error.message });
        }
      }
    } catch (error: any) {
      logger.error('Plan indexing failed', { error: error.message });
      throw error;
    }
  }

  /**
   * CREATE - Create a new plan
   */
  async createPlan(filename: any, content: any, metadata: Record<string, any> = {}) {
    try {
      const planId = metadata.id || uuidv4();
      const filepath = this.resolvePlanPath(filename);
      const safeFilename = path.basename(filepath);

      // Prepare frontmatter
      const frontmatter = {
        id: planId,
        title: metadata.title || safeFilename.replace('.md', ''),
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        tags: metadata.tags || [],
        status: metadata.status || 'draft',
        aiImproved: false,
        ...metadata,
      };

      // Write file with frontmatter
      const fileContent = matter.stringify(content, frontmatter);
      await fs.writeFile(filepath, fileContent, 'utf8');

      // Update index
      this.plansIndex.set(planId, {
        id: planId,
        filename: safeFilename,
        filepath,
        metadata: frontmatter,
        preview: content.substring(0, 200),
        wordCount: content.split(/\s+/).filter(Boolean).length,
      });

      logger.info(`Plan created: ${safeFilename}`, { planId });

      return {
        success: true,
        id: planId,
        filename: safeFilename,
        message: 'Plan created successfully',
      };
    } catch (error: any) {
      logger.error('Failed to create plan', { error: error.message });
      throw error;
    }
  }

  /**
   * READ - Read a plan by ID or filename
   */
  async readPlan(identifier: any) {
    try {
      let filepath;
      let planId;
      this.validateIdentifier(identifier);

      // Determine if identifier is filename or ID
      if (identifier.includes('.md')) {
        filepath = this.resolvePlanPath(identifier);
        const entry = (Array.from(this.plansIndex.values()) as any[]).find((p: any) => p.filename === identifier);
        planId = entry?.id || identifier.replace('.md', '');
      } else {
        const entry = this.plansIndex.get(identifier);
        if (!entry) {
          throw new Error(`Plan not found: ${identifier}`);
        }
        filepath = entry.filepath;
        planId = identifier;
      }

      // Read file
      const { metadata, content, fileContent } = await this.getParsedPlanFile(filepath);

      logger.info(`Plan read: ${planId}`);

      return {
        id: planId,
        metadata: { ...metadata, id: planId },
        content,
        raw: fileContent,
        filepath,
      };
    } catch (error: any) {
      logger.error('Failed to read plan', { error: error.message });
      throw error;
    }
  }

  /**
   * UPDATE - Update a plan
   */
  async updatePlan(identifier: any, updates: any) {
    try {
      const plan = await this.readPlan(identifier);

      const updatedMetadata = {
        ...plan.metadata,
        ...updates.metadata,
        updated: new Date().toISOString(),
        id: plan.id,
      };

      const updatedContent = updates.content || plan.content;
      const fileContent = matter.stringify(updatedContent, updatedMetadata);

      // Write updated file
      await fs.writeFile(plan.filepath, fileContent, 'utf8');

      // Update index
      this.plansIndex.set(plan.id, {
        id: plan.id,
        filename: path.basename(plan.filepath),
        filepath: plan.filepath,
        metadata: updatedMetadata,
        preview: updatedContent.substring(0, 200),
      });

      logger.info(`Plan updated: ${plan.id}`);

      return {
        success: true,
        id: plan.id,
        message: 'Plan updated successfully',
      };
    } catch (error: any) {
      logger.error('Failed to update plan', { error: error.message });
      throw error;
    }
  }

  /**
   * DELETE - Delete a plan
   */
  async deletePlan(identifier: any) {
    try {
      const plan = await this.readPlan(identifier);
      if (!hasArchivedMarker(plan.metadata) || !hasImplementedMarker(plan.metadata, plan.content)) {
        throw new Error(
          'Deletion blocked: only archived plans marked as fully implemented may be deleted'
        );
      }

      // Delete file
      await fs.remove(plan.filepath);

      // Remove from index
      this.plansIndex.delete(plan.id);

      logger.info(`Plan deleted: ${plan.id}`);

      return {
        success: true,
        id: plan.id,
        message: 'Plan deleted successfully',
      };
    } catch (error: any) {
      logger.error('Failed to delete plan', { error: error.message });
      throw error;
    }
  }

  /**
   * LIST - List all plans with optional filtering
   */
  async listPlans(filter: Record<string, any> = {}) { return listPlansHelper(this, filter); }
  async searchPlans(query: any) { return searchPlansHelper(this, query); }
  async mergePlans(planIds: any, outputFilename: any, metadata: Record<string, any> = {}) { return mergePlansHelper(this, planIds, outputFilename, metadata); }
  async getPlanStats() { return getPlanStatsHelper(this); }

}

let planServiceInstance: PlanService | null = null;
export async function getPlanService() {
  if (!planServiceInstance) {
    planServiceInstance = new PlanService('./plans');
    await planServiceInstance.initializePlansFolder();
  }
  return planServiceInstance;
}

export default PlanService;

