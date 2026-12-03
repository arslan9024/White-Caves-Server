import express from 'express';
import { getPlanService } from '../../services/PlanService.js';
import { getPlanAIService } from '../../services/PlanAIService.js';
import logger from '../../utils/logger.js';

export const router = express.Router();
export const SAFE_PLAN_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const SAFE_PLAN_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.md$/;

export let planService: any = null;
export let planAIService: any = null;

export async function initializePlanServices() {
  try {
    if (!planService) planService = await getPlanService();
    if (!planAIService) planAIService = getPlanAIService(process.env.ZOE_AI_MODEL || 'deepseek');
    logger.info('Plan services initialized successfully');
  } catch (error: any) {
    logger.error('Failed to initialize plan services', { error: error.message });
  }
}

export function startTimer() { return Date.now(); }
export function durationMs(startedAt: any) { return Date.now() - startedAt; }
export function validatePlanIdParam(req: any, res: any, next: any) {
  const { id } = req.params;
  if (!SAFE_PLAN_ID_REGEX.test(id)) {
    return res.status(400).json({ error: 'Invalid plan id format' });
  }
  next();
}
export function isValidFilename(filename: any) { return SAFE_PLAN_FILENAME_REGEX.test(filename); }

router.use(async (req: any, res: any, next: any) => {
  if (!planService || !planAIService) {
    await initializePlanServices();
  }
  next();
});

router.post('/generate', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService || !planAIService) {
      return res.status(503).json({ error: 'Plan services not available' });
    }

    const { planType, requirements, filename } = req.body;
    if (!planType || !requirements) {
      return res.status(400).json({ error: 'planType and requirements required' });
    }

    const generatedContent = await planAIService.generatePlan(planType, requirements);
    const generatedFilename = filename || `${planType.toLowerCase().replace(/\s+/g, '-')}.md`;
    if (!isValidFilename(generatedFilename)) {
      return res.status(400).json({ error: 'Invalid generated filename' });
    }

    logger.info(`Plan generated with AI: ${planType}`, { durationMs: durationMs(startedAt) });
    res.json({
      content: generatedContent.content,
      filename: generatedFilename,
      aiModel: generatedContent.model,
    });
  } catch (error: any) {
    logger.error('Plan generation failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// POST /api/plans/merge - Merge plans
router.post('/merge', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const { planIds, outputFilename, metadata } = req.body;
    if (!planIds || planIds.length < 2 || !outputFilename) {
      return res.status(400).json({ error: 'planIds (2+), outputFilename required' });
    }
    if (!isValidFilename(outputFilename)) {
      return res.status(400).json({ error: 'Invalid output filename' });
    }
    if (!planIds.every((id: any) => SAFE_PLAN_ID_REGEX.test(id))) {
      return res.status(400).json({ error: 'Invalid plan id in planIds' });
    }

    const result = await planService.mergePlans(planIds, outputFilename, metadata);
    logger.info(`Plans merged: ${planIds.join(', ')}`, { durationMs: durationMs(startedAt) });
    res.status(201).json(result);
  } catch (error: any) {
    logger.error('Plan merge failed', { error: error.message, durationMs: durationMs(startedAt) });
    res.status(500).json({ error: error.message });
  }
});

// GET /api/plans/:id - Read specific plan
router.get('/:id', validatePlanIdParam, async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const plan = await planService.readPlan(req.params.id);
    logger.info(`Plan read: ${req.params.id}`, { durationMs: durationMs(startedAt) });
    res.json(plan);
  } catch (error: any) {
    logger.error('Plan read failed', { error: error.message, durationMs: durationMs(startedAt) });
    res.status(404).json({ error: error.message });
  }
});

// PUT /api/plans/:id - Update plan
router.put('/:id', validatePlanIdParam, async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const { content, metadata } = req.body;
    const result = await planService.updatePlan(req.params.id, { content, metadata });
    logger.info(`Plan updated: ${req.params.id}`, { durationMs: durationMs(startedAt) });
    res.json(result);
  } catch (error: any) {
    logger.error('Plan update failed', { error: error.message, durationMs: durationMs(startedAt) });
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/plans/:id - Delete plan
router.delete('/:id', validatePlanIdParam, async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const result = await planService.deletePlan(req.params.id);
    logger.info(`Plan deleted: ${req.params.id}`, { durationMs: durationMs(startedAt) });
    res.json(result);
  } catch (error: any) {
    logger.error('Plan deletion failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    if (String(error.message || '').includes('Deletion blocked')) {
      return res.status(400).json({ error: error.message });
    }
    if (String(error.message || '').includes('Plan not found')) {
      return res.status(404).json({ error: error.message });
    }
    res.status(500).json({ error: error.message });
  }
});

// POST /api/plans/:id/improve - Improve plan with AI
router.post('/:id/improve', validatePlanIdParam, async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService || !planAIService) {
      return res.status(503).json({ error: 'Plan services not available' });
    }

    const plan = await planService.readPlan(req.params.id);
    const { focusAreas } = req.body;

    const safeFocusAreas = Array.isArray(focusAreas)
      ? focusAreas.filter((item: any) => typeof item === 'string').slice(0, 20)
      : [];

    const improved = await planAIService.improvePlan(plan.content, safeFocusAreas);
    logger.info(`Plan improved with AI: ${req.params.id}`, { durationMs: durationMs(startedAt) });
    res.json({
      planId: req.params.id,
      improvedContent: improved.content,
      aiModel: improved.model,
    });
  } catch (error: any) {
    logger.error('Plan improvement failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// POST /api/plans/:id/summarize - Summarize plan with AI
router.post('/:id/summarize', validatePlanIdParam, async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService || !planAIService) {
      return res.status(503).json({ error: 'Plan services not available' });
    }

    const plan = await planService.readPlan(req.params.id);
    const summary = await planAIService.summarizePlan(plan.content);

    logger.info(`Plan summarized: ${req.params.id}`, { durationMs: durationMs(startedAt) });
    res.json({
      planId: req.params.id,
      summary: summary.content,
      aiModel: summary.model,
    });
  } catch (error: any) {
    logger.error('Plan summarization failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

export default router;
