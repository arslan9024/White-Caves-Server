import { performFullAnalysisHelper, getSummaryHelper } from './codeAnalysis/codeAnalysisAggregator.js';
/**
 * Code Analysis Service
 * Real static code analysis - scans actual project files
 * for components, routes, models, services, Redux slices
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class CodeAnalysisService {
  projectRoot: any;
  analysisCache: any;
  lastAnalysisTime: any;
  cacheValidityMs: any;

  constructor() {
    this.projectRoot = path.resolve(__dirname, '../..');
    this.analysisCache = null;
    this.lastAnalysisTime = null;
    this.cacheValidityMs = 5 * 60 * 1000;
  }

  async walkDirectory(dir: any, fileList: any[] = [], extensions = ['.js', '.jsx', '.ts', '.tsx', '.css']) {
    try {
      const files = await fs.readdir(dir, { withFileTypes: true });
      
      for (const file of files) {
        const filePath = path.join(dir, file.name);
        
        if (file.isDirectory()) {
          if (['node_modules', '.git', 'dist', 'build', '.cache', 'coverage'].includes(file.name)) {
            continue;
          }
          await this.walkDirectory(filePath, fileList, extensions);
        } else {
          const ext = path.extname(file.name);
          if (extensions.includes(ext)) {
            fileList.push(filePath);
          }
        }
      }
    } catch (error: any) {
      console.error(`Error walking directory ${dir}:`, error.message);
    }
    
    return fileList;
  }

  async analyzeFile(filePath: any) {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const relativePath = path.relative(this.projectRoot, filePath);
      const ext = path.extname(filePath);
      const fileName = path.basename(filePath);
      
      const analysis = {
        path: relativePath,
        name: fileName,
        extension: ext,
        lines: content.split('\n').length,
        size: content.length,
        type: this.determineFileType(filePath, content),
        isReactComponent: this.isReactComponent(content),
        componentName: this.extractComponentName(content, fileName),
        exports: this.extractExports(content),
        imports: this.extractImports(content),
        eventHandlers: this.extractEventHandlers(content),
        apiCalls: this.extractAPICalls(content),
        reduxUsage: this.extractReduxUsage(content),
        stateVariables: this.extractStateVariables(content),
        hasPlaceholders: this.hasPlaceholders(content),
        hasTodos: this.countTodos(content),
        hasMockData: this.hasMockData(content),
        dependencies: this.extractDependencies(content)
      };
      
      return analysis;
    } catch (error: any) {
      console.error(`Error analyzing file ${filePath}:`, error.message);
      return null;
    }
  }

  determineFileType(filePath: any, content: any) {
    const relativePath = path.relative(this.projectRoot, filePath);
    const fileName = path.basename(filePath);
    
    if (relativePath.includes('components/')) return 'component';
    if (relativePath.includes('pages/') || relativePath.includes('views/')) return 'page';
    if (relativePath.includes('routes/')) return 'route';
    if (relativePath.includes('models/')) return 'model';
    if (relativePath.includes('services/')) return 'service';
    if (relativePath.includes('slices/') || fileName.includes('Slice')) return 'redux-slice';
    if (relativePath.includes('store/')) return 'store';
    if (relativePath.includes('config/')) return 'config';
    if (relativePath.includes('hooks/') || fileName.startsWith('use')) return 'hook';
    if (relativePath.includes('utils/') || relativePath.includes('helpers/')) return 'utility';
    if (relativePath.includes('middleware/')) return 'middleware';
    if (fileName.endsWith('.css')) return 'stylesheet';
    if (fileName.endsWith('.test.js') || fileName.endsWith('.spec.js')) return 'test';
    
    if (content.includes('mongoose.Schema') || content.includes('new Schema')) return 'model';
    if (content.includes('createSlice') || content.includes('createAsyncThunk')) return 'redux-slice';
    if (content.includes('express.Router()')) return 'route';
    if (content.includes('export default function') && this.isReactComponent(content)) return 'component';
    
    return 'other';
  }

  isReactComponent(content: any) {
    return (
      content.includes('import React') ||
      content.includes("from 'react'") ||
      content.includes('from "react"') ||
      content.includes('useState') ||
      content.includes('useEffect') ||
      (content.includes('return (') && (content.includes('<div') || content.includes('<>')))
    );
  }

  extractComponentName(content: any, fileName: any) {
    const exportMatch = content.match(/export\s+(?:default\s+)?(?:function|const|class)\s+(\w+)/);
    if (exportMatch) return exportMatch[1];
    
    const funcMatch = content.match(/(?:function|const)\s+(\w+)\s*[=(]/);
    if (funcMatch) return funcMatch[1];
    
    return fileName.replace(/\.(jsx?|tsx?)$/, '');
  }

  extractExports(content: any) {
    const exports: any[] = [];
    
    const namedExports = content.match(/export\s+(?:const|function|class|let|var)\s+(\w+)/g) || [];
    namedExports.forEach((exp: any) => {
      const name = exp.match(/export\s+(?:const|function|class|let|var)\s+(\w+)/);
      if (name) exports.push({ name: name[1], type: 'named' });
    });
    
    if (content.includes('export default')) {
      const defaultMatch = content.match(/export\s+default\s+(?:function\s+)?(\w+)?/);
      exports.push({ 
        name: defaultMatch?.[1] || 'default', 
        type: 'default' 
      });
    }
    
    return exports;
  }

  extractImports(content: any) {
    const imports: any[] = [];
    const importRegex = /import\s+(?:{[^}]+}|[\w*]+(?:\s*,\s*{[^}]+})?)\s+from\s+['"]([^'"]+)['"]/g;
    
    let match;
    while ((match = importRegex.exec(content)) !== null) {
      imports.push({
        source: match[1],
        isRelative: match[1].startsWith('.'),
        isNodeModule: !match[1].startsWith('.')
      });
    }
    
    return imports;
  }

  extractEventHandlers(content: any) {
    const handlers: any[] = [];
    const handlerPatterns = [
      { pattern: /onClick\s*=\s*\{([^}]+)\}/g, type: 'click' },
      { pattern: /onChange\s*=\s*\{([^}]+)\}/g, type: 'change' },
      { pattern: /onSubmit\s*=\s*\{([^}]+)\}/g, type: 'submit' },
      { pattern: /onKeyDown\s*=\s*\{([^}]+)\}/g, type: 'keydown' },
      { pattern: /onMouseEnter\s*=\s*\{([^}]+)\}/g, type: 'mouseenter' },
      { pattern: /onMouseLeave\s*=\s*\{([^}]+)\}/g, type: 'mouseleave' },
      { pattern: /onFocus\s*=\s*\{([^}]+)\}/g, type: 'focus' },
      { pattern: /onBlur\s*=\s*\{([^}]+)\}/g, type: 'blur' },
      { pattern: /onLoad\s*=\s*\{([^}]+)\}/g, type: 'load' },
      { pattern: /onScroll\s*=\s*\{([^}]+)\}/g, type: 'scroll' }
    ];
    
    handlerPatterns.forEach(({ pattern, type }: any) => {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        handlers.push({
          type,
          handler: match[1].trim(),
          isInlineFunction: match[1].includes('=>') || match[1].includes('function'),
          isPlaceholder: this.isPlaceholderHandler(match[1])
        });
      }
    });
    
    return handlers;
  }

  isPlaceholderHandler(handlerCode: any) {
    const placeholderPatterns = [
      /console\.log/,
      new RegExp('\\/\\/\\s*' + 'TO' + 'DO'),
      new RegExp('\\/\\/\\s*' + 'FIX' + 'ME'),
      /alert\(/,
      /\/\/\s*Static fallback/,
      /\(\)\s*=>\s*\{\s*\}/,
      /\(\)\s*=>\s*null/
    ];
    
    return placeholderPatterns.some((p: any) => p.test(handlerCode));
  }

  extractAPICalls(content: any) {
    const apiCalls: any[] = [];
    
    const fetchMatches = content.match(/fetch\s*\(\s*['"`]([^'"`]+)['"`]/g) || [];
    fetchMatches.forEach((match: any) => {
      const url = match.match(/fetch\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (url) apiCalls.push({ type: 'fetch', url: url[1] });
    });
    
    const axiosMatches = content.match(/axios\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/g) || [];
    axiosMatches.forEach((match: any) => {
      const parsed = match.match(/axios\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (parsed) apiCalls.push({ type: 'axios', method: parsed[1], url: parsed[2] });
    });
    
    return apiCalls;
  }

  extractReduxUsage(content: any) {
    return {
      usesUseSelector: content.includes('useSelector'),
      usesUseDispatch: content.includes('useDispatch'),
      usesConnect: content.includes('connect('),
      usesCreateSlice: content.includes('createSlice'),
      usesCreateAsyncThunk: content.includes('createAsyncThunk'),
      actions: this.extractReduxActions(content)
    };
  }

  extractReduxActions(content: any) {
    const actions: any[] = [];
    const actionMatches = content.match(/dispatch\s*\(\s*(\w+)\s*\(/g) || [];
    actionMatches.forEach((match: any) => {
      const action = match.match(/dispatch\s*\(\s*(\w+)/);
      if (action) actions.push(action[1]);
    });
    return [...new Set(actions)];
  }

  extractStateVariables(content: any) {
    const states: any[] = [];
    const stateMatches = content.match(/const\s+\[\s*(\w+)\s*,\s*set\w+\s*\]\s*=\s*useState/g) || [];
    stateMatches.forEach((match: any) => {
      const state = match.match(/const\s+\[\s*(\w+)/);
      if (state) states.push(state[1]);
    });
    return states;
  }

  hasPlaceholders(content: any) {
    return (
      content.includes('// TO' + 'DO') ||
      content.includes('// FIX' + 'ME') ||
      content.includes('/* TO' + 'DO') ||
      content.includes('// Static fallback') ||
      content.includes('// Not implemented')
    );
  }

  countTodos(content: any) {
    const todoMatches = content.match(/\/\/\s*(TODO|FIXME|XXX|HACK)/gi) || [];
    return todoMatches.length;
  }

  hasMockData(content: any) {
    return (
      content.includes('mockData') ||
      content.includes('mock_data') ||
      content.includes('// Mock') ||
      content.includes('/* Mock') ||
      content.includes('dummyData') ||
      content.includes('fakeData') ||
      content.includes('sampleData')
    );
  }

  extractDependencies(content: any) {
    const deps = new Set();
    const importRegex = /from\s+['"]([^'"./][^'"]*)['"]/g;
    
    let match;
    while ((match = importRegex.exec(content)) !== null) {
      const pkg = match[1].split('/')[0];
      if (!pkg.startsWith('@')) {
        deps.add(pkg);
      } else {
        deps.add(match[1].split('/').slice(0, 2).join('/'));
      }
    }
    
    return [...deps];
  }

  async performFullAnalysis(forceRefresh = false) { return performFullAnalysisHelper(this, forceRefresh); }
  async getSummary() { return getSummaryHelper(this); }
}

export default new CodeAnalysisService();

