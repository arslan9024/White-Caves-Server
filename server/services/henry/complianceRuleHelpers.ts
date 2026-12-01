// ─── Types ─────────────────────────────────────────────────────────────────

export type Severity = 'error' | 'warning' | 'info';
export type TemplateKey =
  | 'tenancy_contract'
  | 'booking_form'
  | 'addendum'
  | 'viewing_agreement'
  | 'key_handover'
  | 'offer_letter'
  | 'invoice'
  | 'salary_certificate'
  | 'gov_employee_booking';

export interface ComplianceRule {
  ruleId: string;
  templateKeys: TemplateKey[] | 'all'; // Which templates this rule applies to
  severity: Severity;
  title: string;
  message: string;
  uaeLawReference?: string; // e.g., "Law 26/2007 Art. 9"
  check: (data: Record<string, unknown>) => boolean; // Returns true = PASS
}

export interface ComplianceResult {
  ruleId: string;
  severity: Severity;
  title: string;
  message: string;
  passed: boolean;
  uaeLawReference?: string;
}

export interface ComplianceReport {
  templateKey: TemplateKey;
  passedCount: number;
  warningCount: number;
  errorCount: number;
  totalRules: number;
  isCompliant: boolean; // true if no errors
  results: ComplianceResult[];
  evaluatedAt: Date;
}

// ─── Helpers ────────────────────────────────────────────────────────────────
export function hasValue(data: Record<string, unknown>, key: string): boolean {
  const val = data[key];
  return val !== undefined && val !== null && String(val).trim() !== '';
}

export function isValidDate(data: Record<string, unknown>, key: string): boolean {
  const val = data[key];
  if (!val) return false;
  const d = new Date(String(val));
  return !isNaN(d.getTime());
}

export function isFutureDate(data: Record<string, unknown>, key: string): boolean {
  const val = data[key];
  if (!val) return false;
  const d = new Date(String(val));
  return !isNaN(d.getTime()) && d > new Date();
}

export function isPositiveNumber(data: Record<string, unknown>, key: string): boolean {
  const val = Number(data[key]);
  return !isNaN(val) && val > 0;
}

export function isPhoneNumber(data: Record<string, unknown>, key: string): boolean {
  const val = String(data[key] ?? '');
  return /^[\d\s\+\-\(\)]{7,20}$/.test(val);
}

// Emirates ID: 784-YYYY-XXXXXXX-D format
export function isValidEmiratesId(data: Record<string, unknown>, key: string): boolean {
  const val = String(data[key] ?? '');
  return /^784-\d{4}-\d{7}-\d$/.test(val);
}

