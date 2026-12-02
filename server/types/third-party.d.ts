declare module 'sentiment' {
  export interface SentimentAnalysisResult {
    score: number;
    comparative: number;
    calculation: Array<Record<string, number>>;
    tokens: string[];
    words: string[];
    positive: string[];
    negative: string[];
  }

  export interface SentimentAnalyzeOptions {
    extras?: Record<string, number>;
    language?: string;
  }

  export default class Sentiment {
    analyze(phrase: string, options?: SentimentAnalyzeOptions): SentimentAnalysisResult;
  }
}

declare module 'fs-extra' {
  export function ensureDir(dir: string): Promise<void>;
  export function readFile(file: string, encoding: BufferEncoding): Promise<string>;
  export function readFile(file: string): Promise<Buffer>;
  export function writeFile(file: string, data: string | Uint8Array, encoding?: BufferEncoding): Promise<void>;
  export function readdir(path: string): Promise<string[]>;
  export function remove(dir: string): Promise<void>;
  export function pathExists(path: string): Promise<boolean>;
  export function copy(src: string, dest: string): Promise<void>;
  export function readJson<T = Record<string, unknown>>(file: string): Promise<T>;
  export function writeJson(file: string, object: unknown, options?: { spaces?: number }): Promise<void>;

  const fsExtra: {
    ensureDir: typeof ensureDir;
    readFile: typeof readFile;
    writeFile: typeof writeFile;
    readdir: typeof readdir;
    remove: typeof remove;
    pathExists: typeof pathExists;
    copy: typeof copy;
    readJson: typeof readJson;
    writeJson: typeof writeJson;
  };
  export default fsExtra;
}

declare module 'word-extractor' {
  export interface ExtractedWordDocument {
    getBody(): string;
    getHeaders(options?: { includeFooters?: boolean }): string;
    getFooters(): string;
    getFootnotes(): string;
    getEndnotes(): string;
    getTextboxes(options?: { includeHeadersAndFooters?: boolean }): string;
  }

  export default class WordExtractor {
    extract(filePath: string | Buffer): Promise<ExtractedWordDocument>;
  }
}
