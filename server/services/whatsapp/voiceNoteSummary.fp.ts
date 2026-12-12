/**
 * Pure FP Voice-Note Transcript Summary & Preference Extractor (Point 15).
 * Extracts budget (AED) and bedroom count from EN/AR/UR/HI transcripts.
 */

export interface VoiceNoteExtraction {
  normalizedText: string;
  bedrooms: number | null;
  budgetAed: number | null;
}

export function extractVoiceNotePreferences(transcript: string): VoiceNoteExtraction {
  const normalizedText = transcript.trim().replace(/\s+/g, ' ');
  const bedroomMatch = normalizedText.match(/\b([1-6])\s*(?:br|bed|bedroom|bedrooms|غرف|غرفة|بيدروم)\b/i);
  const bedrooms = bedroomMatch ? Number(bedroomMatch[1]) : null;

  let budgetAed: number | null = null;
  const millionMatch = normalizedText.match(/\b(\d+(?:\.\d+)?)\s*(?:m|million|مليون)\b/i);
  const thousandMatch = normalizedText.match(/\b(\d+(?:\.\d+)?)\s*(?:k|thousand|ألف)\b/i);
  if (millionMatch) {
    budgetAed = Math.round(Number(millionMatch[1]) * 1_000_000);
  } else if (thousandMatch) {
    budgetAed = Math.round(Number(thousandMatch[1]) * 1_000);
  }

  return { normalizedText, bedrooms, budgetAed };
}
