/**
 * offerLetterTemplate.fp.ts — Pure FP Branded Offer Letter Renderer & Sanitizer (AEG-046)
 *
 * Injects dynamic White Caves Real Estate LLC company branding, substitutes
 * {$applicant_full_name} / {$job_position} / [$company_name] placeholders,
 * strips/blocks forbidden third-party brokerage names, and outputs structured
 * HTML (for live preview / email) and plain text.
 */

import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
import type { CommissionSlabTier } from '../../../shared/contracts/commissionSlab.fp.js';
import { FORBIDDEN_THIRD_PARTY_BRANDS } from './jobOffer.constants.js';
import type { JobOfferPayload } from './jobOffer.types.js';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function containsForbiddenThirdPartyBrand(text: string): boolean {
  const lower = text.toLowerCase();
  return FORBIDDEN_THIRD_PARTY_BRANDS.some((brand) => lower.includes(brand.toLowerCase()));
}

export function stripForbiddenBrands(
  text: string,
  replacement: string = COMPANY_CONFIG.NAME
): string {
  let cleaned = text;
  for (const brand of FORBIDDEN_THIRD_PARTY_BRANDS) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(escaped, 'gi'), replacement);
  }
  return cleaned;
}

export function renderOfferLetterPlaceholders(
  template: string,
  vars: Record<string, string>,
  escapeValues = true
): string {
  let output = stripForbiddenBrands(template, vars.company_name || COMPANY_CONFIG.NAME);
  for (const [key, value] of Object.entries(vars)) {
    const safeVal = escapeValues ? escapeHtml(value) : value;
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    output = output
      .replace(new RegExp(`\\{\\$${escapedKey}\\}`, 'g'), safeVal)
      .replace(new RegExp(`\\[\\$${escapedKey}\\]`, 'g'), safeVal);
  }
  return output;
}

export function hasUnresolvedPlaceholders(text: string): boolean {
  return /\{\$[a-zA-Z0-9_]+\}|\[\$[a-zA-Z0-9_]+\]/.test(text);
}

const formatAed = (amount: number): string =>
  `AED ${Math.round(amount).toLocaleString('en-US')}`;

export function formatSlabRange(tier: CommissionSlabTier): string {
  if (tier.maxAed === null) {
    return `${formatAed(tier.minAed)} & onwards`;
  }
  return `${formatAed(tier.minAed)} – ${formatAed(tier.maxAed)}`;
}

