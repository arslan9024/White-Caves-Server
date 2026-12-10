/**
 * aiConversationLeadScoring.fp.ts
 * Pure FP lead-scoring & next-best-action extraction (budget, cluster, move-in date, landlord vs. tenant intent).
 * Standard: AEGIS V6.0 (AEG-042 < 350 lines, AEG-046 OOP/FP split).
 */

export type LeadIntentRole = 'LANDLORD' | 'TENANT' | 'BUYER' | 'UNKNOWN';
export type NextBestAction =
  | 'REQUEST_TITLE_DEED_AND_PHOTOS'
  | 'SCHEDULE_VIEWING'
  | 'SEND_RERA_VALUATION'
  | 'QUALIFY_BUDGET_AND_MOVE_IN'
  | 'ARCHIVE_DNC';

export interface LeadScoringExtraction {
  intentRole: LeadIntentRole;
  budgetAed: number | null;
  cluster: string | null;
  moveInDate: string | null;
  leadScore: number;
  nextBestAction: NextBestAction;
}

const KNOWN_CLUSTERS = [
  'Camelia',
  'Aster',
  'Coursetia',
  'Claret',
  'Zinnia',
  'Basswood',
  'Trixis',
  'Just Cavalli',
  'Albizia',
  'Amargo',
  'Avencia',
  'Janusia',
  'Juniper',
  'Mimosa',
  'Odora',
  'Pacifica',
  'Primrose',
  'Sanctnary',
  'Sycamore',
  'Vardon',
  'Victoria',
  'DAMAC Hills 2',
];

export function extractLeadScoringAndNextAction(
  text: string,
  askingRentAed: number | null,
  vacantDate: string | null,
  hasTitleDeedMedia: boolean
): LeadScoringExtraction {
  const lower = (text || '').toLowerCase();

  let intentRole: LeadIntentRole = 'UNKNOWN';
  if (/\b(my\s+villa|my\s+unit|i\s+own|landlord|owner|title\s+deed|rent\s+out|lease\s+out)\b/i.test(lower)) {
    intentRole = 'LANDLORD';
  } else if (/\b(looking\s+to\s+rent|want\s+to\s+rent|tenant|moving\s+in|budget\s+is|for\s+family)\b/i.test(lower)) {
    intentRole = 'TENANT';
  } else if (/\b(buy|purchase|cash\s+buyer|mortgage)\b/i.test(lower)) {
    intentRole = 'BUYER';
  }

  const matchedCluster =
    KNOWN_CLUSTERS.find((c) => lower.includes(c.toLowerCase())) || null;

  const budgetAed = askingRentAed;
  const moveInDate = vacantDate;

  let leadScore = 30;
  if (intentRole !== 'UNKNOWN') leadScore += 20;
  if (budgetAed !== null) leadScore += 20;
  if (matchedCluster !== null) leadScore += 15;
  if (moveInDate !== null) leadScore += 15;

  let nextBestAction: NextBestAction = 'QUALIFY_BUDGET_AND_MOVE_IN';
  if (intentRole === 'LANDLORD') {
    nextBestAction = hasTitleDeedMedia ? 'SEND_RERA_VALUATION' : 'REQUEST_TITLE_DEED_AND_PHOTOS';
  } else if (intentRole === 'TENANT' && budgetAed !== null && matchedCluster !== null) {
    nextBestAction = 'SCHEDULE_VIEWING';
  }

  return {
    intentRole,
    budgetAed,
    cluster: matchedCluster,
    moveInDate,
    leadScore: Math.min(100, leadScore),
    nextBestAction,
  };
}
