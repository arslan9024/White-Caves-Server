// server/services/whatsapp/akoyaLeadHygiene.fp.ts (Pure FP - AEG-046, <350 lines - AEG-042)

export interface RawAkoyaLeadRow {
  upid?: string;
  sdNumber?: string;
  ownerId?: string;
  ownerName?: string;
  cluster?: string;
  unitStatus?: string; // 'Vacant' | 'Looks Vacant' | 'Rented' | etc.
  leaseExpiringSoon?: boolean;
  phone?: string;
  email?: string;
}

export interface CleanAkoyaLead {
  upid: string;
  sdNumber: string;
  ownerId: string;
  ownerName: string;
  cluster: string;
  unitStatus: string;
  phoneE164: string | null;
  email: string | null;
  isPortfolioOwner: boolean;
  unitCount: number;
  tier: 'TIER_1' | 'TIER_2' | 'TIER_3';
  needsVerification: boolean;
}

export interface QuarantinedContact {
  upid: string;
  rawPhone?: string;
  rawEmail?: string;
  reason: string;
}

export interface AkoyaHygieneResult {
  cleanLeads: CleanAkoyaLead[];
  quarantined: QuarantinedContact[];
  dedupedCount: number;
}

const INVALID_PLACEHOLDERS = new Set(['0', '1', '.', '971', '-', 'na', 'n/a', 'none', 'null']);

export function normalizeAkoyaPhone(raw?: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed || INVALID_PLACEHOLDERS.has(trimmed.toLowerCase()) || trimmed.startsWith('-')) {
    return null;
  }
  let digits = trimmed.replace(/[|\s\-()]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits) || digits.length < 7) {
    return null;
  }
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('05') && digits.length === 10) {
    digits = '971' + digits.slice(1);
  }
  if (digits === '971' || digits.length < 9) {
    return null;
  }
  return `+${digits}`;
}

export type LeadPhoneRegion = 'UAE' | 'GCC' | 'SOUTH_ASIA' | 'EUROPE' | 'NORTH_AMERICA' | 'INTERNATIONAL';

export function classifyLeadPhone(phoneE164: string | null): {
  isUae: boolean;
  region: LeadPhoneRegion;
} {
  if (!phoneE164) return { isUae: false, region: 'INTERNATIONAL' };
  if (phoneE164.startsWith('+971')) return { isUae: true, region: 'UAE' };
  if (/^\+(966|965|974|973|968)/.test(phoneE164)) return { isUae: false, region: 'GCC' };
  if (/^\+(91|92|880|94)/.test(phoneE164)) return { isUae: false, region: 'SOUTH_ASIA' };
  if (/^\+(44|33|49|39|34|31|41)/.test(phoneE164)) return { isUae: false, region: 'EUROPE' };
  if (phoneE164.startsWith('+1')) return { isUae: false, region: 'NORTH_AMERICA' };
  return { isUae: false, region: 'INTERNATIONAL' };
}

export type LeadNameCulture =
  | 'ARABIC_MUSLIM'
  | 'SOUTH_ASIAN_MUSLIM'
  | 'INDIAN_HINDU'
  | 'ENGLISH_WESTERN'
  | 'UNKNOWN';

const ARABIC_MUSLIM_RE =
  /\b(mohammed|muhammad|ahmed|ali|omar|khalid|saeed|rashid|tariq|yusuf|hassan|hussein|fatima|aisha|mariam|noura|alzaabi|al\s*maktoum|al\s*nahyan|al\s*marri)\b/i;
const SOUTH_ASIAN_MUSLIM_RE =
  /\b(imran|salman|faisal|bilal|kamran|usman|rizwan|zainab|ayesha|sana|farhan|sheikh|qureshi|khan|malik)\b/i;
const INDIAN_HINDU_RE =
  /\b(raj|rahul|amit|priya|anjali|vikram|sanjay|deepak|rohit|neha|pooja|sharma|patel|gupta|verma|nair|iyer|singh|kumar|reddy)\b/i;