export function renderOfferLetterHtml(offer: JobOfferPayload): string {
  const companyName = stripForbiddenBrands(offer.companyName || COMPANY_CONFIG.NAME);
  const officeLocation = stripForbiddenBrands(
    offer.officeLocation || COMPANY_CONFIG.OFFICE_ADDRESS
  );
  const applicantName = stripForbiddenBrands(offer.applicantFullName);
  const positionTitle = stripForbiddenBrands(offer.positionTitle);
  const jobRole = stripForbiddenBrands(offer.jobRole);
  const joiningDate = offer.proposedJoiningDate;
  const modeLabel =
    offer.commissionMode === 'PROGRESSIVE'
      ? 'Progressive (marginal per bracket)'
      : 'Flat bracket (applied to total GCI)';

  const slabRows = offer.commissionSlabs
    .map(
      (tier) =>
        `<tr><td>${escapeHtml(formatSlabRange(tier))}</td><td class="num">${tier.agentSharePercent}%</td><td class="num">${100 - tier.agentSharePercent}%</td></tr>`
    )
    .join('');

  const supportItems = [
    offer.workSupport.secondaryPortals.length > 0
      ? `Secondary Portals: ${offer.workSupport.secondaryPortals.join(', ')}`
      : null,
    offer.workSupport.offplanMarketing.length > 0
      ? `Off-Plan Marketing: ${offer.workSupport.offplanMarketing.join(', ')}`
      : null,
    offer.workSupport.companySimProvided ? 'Company SIM Card Provided' : null,
    offer.workSupport.workPermitSponsored ? 'MOHRE Work Permit Sponsored' : null,
    offer.workSupport.brokerCardSponsored ? 'RERA Broker Card (BRN) Sponsored' : null,
  ].filter((x): x is string => Boolean(x));

  const supportHtml = supportItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const rewardsHtml = offer.postProbationRewards
    .map((r) => `<li>${escapeHtml(stripForbiddenBrands(r))}</li>`)
    .join('');
  const criteriaHtml = offer.reviewCriteria.map((c) => escapeHtml(c)).join(', ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Employment Offer Letter — ${escapeHtml(applicantName)}</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0F172A; background: #FFFFFF; margin: 0; padding: 32px; line-height: 1.55; }
  .letterhead { border-bottom: 3px solid #EF4444; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
  .brand { font-size: 20px; font-weight: 700; color: #0F172A; }
  .brand span { color: #EF4444; }
  .meta { font-size: 12px; color: #475569; text-align: right; }
  h1 { font-size: 18px; margin: 0 0 16px; color: #0F172A; text-transform: uppercase; letter-spacing: 0.04em; }
  h2 { font-size: 14px; margin: 20px 0 8px; color: #EF4444; text-transform: uppercase; letter-spacing: 0.03em; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 13px; }
  th, td { border: 1px solid #E2E8F0; padding: 8px 10px; text-align: left; }
  th { background: #F8FAFC; color: #0F172A; font-weight: 600; }
  td.num, th.num { text-align: right; }
  ul { margin: 6px 0 12px 20px; padding: 0; }
  .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 36px; }
  .sig-box { border-top: 1px solid #94A3B8; padding-top: 8px; font-size: 12px; color: #475569; }
</style>
</head>
<body>
  <div class="letterhead">
    <div class="brand"><span>WHITE CAVES</span> REAL ESTATE LLC</div>
    <div class="meta">
      <div>${escapeHtml(officeLocation)}</div>
      <div>RERA ORN: ${escapeHtml(COMPANY_CONFIG.RERA_ORN)} | DET License: ${escapeHtml(COMPANY_CONFIG.DET_LICENSE)}</div>
    </div>
  </div>
  <h1>Conditional Employment Offer Letter</h1>
  <p>Dear <strong>${escapeHtml(applicantName)}</strong>,</p>
  <p>Following your interview and evaluation, <strong>${escapeHtml(companyName)}</strong> is pleased to offer you the position of <strong>${escapeHtml(positionTitle)}</strong> (${escapeHtml(jobRole)}), based in ${escapeHtml(offer.workLocation)}, with a proposed joining date of <strong>${escapeHtml(joiningDate)}</strong>.</p>
  <h2>1. Remuneration &amp; Commission Structure</h2>
  <p>Model: <strong>${escapeHtml(offer.remunerationModel.replace(/_/g, ' '))}</strong>${offer.basicSalaryAed ? ` (Basic: ${escapeHtml(formatAed(offer.basicSalaryAed))} / month)` : ''}. Slab Mode: <strong>${escapeHtml(modeLabel)}</strong>.</p>
  <table>
    <thead><tr><th>Gross Commission Income (GCI)</th><th class="num">Agent Share</th><th class="num">Company Share</th></tr></thead>
    <tbody>${slabRows}</tbody>
  </table>
  <h2>2. Work Support Package</h2>
  <ul>${supportHtml}</ul>
  <h2>3. Probation, Sponsorship Review &amp; Leave</h2>
  <ul>
    <li><strong>Probation Check-In:</strong> ${offer.probationMonths} months from joining date (UAE Labour Law maximum).</li>
    <li><strong>Sponsorship Review:</strong> ${offer.sponsorshipReviewMonths} months from joining date for post-review rewards (${rewardsHtml ? 'listed below' : 'per company policy'}). Candidates must hold at least 12 months of valid residency visa coverage at joining unless approved by Executive Management.</li>
    <li><strong>Annual Leave:</strong> ${offer.annualLeaveRule.daysAfter6Months} days after 6 months; ${offer.annualLeaveRule.daysAfter1Year} days after 1 year.</li>
    <li><strong>Evaluation Criteria:</strong> ${criteriaHtml}.</li>
  </ul>
  ${rewardsHtml ? `<ul>${rewardsHtml}</ul>` : ''}
  <h2>4. Working Schedule</h2>
  <p>${escapeHtml(offer.workingSchedule.weekdays)} | ${escapeHtml(offer.workingSchedule.saturday)} | Holiday: ${escapeHtml(offer.workingSchedule.holiday)}${offer.workingSchedule.flexibleForAgents ? ' (Flexible for field agents)' : ''}.</p>
  ${offer.customNotes ? `<h2>5. Additional Notes</h2><p>${escapeHtml(stripForbiddenBrands(offer.customNotes))}</p>` : ''}
  <p>Please confirm your acceptance to initiate your formal Appointment Letter and MOHRE Labour Contract.</p>
  <div class="sig-grid">
    <div class="sig-box"><strong>For ${escapeHtml(companyName)}</strong><br/>Human Resources &amp; Recruiting (Floor 3)</div>
    <div class="sig-box"><strong>Accepted &amp; Agreed By</strong><br/>${escapeHtml(applicantName)} &nbsp;|&nbsp; Date: ____________</div>
  </div>
</body>
</html>`;
}

export function renderOfferLetterText(offer: JobOfferPayload): string {
  const companyName = stripForbiddenBrands(offer.companyName || COMPANY_CONFIG.NAME);
  const officeLocation = stripForbiddenBrands(
    offer.officeLocation || COMPANY_CONFIG.OFFICE_ADDRESS
  );
  const applicantName = stripForbiddenBrands(offer.applicantFullName);
  const positionTitle = stripForbiddenBrands(offer.positionTitle);

  const slabLines = offer.commissionSlabs
    .map((t) => `  - ${formatSlabRange(t)}: ${t.agentSharePercent}% Agent / ${100 - t.agentSharePercent}% Company`)
    .join('\n');

  return [
    `${companyName.toUpperCase()} — EMPLOYMENT OFFER LETTER`,
    `${officeLocation} | RERA ORN: ${COMPANY_CONFIG.RERA_ORN}`,
    '',
    `Dear ${applicantName},`,
    '',
    `We are pleased to offer you the position of ${positionTitle} (${offer.jobRole}) in ${offer.workLocation}.`,
    `Proposed Joining Date: ${offer.proposedJoiningDate}`,
    '',
    `Commission Slabs (${offer.commissionMode}):`,
    slabLines,
    '',
    `Probation Check-In: ${offer.probationMonths} months`,
    `Visa & Medical Sponsorship Review: ${offer.sponsorshipReviewMonths} months`,
    `Annual Leave: ${offer.annualLeaveRule.daysAfter6Months} days after 6 months / ${offer.annualLeaveRule.daysAfter1Year} days after 1 year`,
    `Schedule: ${offer.workingSchedule.weekdays} | ${offer.workingSchedule.saturday} | Off: ${offer.workingSchedule.holiday}`,
    '',
    'Please reply to confirm acceptance so HR can issue your formal Appointment Letter & MOHRE Labour Contract.',
  ].join('\n');
}
