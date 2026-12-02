import logger from './logger.js';

export const DEFAULT_RSS_THRESHOLD_MB = 1024;

export function checkRssMemoryWatchdog(
  rssBytes: number = process.memoryUsage().rss,
  thresholdMb: number = DEFAULT_RSS_THRESHOLD_MB,
): { rssMb: number; exceeded: boolean } {
  const rssMb = Math.round(rssBytes / 1024 / 1024);
  const exceeded = rssMb > thresholdMb;
  if (exceeded) {
    logger.warn(`[MemoryWatchdog] High RSS memory usage detected: ${rssMb}MB > ${thresholdMb}MB`);
  }
  return { rssMb, exceeded };
}
