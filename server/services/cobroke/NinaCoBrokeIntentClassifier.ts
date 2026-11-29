import type {
  DealType,
  Direction,
  CounterpartyRole,
  CoBrokeCaseCode,
  ClassifiedCoBrokeIntent,
} from './coBrokeTypes';

/**
 * Pure FP Intent Parser & Rule Table
 */
export function parseIntentFromMessage(rawText: string): ClassifiedCoBrokeIntent {
  const text = (rawText || '').trim().toLowerCase();
  const keywords: string[] = [];

  // 1. Detect Deal Type (LEASING vs. SALE)
  const hasSaleWords = /\b(buy|buyer|sale|selling|purchase|investor|seller|cash buyer)\b/i.test(text);
  const hasLeaseWords = /\b(rent|rental|lease|leasing|cheque|cheques|tenant|ejari|landlord)\b/i.test(text);
  const isSale = hasSaleWords && !hasLeaseWords;
  const dealType: DealType = isSale ? 'SALE' : (hasSaleWords && /\b(seller|buyer)\b/i.test(text) ? 'SALE' : 'LEASING');
  const isLease = dealType === 'LEASING';
  keywords.push(dealType);

  // 2. Detect Direction & Counterparty Role
  // ASKING vs PROVIDING
  // "Do you have 3BR", "looking for", "need 3bed", "client looking" -> ASKING
  // "I have direct", "available with me", "my landlord", "my seller", "exclusive unit" -> PROVIDING
  const hasAskingWords = /\b(looking for|have any|do you have|need|client needs|seeking|any unit|any available|req|required)\b/i.test(
    text
  );
  const hasProvidingWords = /\b(i have|with me|direct unit|available unit|my unit|exclusive|listing available|keys with me)\b/i.test(
    text
  );

  let direction: Direction = 'ASKING';
  if (hasProvidingWords && !hasAskingWords) {
    direction = 'PROVIDING';
  } else if (hasAskingWords) {
    direction = 'ASKING';
  } else {
    // Default fallback based on phrasing
    direction = /\b(have|got)\b/i.test(text) && !/\b(do you)\b/i.test(text) ? 'PROVIDING' : 'ASKING';
  }
  keywords.push(direction);

  // Counterparty Role
  let counterpartyRole: CounterpartyRole = isLease ? 'TENANT' : 'BUYER';

  if (isLease) {
    if (/\b(landlord|owner|lessor)\b/i.test(text)) {
      counterpartyRole = 'LANDLORD';
    } else {
      counterpartyRole = 'TENANT';
    }
  } else {
    if (/\b(seller|vendor|owner)\b/i.test(text)) {
      counterpartyRole = 'SELLER';
    } else {
      counterpartyRole = 'BUYER';
    }
  }
  keywords.push(counterpartyRole);

  // 3. Map to 8 Canonical Cases
  let caseCode: CoBrokeCaseCode;
  if (dealType === 'LEASING') {
    if (direction === 'ASKING') {
      caseCode =
        counterpartyRole === 'TENANT'
          ? 'CASE_1_LEASING_ASKING_TENANT'
          : 'CASE_3_LEASING_ASKING_LANDLORD';
    } else {
      caseCode =
        counterpartyRole === 'LANDLORD'
          ? 'CASE_2_LEASING_PROVIDING_LANDLORD'
          : 'CASE_4_LEASING_PROVIDING_TENANT';
    }
  } else {
    if (direction === 'ASKING') {
      caseCode =
        counterpartyRole === 'BUYER'
          ? 'CASE_5_SALE_ASKING_BUYER'
          : 'CASE_7_SALE_ASKING_SELLER';
    } else {
      caseCode =
        counterpartyRole === 'SELLER'
          ? 'CASE_6_SALE_PROVIDING_SELLER'
          : 'CASE_8_SALE_PROVIDING_BUYER';
    }
  }

  // 4. Extract Attributes (bedrooms, budget, community)
  let bedrooms: number | undefined;
  const brMatch = text.match(/(\d+)\s*(?:bed|br|bhk|bedroom)/i);
  if (brMatch) bedrooms = parseInt(brMatch[1], 10);

  let budgetOrPriceAed: number | undefined;
  const budgetMatch = text.match(/(?:budget|price|rent|for|at)?\s*(\d{2,3}(?:,\d{3})+|\d{2,4}\s*k|\d{6,8})\s*(?:aed|k|dhs)?/i);
  if (budgetMatch) {
    let rawNum = budgetMatch[1].replace(/,/g, '').toLowerCase();
    if (rawNum.endsWith('k')) {
      budgetOrPriceAed = parseFloat(rawNum) * 1000;
    } else {
      budgetOrPriceAed = parseFloat(rawNum);
    }
  }

  // Community check (Default to DAMAC Hills 2)
  let community = 'DAMAC Hills 2';
  if (/\b(damac hills 2|dh2|akoya oxygen|akoya)\b/i.test(text)) {
    community = 'DAMAC Hills 2';
  }

  // Cheques count check
  let chequesCount: number | undefined;
  const chqMatch = text.match(/(\d+)\s*(?:cheque|cheques|chq|chqs)/i);
  if (chqMatch) chequesCount = parseInt(chqMatch[1], 10);

  return {
    dealType,
    direction,
    counterpartyRole,
    caseCode,
    confidence: 0.95,
    community,
    bedrooms,
    budgetOrPriceAed,
    chequesCount,
    rawMessage: rawText,
    extractedKeywords: keywords,
  };
}

/**
 * NinaCoBrokeIntentClassifier - Hybrid OOP Orchestrator
 */
export class NinaCoBrokeIntentClassifier {
  public classify(rawMessage: string): ClassifiedCoBrokeIntent {
    return parseIntentFromMessage(rawMessage);
  }
}

export const ninaCoBrokeClassifier = new NinaCoBrokeIntentClassifier();
