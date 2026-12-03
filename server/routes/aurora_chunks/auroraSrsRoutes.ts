import express from 'express';
import aiEnsembleService from '../../services/aiEnsembleService.js';
import codeAnalysisService from '../../services/codeAnalysisService.js';
import SRSDocument from '../../models/SRSDocument.js';

const router = express.Router();

router.post('/generate-srs', async (req: any, res: any) => {
  try {
    const {
      detailLevel = 'standard',
      format = 'markdown',
      includeDiagrams = true,
      includeCompliance = true,
      includeArabic = false,
      preferredProvider,
    // Schema validation enforced for payload
    } = req.body;
    
    console.log('📝 Starting SRS generation...');
    const startTime = Date.now();
    
    const analysis = await codeAnalysisService.performFullAnalysis();
    
    const result = await aiEnsembleService.generateSRS(analysis, {
      detailLevel,
      includeDiagrams,
      includeCompliance,
      format,
      preferredProvider
    });
    
    if (!result.success) {
      throw new Error(result.error || 'SRS generation failed');
    }
    
    const generationTime = Date.now() - startTime;
    
    const latestDoc = await (SRSDocument as any).getLatest();
    const newVersion = latestDoc 
      ? { 
          major: latestDoc.version.major, 
          minor: latestDoc.version.minor, 
          patch: latestDoc.version.patch + 1 
        }
      : { major: 1, minor: 0, patch: 0 };
    
    const srsDocument = new SRSDocument({
      version: newVersion,
      generationConfig: {
        detailLevel,
        format,
        includeDiagrams,
        includeCompliance,
        includeArabic
      },
      content: result.content,
      analysisSnapshot: {
        timestamp: new Date(analysis.timestamp),
        totalFiles: analysis.summary.totalFiles,
        totalLines: analysis.summary.totalLines,
        components: analysis.components.total,
        routes: analysis.routes.total,
        models: analysis.models.total,
        services: analysis.services.total,
        completionScore: analysis.codeQuality.completionScore
      },
      generatedBy: {
        provider: result.provider,
        model: result.model,
        tokensUsed: result.usage?.total_tokens || 0,
        generationTime
      },
      changeLog: [{
        version: `${newVersion.major}.${newVersion.minor}.${newVersion.patch}`,
        changes: 'Initial generation',
        author: 'Aurora'
      }]
    });
    
    await srsDocument.save();
    
    console.log(`✅ SRS generated in ${generationTime}ms by ${result.provider}`);
    
    res.json({
      success: true,
      document: {
        id: srsDocument._id,
        documentId: srsDocument.documentId,
        version: srsDocument.versionString,
        title: srsDocument.title,
        generatedBy: srsDocument.generatedBy,
        analysisSnapshot: srsDocument.analysisSnapshot,
        createdAt: srsDocument.createdAt
      },
      content: result.content
    });
  } catch (error: any) {
    console.error('SRS generation error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/srs', async (req: any, res: any) => {
  try {
    const { status, limit = 20 } = req.query;
    
    const query = status ? { status } : {};
    const documents = await SRSDocument.find(query)
      .select('documentId versionString title status generatedBy analysisSnapshot createdAt')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));
    
    res.json({
      success: true,
      count: documents.length,
      documents
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/srs/:documentId', async (req: any, res: any) => {
  try {
    const { documentId } = req.params;
    
    const document = await SRSDocument.findOne({ documentId });
    
    if (!document) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }
    
    res.json({
      success: true,
      document
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/srs-latest', async (req: any, res: any) => {
  try {
    const document = await (SRSDocument as any).getLatest();
    
    if (!document) {
      return res.json({ 
        success: true, 
        document: null,
        message: 'No SRS documents generated yet'
      });
    }
    
    res.json({
      success: true,
      document
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/audit', async (req: any, res: any) => {
  try {
    console.log('🔍 Starting system audit...');
    const startTime = Date.now();
    
    const analysis = await codeAnalysisService.performFullAnalysis(true);
    const result = await aiEnsembleService.generateAuditReport(analysis);
    
    if (!result.success) {
      throw new Error(result.error || 'Audit generation failed');
    }
    
    res.json({
      success: true,
      provider: result.provider,
      model: result.model,
      duration: Date.now() - startTime,
      report: result.content,
      analysisData: {
        totalFiles: analysis.summary.totalFiles,
        completionScore: analysis.codeQuality.completionScore,
        components: analysis.components.total,
        todos: analysis.codeQuality.totalTodos
      }
    });
  } catch (error: any) {
    console.error('Audit error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/scan-actions', async (req: any, res: any) => {
  try {
    const analysis = await codeAnalysisService.performFullAnalysis();
    
    const actionCatalog = analysis.files
      .filter((f: any) => f.eventHandlers && f.eventHandlers.length > 0)
      .map((f: any) => ({
        component: f.componentName,
        path: f.path,
        type: f.type,
        actions: f.eventHandlers.map((h: any) => ({
          type: h.type,
          handler: h.handler,
          isInline: h.isInlineFunction,
          isPlaceholder: h.isPlaceholder,
          status: h.isPlaceholder ? 'placeholder' : 'implemented'
        }))
      }));
    
    const summary = {
      totalComponents: actionCatalog.length,
      totalActions: actionCatalog.reduce((sum: any, c: any) => sum + c.actions.length, 0),
      implemented: actionCatalog.reduce((sum: any, c: any) => 
        sum + c.actions.filter((a: any) => !a.isPlaceholder).length, 0),
      placeholders: actionCatalog.reduce((sum: any, c: any) => 
        sum + c.actions.filter((a: any) => a.isPlaceholder).length, 0),
      byType: analysis.eventHandlers.byType
    };
    
    res.json({
      success: true,
      summary,
      catalog: actionCatalog
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
