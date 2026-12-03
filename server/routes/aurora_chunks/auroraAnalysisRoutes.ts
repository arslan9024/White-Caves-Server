import express from 'express';
import aiEnsembleService from '../../services/aiEnsembleService.js';
import codeAnalysisService from '../../services/codeAnalysisService.js';
import ComponentAnalysis from '../../models/ComponentAnalysis.js';

const router = express.Router();

router.get('/providers', (req: any, res: any) => {
  try {
    const providers = aiEnsembleService.getProviderStatus();
    const available = aiEnsembleService.getAvailableProviders();
    
    res.json({
      success: true,
      providers,
      availableCount: available.length,
      available
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/analyze', async (req: any, res: any) => {
  try {
    const { refresh } = req.query;
    const forceRefresh = refresh === 'true';
    
    console.log(`📊 Starting code analysis (refresh: ${forceRefresh})...`);
    const analysis = await codeAnalysisService.performFullAnalysis(forceRefresh);
    
    res.json({
      success: true,
      analysis
    });
  } catch (error: any) {
    console.error('Analysis error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/analyze/summary', async (req: any, res: any) => {
  try {
    const summary = await codeAnalysisService.getSummary();
    res.json({ success: true, summary });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/scan-components', async (req: any, res: any) => {
  try {
    const analysis = await codeAnalysisService.performFullAnalysis(true);
    const analysisRunId = `run_${Date.now()}`;
    
    const componentDocs = analysis.files
      .filter((f: any) => f.type === 'component')
      .map((f: any) => ({
        analysisRunId,
        componentPath: f.path,
        componentName: f.componentName,
        componentType: f.type,
        metrics: {
          lines: f.lines,
          size: f.size,
          exports: f.exports.length,
          imports: f.imports.length
        },
        eventHandlers: {
          total: f.eventHandlers.length,
          implemented: f.eventHandlers.filter((h: any) => !h.isPlaceholder).length,
          placeholders: f.eventHandlers.filter((h: any) => h.isPlaceholder).length,
          byType: f.eventHandlers.reduce((acc: any, h: any) => {
            acc[h.type] = (acc[h.type] || 0) + 1;
            return acc;
          }, {})
        },
        apiCalls: {
          total: f.apiCalls.length,
          endpoints: f.apiCalls.map((c: any) => c.url)
        },
        reduxUsage: {
          usesSelector: f.reduxUsage.usesUseSelector,
          usesDispatch: f.reduxUsage.usesUseDispatch,
          actions: f.reduxUsage.actions
        },
        stateVariables: f.stateVariables,
        completion: {
          score: calculateComponentScore(f),
          status: determineComponentStatus(f),
          hasPlaceholders: f.hasPlaceholders,
          hasMockData: f.hasMockData,
          todoCount: f.hasTodos
        },
        dependencies: {
          internal: f.imports.filter((i: any) => i.isRelative).map((i: any) => i.source),
          external: f.dependencies
        }
      }));
    
    if (componentDocs.length > 0) {
      await ComponentAnalysis.insertMany(componentDocs);
    }
    
    res.json({
      success: true,
      analysisRunId,
      componentsAnalyzed: componentDocs.length,
      summary: await (ComponentAnalysis as any).getCompletionSummary(analysisRunId)
    });
  } catch (error: any) {
    console.error('Component scan error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/components/completion', async (req: any, res: any) => {
  try {
    const latestComponent = await ComponentAnalysis.findOne()
      .sort({ createdAt: -1 })
      .select('analysisRunId');
    
    if (!latestComponent) {
      return res.json({
        success: true,
        message: 'No analysis data found',
        components: [],
        summary: {}
      });
    }
    
    const analysisRunId = latestComponent.analysisRunId;
    const components = await ComponentAnalysis.find({ analysisRunId })
      .sort({ 'completion.score': 1 });
    
    const summary = await (ComponentAnalysis as any).getCompletionSummary(analysisRunId);
    
    res.json({
      success: true,
      analysisRunId,
      totalComponents: components.length,
      summary,
      components: components.map((c: any) => ({
        name: c.componentName,
        path: c.componentPath,
        score: c.completion.score,
        status: c.completion.status,
        handlers: c.eventHandlers.total,
        placeholders: c.eventHandlers.placeholders,
        hasPlaceholders: c.completion.hasPlaceholders,
        hasMockData: c.completion.hasMockData
      }))
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});



function calculateComponentScore(file: any) {
  let score = 100;
  
  if (file.hasPlaceholders) score -= 15;
  if (file.hasMockData) score -= 10;
  if (file.hasTodos > 0) score -= Math.min(file.hasTodos * 2, 10);
  
  const totalHandlers = file.eventHandlers.length;
  if (totalHandlers > 0) {
    const placeholderRatio = file.eventHandlers.filter((h: any) => h.isPlaceholder).length / totalHandlers;
    score -= placeholderRatio * 25;
  }
  
  return Math.max(0, Math.round(score));
}

function determineComponentStatus(file: any) {
  const score = calculateComponentScore(file);
  if (score >= 90) return 'complete';
  if (score >= 50) return 'partial';
  if (score >= 10) return 'under-construction';
  return 'empty';
}


export default router;
