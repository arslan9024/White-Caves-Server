// @ts-nocheck
import fs from 'fs/promises';
import path from 'path';

export async function performFullAnalysisHelper(svc: any, forceRefresh = false) {
    if (!forceRefresh && svc.analysisCache && svc.lastAnalysisTime) {
      const cacheAge = Date.now() - svc.lastAnalysisTime;
      if (cacheAge < svc.cacheValidityMs) {
        console.log('📦 Returning cached analysis');
        return svc.analysisCache;
      }
    }

    console.log('🔍 Performing full code analysis...');
    const startTime = Date.now();

    const srcFiles = await svc.walkDirectory(path.join(svc.projectRoot, 'src'));
    const serverFiles = await svc.walkDirectory(path.join(svc.projectRoot, 'server'));
    const allFiles = [...srcFiles, ...serverFiles];

    const fileAnalyses = await Promise.all(allFiles.map(f => svc.analyzeFile(f)));
    const validAnalyses = fileAnalyses.filter(Boolean);

    const analysis = {
      timestamp: new Date().toISOString(),
      duration: Date.now() - startTime,
      
      summary: {
        totalFiles: validAnalyses.length,
        totalLines: validAnalyses.reduce((sum, f) => sum + f.lines, 0),
        totalSize: validAnalyses.reduce((sum, f) => sum + f.size, 0),
        byType: svc.groupByType(validAnalyses),
        byExtension: svc.groupByExtension(validAnalyses)
      },
      
      components: {
        total: validAnalyses.filter(f => f.type === 'component').length,
        react: validAnalyses.filter(f => f.isReactComponent).length,
        withPlaceholders: validAnalyses.filter(f => f.type === 'component' && f.hasPlaceholders).length,
        withMockData: validAnalyses.filter(f => f.type === 'component' && f.hasMockData).length,
        list: validAnalyses.filter(f => f.type === 'component').map(f => ({
          name: f.componentName,
          path: f.path,
          lines: f.lines,
          handlers: f.eventHandlers.length,
          hasPlaceholders: f.hasPlaceholders,
          hasMockData: f.hasMockData
        }))
      },
      
      routes: {
        total: validAnalyses.filter(f => f.type === 'route').length,
        list: validAnalyses.filter(f => f.type === 'route').map(f => ({
          name: f.name,
          path: f.path,
          lines: f.lines
        }))
      },
      
      models: {
        total: validAnalyses.filter(f => f.type === 'model').length,
        list: validAnalyses.filter(f => f.type === 'model').map(f => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      services: {
        total: validAnalyses.filter(f => f.type === 'service').length,
        list: validAnalyses.filter(f => f.type === 'service').map(f => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      reduxSlices: {
        total: validAnalyses.filter(f => f.type === 'redux-slice').length,
        list: validAnalyses.filter(f => f.type === 'redux-slice').map(f => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      stylesheets: {
        total: validAnalyses.filter(f => f.type === 'stylesheet').length,
        totalLines: validAnalyses.filter(f => f.type === 'stylesheet').reduce((sum, f) => sum + f.lines, 0)
      },
      
      eventHandlers: {
        total: validAnalyses.reduce((sum, f) => sum + f.eventHandlers.length, 0),
        byType: svc.aggregateEventHandlers(validAnalyses),
        placeholders: validAnalyses.reduce((sum, f) => 
          sum + f.eventHandlers.filter(h => h.isPlaceholder).length, 0
        )
      },
      
      apiIntegrations: {
        total: validAnalyses.reduce((sum, f) => sum + f.apiCalls.length, 0),
        endpoints: svc.aggregateAPICalls(validAnalyses)
      },
      
      codeQuality: {
        totalTodos: validAnalyses.reduce((sum, f) => sum + f.hasTodos, 0),
        filesWithPlaceholders: validAnalyses.filter(f => f.hasPlaceholders).length,
        filesWithMockData: validAnalyses.filter(f => f.hasMockData).length,
        completionScore: svc.calculateCompletionScore(validAnalyses)
      },
      
      dependencies: svc.aggregateDependencies(validAnalyses),
      
      files: validAnalyses
    };

    svc.analysisCache = analysis;
    svc.lastAnalysisTime = Date.now();

    console.log(`✅ Analysis complete in ${analysis.duration}ms - ${analysis.summary.totalFiles} files analyzed`);
    return analysis;
  }

export function groupByTypeHelper(svc: any, analyses) {
    const groups = {};
    analyses.forEach(a => {
      groups[a.type] = (groups[a.type] || 0) + 1;
    });
    return groups;
  }

export function groupByExtensionHelper(svc: any, analyses) {
    const groups = {};
    analyses.forEach(a => {
      groups[a.extension] = (groups[a.extension] || 0) + 1;
    });
    return groups;
  }

export function aggregateEventHandlersHelper(svc: any, analyses) {
    const byType = {};
    analyses.forEach(a => {
      a.eventHandlers.forEach(h => {
        byType[h.type] = (byType[h.type] || 0) + 1;
      });
    });
    return byType;
  }

export function aggregateAPICallsHelper(svc: any, analyses) {
    const endpoints = new Set();
    analyses.forEach(a => {
      a.apiCalls.forEach(call => {
        endpoints.add(call.url);
      });
    });
    return [...endpoints];
  }

export function aggregateDependenciesHelper(svc: any, analyses) {
    const deps = new Set();
    analyses.forEach(a => {
      a.dependencies.forEach(d => deps.add(d));
    });
    return [...deps].sort();
  }

export function calculateCompletionScoreHelper(svc: any, analyses) {
    const components = analyses.filter(a => a.type === 'component');
    if (components.length === 0) return 100;

    let score = 100;
    
    const placeholderRatio = components.filter(c => c.hasPlaceholders).length / components.length;
    score -= placeholderRatio * 20;
    
    const mockDataRatio = components.filter(c => c.hasMockData).length / components.length;
    score -= mockDataRatio * 15;
    
    const totalHandlers = components.reduce((sum, c) => sum + c.eventHandlers.length, 0);
    const placeholderHandlers = components.reduce((sum, c) => 
      sum + c.eventHandlers.filter(h => h.isPlaceholder).length, 0
    );
    if (totalHandlers > 0) {
      const handlerRatio = placeholderHandlers / totalHandlers;
      score -= handlerRatio * 15;
    }
    
    return Math.max(0, Math.round(score));
  }

export async function getSummaryHelper(svc: any, ) {
    const analysis = await svc.performFullAnalysis();
    return {
      timestamp: analysis.timestamp,
      totalFiles: analysis.summary.totalFiles,
      totalLines: analysis.summary.totalLines,
      components: analysis.components.total,
      routes: analysis.routes.total,
      models: analysis.models.total,
      services: analysis.services.total,
      reduxSlices: analysis.reduxSlices.total,
      eventHandlers: analysis.eventHandlers.total,
      completionScore: analysis.codeQuality.completionScore,
      todos: analysis.codeQuality.totalTodos
    };
  }
