/**
 * ============================================================================
 * SOCIAL POST GUARD — PURE FP POLICY (AEG-043-P & RERA COMPLIANCE)
 * ============================================================================
 * 1. Blocks outbound posts/scripts containing private unit/plot/DEWA/owner
 *    contacts or agency/company branding details (retains community/cluster).
 * 2. Enforces RERA Trakheesi permit + Form A SIGNED lock for property-linked
 *    posts before scheduling or publishing.
 * 3. Generates deterministic utm_campaign tags for WhatsApp Linda attribution.
 */

import type {
  SocialGuardResult,
  SocialGuardViolation,
  SocialPlatform,
  SocialPostFormat,
  VideoScriptDTO,
} from '../../../shared/contracts/socialMarketing.contracts.js';

export interface SocialPostValidationInput {
  readonly caption: string;
  readonly videoScript?: VideoScriptDTO | null;
  readonly propertyId?: string | null;
  readonly trakheesiPermitNo?: string | null;
  readonly formAStatus?: string | null;
  readonly targetStatus?: 'DRAFT' | 'PENDING_APPROVAL' | 'SCHEDULED' | 'PUBLISHED';
}

const PRIVATE_FIELD_PATTERNS: readonly { readonly label: string; readonly regex: RegExp }[] = [
  { label: 'doorNumber', regex: /\b(door\s*(no|number|#)?\s*[:#-]?\s*[a-z0-9-]+|villa\s*#?\s*\d{2,4})\b/i },
  { label: 'plotNumber', regex: /\b(plot\s*(no|number|#)?\s*[:#-]?\s*[a-z0-9-]+)\b/i },
  { label: 'sdNumber', regex: /\b(sd\s*(no|number|#)?\s*[:#-]?\s*[a-z0-9-]+)\b/i },
  { label: 'municipalityNo', regex: /\b(municipality\s*(no|number|#)?\s*[:#-]?\s*[a-z0-9-]+)\b/i },
  { label: 'dewaPremiseNo', regex: /\b(dewa\s*(premise)?\s*(no|number|#)?\s*[:#-]?\s*\d{6,12})\b/i },
];

const OWNER_CONTACT_PATTERNS: readonly RegExp[] = [
  /\b(\+?971|00971|05\d)[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{4}\b/i,
  /\bowner\s*(phone|mobile|email|contact)\b/i,
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
];

const AGENCY_BRANDING_PATTERNS: readonly RegExp[] = [
  /\bwhite\s*caves\b/i,
  /\bwhitecaves\b/i,
  /\born\s*[:#-]?\s*\d{4,6}\b/i,
  /\bbrn\s*[:#-]?\s*\d{4,6}\b/i,
];

function collectTextViolations(
  text: string,
  field: 'caption' | 'videoScript'
): SocialGuardViolation[] {
  const violations: SocialGuardViolation[] = [];
  if (!text.trim()) return violations;

  for (const { label, regex } of PRIVATE_FIELD_PATTERNS) {
    const match = text.match(regex);
    if (match) {
      violations.push({
        code: 'AEG_043_P_PRIVATE_FIELD',
        field,
        message: `Blocked ${label} in ${field} per AEG-043-P outbound privacy filter.`,
        matchedTerm: match[0],
      });
    }
  }

  for (const regex of OWNER_CONTACT_PATTERNS) {
    const match = text.match(regex);
    if (match) {
      violations.push({
        code: 'AEG_043_P_OWNER_CONTACT',
        field,
        message: `Blocked direct contact/email in ${field} per AEG-043-P.`,
        matchedTerm: match[0],
      });
    }
  }

  for (const regex of AGENCY_BRANDING_PATTERNS) {
    const match = text.match(regex);
    if (match) {
      violations.push({
        code: 'AEG_043_P_AGENCY_BRANDING',
        field,
        message: `Blocked agency/brokerage branding in ${field} per AEG-043-P.`,
        matchedTerm: match[0],
      });
    }
  }

  return violations;
}

export function flattenVideoScriptText(script: VideoScriptDTO | null | undefined): string {
  if (!script) return '';
  const segmentText = script.segments
    .map((s) => `${s.visualCue} ${s.voiceover} ${s.onScreenText}`)
    .join(' ');
  return `${(script as { title?: string }).title ?? script.hook ?? ''} ${segmentText} ${script.hashtags.join(' ')}`;
}

export function validateSocialPostGuard(
  input: SocialPostValidationInput
): SocialGuardResult {
  const violations: SocialGuardViolation[] = [
    ...collectTextViolations(input.caption, 'caption'),
    ...collectTextViolations(flattenVideoScriptText(input.videoScript), 'videoScript'),
  ];

  const requiresReraLock =
    Boolean(input.propertyId) &&
    (input.targetStatus === 'SCHEDULED' || input.targetStatus === 'PUBLISHED');

  if (requiresReraLock) {
    if (!input.trakheesiPermitNo || !input.trakheesiPermitNo.trim()) {
      violations.push({
        code: 'RERA_TRAKHEESI_MISSING',
        field: 'trakheesiPermitNo',
        message: 'Active Trakheesi permit number is required to schedule or publish property-linked posts.',
      });
    }
    if (input.formAStatus !== 'SIGNED') {
      violations.push({
        code: 'RERA_FORM_A_UNSIGNED',
        field: 'formAStatus',
        message: 'RERA Form A must be SIGNED before scheduling or publishing property-linked posts.',
      });
    }
  }

  return {
    ok: violations.length === 0,
    status: violations.length === 0 ? 'VALID' : 'BLOCKED',
    violations,
    sanitizedCaption: input.caption.trim(),
  };
}

export const evaluateSocialPostGuard = validateSocialPostGuard;

export function buildDeterministicUtmCampaign(params: {
  readonly platform: SocialPlatform;
  readonly format: SocialPostFormat;
  readonly cluster?: string;
  readonly seed: string;
}): string {
  const cleanCluster = (params.cluster ?? 'dh2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const cleanSeed = params.seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 10);
  return `wc_${params.platform.toLowerCase()}_${params.format.toLowerCase()}_${cleanCluster}_${cleanSeed || 'post'}`;
}
