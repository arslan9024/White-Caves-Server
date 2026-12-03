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

router.post('/create', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const { filename, content, metadata } = req.body;
    if (!filename || !content) {
      return res.status(400).json({ error: 'filename and content required' });
    }
    if (!isValidFilename(filename)) {
      return res.status(400).json({ error: 'Invalid filename. Use a simple .md filename only.' });
    }

    const result = await planService.createPlan(filename, content, metadata || {});
    logger.info(`Plan created: ${filename}`, {
      planId: result.id,
      durationMs: durationMs(startedAt),
    });
    res.status(201).json(result);
  } catch (error: any) {
    logger.error('Plan creation failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// GET /api/plans/list - List all plans
router.get('/list', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const { status, tags, search } = req.query;
    const filter: Record<string, any> = {};
    if (status) filter.status = status;
    if (tags) filter.tags = tags.split(',');
    if (search) filter.search = search;

    const plans = await planService.listPlans(filter);
    logger.info('Plans listed', { count: plans.length, durationMs: durationMs(startedAt) });
    res.json({ plans, count: plans.length });
  } catch (error: any) {
    logger.error('Plans retrieval failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// GET /api/plans/search/:query - Search plans
router.get('/search/:query', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const results = await planService.searchPlans(req.params.query);
    logger.info(`Plans searched: ${req.params.query}`, {
      count: results.length,
      durationMs: durationMs(startedAt),
    });
    res.json({ results, count: results.length });
  } catch (error: any) {
    logger.error('Plan search failed', { error: error.message, durationMs: durationMs(startedAt) });
    res.status(500).json({ error: error.message });
  }
});

// GET /api/plans/stats - Get plan statistics
router.get('/stats', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planService) {
      return res.status(503).json({ error: 'Plan service not available' });
    }

    const stats = await planService.getPlanStats();
    logger.info('Plan statistics retrieved', { durationMs: durationMs(startedAt) });
    res.json(stats);
  } catch (error: any) {
    logger.error('Plan stats retrieval failed', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// GET /api/plans/ai-status - Check AI model availability
router.get('/ai-status', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    if (!planAIService) {
      return res.status(503).json({ error: 'AI service not initialized' });
    }

    const deepseekAvailable = await planAIService.checkDeepseekAvailability();
    const ollamaAvailable = await planAIService.checkOllamaAvailability();
    const currentModel = process.env.ZOE_AI_MODEL || 'deepseek';

    logger.info('AI status checked', {
      deepseekAvailable,
      ollamaAvailable,
      currentModel,
      durationMs: durationMs(startedAt),
    });

    res.json({
      deepseekAvailable,
      ollamaAvailable,
      currentModel,
      availableModels: [deepseekAvailable && 'deepseek', ollamaAvailable && 'ollama'].filter(
        Boolean
      ),
    });
  } catch (error: any) {
    logger.error('Failed to check AI status', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// POST /api/plans/set-ai-model - Switch AI model
router.post('/set-ai-model', async (req: any, res: any) => {
  const startedAt = startTimer();
  try {
    const { model } = req.body;

    if (!['deepseek', 'ollama'].includes(model)) {
      return res
        .status(400)
        .json({ error: 'Invalid model specified. Use "deepseek" or "ollama".' });
    }

    // Check model availability before switching
    if (model === 'deepseek') {
      const isAvailable = await planAIService.checkDeepseekAvailability();
      if (!isAvailable) {
        return res.status(400).json({ error: 'DeepSeek API key not configured' });
      }
    }

    if (model === 'ollama') {
      const isAvailable = await planAIService.checkOllamaAvailability();
      if (!isAvailable) {
        return res
          .status(400)
          .json({
            error: 'Ollama service not available. Ensure it is running on the configured host.',
          });
      }
    }

    // Update current model in service and environment
    process.env.ZOE_AI_MODEL = model;
    if (planAIService) {
      planAIService.setModel(model);
    }

    logger.info(`AI model switched to: ${model}`, { durationMs: durationMs(startedAt) });
    res.json({ success: true, model, message: `Switched to ${model}` });
  } catch (error: any) {
    logger.error('Failed to set AI model', {
      error: error.message,
      durationMs: durationMs(startedAt),
    });
    res.status(500).json({ error: error.message });
  }
});

// POST /api/plans/generate - Generate plan with AI

export default router;
