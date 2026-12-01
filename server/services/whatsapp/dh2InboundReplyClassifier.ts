/**
 * dh2InboundReplyClassifier.ts
 * White Caves Real Estate LLC — DAMAC Hills 2 Inbound Reply Auto-Classifier
 *
 * Categorizes incoming landlord replies to Part 1 outreach:
 * 1. AVAILABLE_RENT: Landlord indicates property is available for rent / lease
 * 2. AVAILABLE_SALE: Landlord indicates property is available for sale / sell
 * 3. TENANTED: Property is currently occupied / tenanted / rented out
 * 4. IDENTITY_QUERY: Landlord asks "Who is this?" / "Who are you?" / "من انت"
 * 5. DND_OPT_OUT: Unsubscribe / stop / not interested / wrong number
 * 6. GENERAL_QUERY: Needs further clarification or inquiry
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export type InboundReplyCategory =
  | 'AVAILABLE_RENT'
  | 'AVAILABLE_SALE'
  | 'TENANTED'
  | 'IDENTITY_QUERY'
  | 'DND_OPT_OUT'
  | 'GENERAL_QUERY';

export interface ClassifiedInboundReply {
  category: InboundReplyCategory;
  confidence: number;
  extractedRentAed?: number;
  extractedPriceAed?: number;
  autoReplyText?: string;
  actionRequired: 'ESCALATE_MASTER_CLOSER' | 'SEND_IDENTITY_INTRO' | 'SUPPRESS_DND' | 'UPDATE_STATUS' | 'REVIEW';
  reason: string;
}

// 1. Identity Query Patterns ("Who is this?", "Who are you?", Arabic equivalents)
const IDENTITY_QUERY_REGEX =
  /\b(who\s*(?:is\s*this|are\s*you|dis|r\s*u|this)|who\'s\s*this|whose\s*number|whom\s*am\s*i\s*speaking|may\s*i\s*know\s*who|how\s*did\s*you\s*get\s*my\s*number|from\s*where\s*you\s*got\s*my\s*number|where\s*did\s*you\s*get\s*my\s*number)\b|من\s*(?:أنت|انت|معي|حضرتك|معنا)|مين\s*معي|من\s*وين\s*جبت\s*رقمي/i;

// 2. DND / Opt-out Patterns
const DND_REGEX =
  /\b(stop|unsubscribe|remove\s*me|do\s*not\s*contact|don\'?t\s*contact|dont\s*contact|wrong\s*number|not\s*interested|leave\s*me\s*alone|block|report)\b|توقف|إلغاء\s*الاشتراك|الرقم\s*غلط|غير\s*مهتم/i;

// 3. Tenanted / Already Rented Patterns
const TENANTED_REGEX =
  /\b(already\s*rented|rented\s*out|currently\s*rented|tenanted|occupied|has\s*tenant|tenant\s*inside|leased|renewed|under\s*lease)\b|مؤجرة\s*حاليا|مؤجر|ساكن\s*فيها\s*مستأجر|تم\s*التأجير/i;

// 4. Available for Sale Patterns
const SALE_REGEX =
  /\b(for\s*sale|available\s*for\s*sale|want\s*to\s*sell|selling|open\s*for\s*sale|can\s*sell|sell\s*it|ready\s*to\s*sell|looking\s*to\s*sell)\b|للبيع|أريد\s*أبيع|ابيع|معروضة\s*للبيع/i;

// 5. Available for Rent Patterns
const RENT_REGEX =
  /\b(for\s*rent|available\s*for\s*rent|available|vacant|ready\s*to\s*move|ready\s*for\s*rent|open\s*for\s*rent|can\s*rent|rent\s*it|looking\s*for\s*tenant|need\s*tenant|yes\s*(?:it\s*is)?|yes\s*available)\b|للإيجار|للايجار|فاضية|شاغرة|جاهزة\s*للإيجار|نعم\s*متاحة|متاحة\s*للإيجار/i;

// Locked Identity Response Directive
export const LOCKED_IDENTITY_REPLY =
  "I am Linda, assisting Mr. Arslan Malik with property leasing and acquisitions across DAMAC Hills 2.";

export function classifyInboundLandlordReply(message: string): ClassifiedInboundReply {
  const text = String(message || '').trim();
  if (!text) {
    return {
      category: 'GENERAL_QUERY',
      confidence: 0.1,
      actionRequired: 'REVIEW',
      reason: 'Empty message received',
    };
  }

  // Check 1: Identity Query (Strict Priority: owner asks who we are)
  if (IDENTITY_QUERY_REGEX.test(text)) {
    return {
      category: 'IDENTITY_QUERY',
      confidence: 0.95,
      /* autoReplyText: LOCKED_IDENTITY_REPLY disabled by MD request */
      actionRequired: 'SEND_IDENTITY_INTRO',
      autoReplyText: LOCKED_IDENTITY_REPLY,
      reason: 'Landlord requested sender identity',
    };
  }

  // Check 2: DND / Unsubscribe / Opt-out
  if (DND_REGEX.test(text)) {
    return {
      category: 'DND_OPT_OUT',
      confidence: 0.98,
      actionRequired: 'SUPPRESS_DND',
      reason: 'Landlord requested DND or indicated wrong number',
    };
  }

  // Check 3: Tenanted / Occupied
  if (TENANTED_REGEX.test(text)) {
    return {
      category: 'TENANTED',
      confidence: 0.92,
      actionRequired: 'UPDATE_STATUS',
      reason: 'Landlord confirmed property is tenanted/rented out',
    };
  }

  // Check 4: Available for Sale
  if (SALE_REGEX.test(text)) {
    const kMatch = text.match(/\b(\d{2,3}(?:\.\d+)?)\s*k\b/i);
    const mMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:m|million)\b/i);
    let price: number | undefined;
    if (mMatch) {
      price = Math.round(Number(mMatch[1]) * 1_000_000);
    } else if (kMatch) {
      price = Math.round(Number(kMatch[1]) * 1_000);
    }

    return {
      category: 'AVAILABLE_SALE',
      confidence: 0.94,
      extractedPriceAed: price,
      actionRequired: 'ESCALATE_MASTER_CLOSER',
      reason: 'Landlord confirmed property available for sale',
    };
  }

  // Check 5: Available for Rent
  if (RENT_REGEX.test(text)) {
    const kMatch = text.match(/\b(\d{2,3}(?:\.\d+)?)\s*k\b/i);
    const fullMatch = text.match(/\b([4-9]\d{4}|[1-4]\d{5})\b/);
    let rent: number | undefined;
    if (kMatch) {
      rent = Math.round(Number(kMatch[1]) * 1_000);
    } else if (fullMatch) {
      rent = Number(fullMatch[1]);
    }

    return {
      category: 'AVAILABLE_RENT',
      confidence: 0.95,
      extractedRentAed: rent,
      actionRequired: 'ESCALATE_MASTER_CLOSER',
      reason: 'Landlord confirmed property available for rent',
    };
  }

  // Check for Rent price amount mentioned directly (e.g. "asking 95k")
  const kRentMatch = text.match(/\b(\d{2,3}(?:\.\d+)?)\s*k\b/i);
  if (kRentMatch && Number(kRentMatch[1]) < 300) {
    return {
      category: 'AVAILABLE_RENT',
      confidence: 0.88,
      extractedRentAed: Math.round(Number(kRentMatch[1]) * 1_000),
      actionRequired: 'ESCALATE_MASTER_CLOSER',
      reason: 'Landlord stated rental asking price',
    };
  }

  return {
    category: 'GENERAL_QUERY',
    confidence: 0.5,
    actionRequired: 'REVIEW',
    reason: 'Inbound message requires human or LLM triage',
  };
}
