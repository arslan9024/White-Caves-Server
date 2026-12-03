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

    const fileAnalyses = await Promise.all(allFiles.map((f: any) => svc.analyzeFile(f)));
    const validAnalyses = fileAnalyses.filter(Boolean);

    const analysis = {
      timestamp: new Date().toISOString(),
      duration: Date.now() - startTime,
      
      summary: {
        totalFiles: validAnalyses.length,
        totalLines: validAnalyses.reduce((sum: any, f: any) => sum + f.lines, 0),
        totalSize: validAnalyses.reduce((sum: any, f: any) => sum + f.size, 0),
        byType: svc.groupByType(validAnalyses),
        byExtension: svc.groupByExtension(validAnalyses)
      },
      
      components: {
        total: validAnalyses.filter((f: any) => f.type === 'component').length,
        react: validAnalyses.filter((f: any) => f.isReactComponent).length,
        withPlaceholders: validAnalyses.filter((f: any) => f.type === 'component' && f.hasPlaceholders).length,
        withMockData: validAnalyses.filter((f: any) => f.type === 'component' && f.hasMockData).length,
        list: validAnalyses.filter((f: any) => f.type === 'component').map((f: any) => ({
          name: f.componentName,
          path: f.path,
          lines: f.lines,
          handlers: f.eventHandlers.length,
          hasPlaceholders: f.hasPlaceholders,
          hasMockData: f.hasMockData
        }))
      },
      
      routes: {
        total: validAnalyses.filter((f: any) => f.type === 'route').length,
        list: validAnalyses.filter((f: any) => f.type === 'route').map((f: any) => ({
          name: f.name,
          path: f.path,
          lines: f.lines
        }))
      },
      
      models: {
        total: validAnalyses.filter((f: any) => f.type === 'model').length,
        list: validAnalyses.filter((f: any) => f.type === 'model').map((f: any) => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      services: {
        total: validAnalyses.filter((f: any) => f.type === 'service').length,
        list: validAnalyses.filter((f: any) => f.type === 'service').map((f: any) => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      reduxSlices: {
        total: validAnalyses.filter((f: any) => f.type === 'redux-slice').length,
        list: validAnalyses.filter((f: any) => f.type === 'redux-slice').map((f: any) => ({
          name: f.name.replace('.js', ''),
          path: f.path,
          lines: f.lines
        }))
      },
      
      stylesheets: {
        total: validAnalyses.filter((f: any) => f.type === 'stylesheet').length,
        totalLines: validAnalyses.filter((f: any) => f.type === 'stylesheet').reduce((sum: any, f: any) => sum + f.lines, 0)
      },
      
      eventHandlers: {
        total: validAnalyses.reduce((sum: any, f: any) => sum + f.eventHandlers.length, 0),
        byType: svc.aggregateEventHandlers(validAnalyses),
        placeholders: validAnalyses.reduce((sum: any, f: any) => 
          sum + f.eventHandlers.filter((h: any) => h.isPlaceholder).length, 0
        )
      },
      
      apiIntegrations: {
        total: validAnalyses.reduce((sum: any, f: any) => sum + f.apiCalls.length, 0),
        endpoints: svc.aggregateAPICalls(validAnalyses)
      },
      
      codeQuality: {
        totalTodos: validAnalyses.reduce((sum: any, f: any) => sum + f.hasTodos, 0),
        filesWithPlaceholders: validAnalyses.filter((f: any) => f.hasPlaceholders).length,
        filesWithMockData: validAnalyses.filter((f: any) => f.hasMockData).length,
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

export function groupByTypeHelper(svc: any, analyses: any) {
    const groups: Record<string, any> = {};
    analyses.forEach((a: any) => {
      groups[a.type] = (groups[a.type] || 0) + 1;
    });
    return groups;
  }

export function groupByExtensionHelper(svc: any, analyses: any) {
    const groups: Record<string, any> = {};
    analyses.forEach((a: any) => {
      groups[a.extension] = (groups[a.extension] || 0) + 1;
    });
    return groups;
  }

export function aggregateEventHandlersHelper(svc: any, analyses: any) {
    const byType: Record<string, any> = {};
    analyses.forEach((a: any) => {
      a.eventHandlers.forEach((h: any) => {
        byType[h.type] = (byType[h.type] || 0) + 1;
      });
    });
    return byType;
  }

export function aggregateAPICallsHelper(svc: any, analyses: any) {
    const endpoints = new Set();
    analyses.forEach((a: any) => {
      a.apiCalls.forEach((call: any) => {
        endpoints.add(call.url);
      });
    });
    return [...endpoints];
  }

export function aggregateDependenciesHelper(svc: any, analyses: any) {
    const deps = new Set();
    analyses.forEach((a: any) => {
      a.dependencies.forEach((d: any) => deps.add(d));
    });
    return [...deps].sort();
  }

export function calculateCompletionScoreHelper(svc: any, analyses: any) {
    const components = analyses.filter((a: any) => a.type === 'component');
    if (components.length === 0) return 100;

    let score = 100;
    
    const placeholderRatio = components.filter((c: any) => c.hasPlaceholders).length / components.length;
    score -= placeholderRatio * 20;
    
    const mockDataRatio = components.filter((c: any) => c.hasMockData).length / components.length;
    score -= mockDataRatio * 15;
    
    const totalHandlers = components.reduce((sum: any, c: any) => sum + c.eventHandlers.length, 0);
    const placeholderHandlers = components.reduce((sum: any, c: any) => 
      sum + c.eventHandlers.filter((h: any) => h.isPlaceholder).length, 0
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