const ENGLISH_WESTERN_RE =
  /\b(john|james|david|michael|robert|william|sarah|emma|olivia|emily|smith|johnson|williams|brown|taylor|anderson)\b/i;

export function classifyLeadNameCulture(name?: string): LeadNameCulture {
  const text = String(name || '').trim();
  if (!text) return 'UNKNOWN';
  if (/[\u0600-\u06FF]/.test(text) || ARABIC_MUSLIM_RE.test(text)) return 'ARABIC_MUSLIM';
  if (SOUTH_ASIAN_MUSLIM_RE.test(text)) return 'SOUTH_ASIAN_MUSLIM';
  if (INDIAN_HINDU_RE.test(text)) return 'INDIAN_HINDU';
  if (ENGLISH_WESTERN_RE.test(text)) return 'ENGLISH_WESTERN';
  return 'UNKNOWN';
}

export function normalizeAkoyaEmail(raw?: string): string | null {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed || INVALID_PLACEHOLDERS.has(trimmed)) {
    return null;
  }
  const fixed = trimmed.replace(/@gmil\.com$/i, '@gmail.com').replace(/@yaho\.com$/i, '@yahoo.com');
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fixed) ? fixed : null;
}

export function runAkoyaLeadHygiene(rows: readonly RawAkoyaLeadRow[]): AkoyaHygieneResult {
  const quarantined: QuarantinedContact[] = [];
  const ownerUnitCounts = new Map<string, number>();

  for (const r of rows) {
    const ownerKey = (r.ownerId || r.ownerName || '').trim().toLowerCase();
    if (ownerKey) {
      ownerUnitCounts.set(ownerKey, (ownerUnitCounts.get(ownerKey) ?? 0) + 1);
    }
  }

  const seenCoOwners = new Set<string>();
  const cleanLeads: CleanAkoyaLead[] = [];
  let dedupedCount = 0;

  for (const r of rows) {
    const upid = String(r.upid || '').trim();
    const sdNumber = String(r.sdNumber || '').trim();
    const ownerId = String(r.ownerId || '').trim();
    const ownerName = String(r.ownerName || 'Unknown Owner').trim();
    const cluster = String(r.cluster || 'DAMAC Hills 2').trim();
    const unitStatus = String(r.unitStatus || 'Needs_Verification').trim();

    const phoneE164 = normalizeAkoyaPhone(r.phone);
    const email = normalizeAkoyaEmail(r.email);

    if (!phoneE164 && !email) {
      quarantined.push({
        upid,
        rawPhone: r.phone,
        rawEmail: r.email,
        reason: 'INVALID_PHONE_AND_EMAIL',
      });
      continue;
    }

    const dedupKey = `${upid || sdNumber}:${phoneE164 || ''}:${email || ''}`;
    if (seenCoOwners.has(dedupKey)) {
      dedupedCount += 1;
      continue;
    }
    seenCoOwners.add(dedupKey);

    const ownerKey = (ownerId || ownerName).toLowerCase();
    const unitCount = ownerUnitCounts.get(ownerKey) ?? 1;
    const isPortfolioOwner = unitCount >= 2;
    const isUaeMobile = Boolean(phoneE164 && phoneE164.startsWith('+971'));
    const isVacantOrExpiring =
      /vacant/i.test(unitStatus) || Boolean(r.leaseExpiringSoon);

    let tier: CleanAkoyaLead['tier'] = 'TIER_3';
    if (isUaeMobile && isVacantOrExpiring) {
      tier = 'TIER_1';
    } else if (isPortfolioOwner) {
      tier = 'TIER_2';
    }

    cleanLeads.push({
      upid,
      sdNumber,
      ownerId,
      ownerName,
      cluster,
      unitStatus,
      phoneE164,
      email,
      isPortfolioOwner,
      unitCount,
      tier,
      needsVerification: unitStatus === 'Needs_Verification',
    });
  }

  return { cleanLeads, quarantined, dedupedCount };
}
