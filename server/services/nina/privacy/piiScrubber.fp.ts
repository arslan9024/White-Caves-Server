/**
 * piiScrubber.fp.ts
 * White Caves Real Estate LLC — AI Nina Automated PII Scrubber (AEG-042)
 *
 * Strips sensitive identifiers (Emirates IDs, phone numbers, emails,
 * exact unit/door/plot numbers) while preserving deal structure and cluster names.
 */

import { PII_PATTERNS } from './privacyTraining.constants.js';

export interface ScrubResult {
  scrubbedText: string;
  redactionCount: number;
  redactedCategories: string[];
}

/**
 * Pure FP scrubber: redacts PII before feeding conversations into Nina's
 * continuous learning pipeline.
 */
export function scrubPiiForTraining(text: string): ScrubResult {
  let scrubbedText = text;
  let redactionCount = 0;
  const redactedCategories: string[] = [];

  const applyRedaction = (pattern: RegExp, token: string, category: string) => {
    const matches = scrubbedText.match(pattern);
    if (matches && matches.length > 0) {
      redactionCount += matches.length;
      redactedCategories.push(category);
      scrubbedText = scrubbedText.replace(pattern, token);
    }
  };

  applyRedaction(PII_PATTERNS.EMIRATES_ID, '[REDACTED_EMIRATES_ID]', 'EMIRATES_ID');
  applyRedaction(PII_PATTERNS.UAE_PHONE, '[REDACTED_PHONE]', 'UAE_PHONE');
  applyRedaction(PII_PATTERNS.EMAIL, '[REDACTED_EMAIL]', 'EMAIL');
  applyRedaction(PII_PATTERNS.UNIT_OR_PLOT, '[REDACTED_UNIT_OR_PLOT]', 'UNIT_OR_PLOT');

  return {
    scrubbedText,
    redactionCount,
    redactedCategories,
  };
}
