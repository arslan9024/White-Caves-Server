/**
 * offerPdf.service.ts — OOP Branded Offer Letter PDF Generator (AEG-042 / AEG-046)
 *
 * Uses PDFKit + DejaVuSans font to render a clean, minimalist White Caves Real Estate LLC
 * letterhead PDF (Red #EF4444, Slate #0F172A, Pure White #FFFFFF).
 */

import PDFKitDocument from 'pdfkit';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
import type { JobOfferPayload } from './jobOffer.types.js';
import { formatSlabRange, stripForbiddenBrands } from './offerLetterTemplate.fp.js';

const FONT_PATH = fileURLToPath(new URL('../../assets/fonts/DejaVuSans.ttf', import.meta.url));
const BRAND_RED = '#EF4444';
const BRAND_SLATE = '#0F172A';
const MUTED_SLATE = '#475569';
const BORDER_LIGHT = '#E2E8F0';

export class OfferPdfService {
  public async generateOfferPdf(offer: JobOfferPayload): Promise<Buffer> {
    const doc = new PDFKitDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];

    const completed = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    try {
      if (fs.existsSync(FONT_PATH)) {
        doc.font(FONT_PATH);
      }

      const companyName = stripForbiddenBrands(offer.companyName || COMPANY_CONFIG.NAME);
      const officeAddress = stripForbiddenBrands(
        offer.officeLocation || COMPANY_CONFIG.OFFICE_ADDRESS
      );
      const applicantName = stripForbiddenBrands(offer.applicantFullName);
      const positionTitle = stripForbiddenBrands(offer.positionTitle);

      // Header bar
      doc.fillColor(BRAND_RED).fontSize(18).text(companyName.toUpperCase());
      doc
        .fillColor(MUTED_SLATE)
        .fontSize(9)
        .text(`${officeAddress}  |  RERA ORN: ${COMPANY_CONFIG.RERA_ORN}  |  DET: ${COMPANY_CONFIG.DET_LICENSE}`);

      doc
        .moveTo(48, doc.y + 8)
        .lineTo(547, doc.y + 8)
        .lineWidth(2)
        .strokeColor(BRAND_RED)
        .stroke();

      doc.moveDown(1.4);
      doc.fillColor(BRAND_SLATE).fontSize(14).text('CONDITIONAL EMPLOYMENT OFFER LETTER');
      doc.moveDown(0.6);

      doc.fontSize(10).fillColor(BRAND_SLATE);
      doc.text(`Offer Reference: ${offer.offerCode || 'DRAFT'}   |   Proposed Joining Date: ${offer.proposedJoiningDate}`);
      doc.moveDown(0.6);

      doc.text(`Dear ${applicantName},`);
      doc.moveDown(0.4);
      doc.text(
        `Following your interview and evaluation, ${companyName} is pleased to offer you the position of ${positionTitle} (${offer.jobRole}), based in ${offer.workLocation} (${offer.hiringDepartmentCode} / ${offer.hiringDivisionCode}).`
      );

      // Section 1: Commission Slabs
      doc.moveDown(0.9);
      doc.fillColor(BRAND_RED).fontSize(11).text('1. REMUNERATION & COMMISSION STRUCTURE');
      doc.moveDown(0.3);
      doc
        .fillColor(BRAND_SLATE)
        .fontSize(9.5)
        .text(
          `Model: ${offer.remunerationModel.replace(/_/g, ' ')}${offer.basicSalaryAed ? ` (Basic: AED ${offer.basicSalaryAed.toLocaleString('en-US')}/mo)` : ''}  |  Calculation Mode: ${offer.commissionMode}`
        );
      doc.moveDown(0.4);

      for (const tier of offer.commissionSlabs) {
        doc
          .fillColor(BRAND_SLATE)
          .fontSize(9.5)
          .text(
            `  •  ${formatSlabRange(tier)}   →   ${tier.agentSharePercent}% Agent / ${100 - tier.agentSharePercent}% Company`
          );
      }

      // Section 2: Work Support Package
      doc.moveDown(0.8);
      doc.fillColor(BRAND_RED).fontSize(11).text('2. WORK SUPPORT PACKAGE');
      doc.moveDown(0.3);
      doc.fillColor(BRAND_SLATE).fontSize(9.5);
      if (offer.workSupport.secondaryPortals.length > 0) {
        doc.text(`  •  Secondary Portals: ${offer.workSupport.secondaryPortals.join(', ')}`);
      }
      if (offer.workSupport.offplanMarketing.length > 0) {
        doc.text(`  •  Off-Plan Marketing: ${offer.workSupport.offplanMarketing.join(', ')}`);
      }
      if (offer.workSupport.companySimProvided) doc.text('  •  Company SIM Card Provided');
      if (offer.workSupport.workPermitSponsored) doc.text('  •  MOHRE Work Permit Sponsored');
      if (offer.workSupport.brokerCardSponsored) doc.text('  •  RERA Broker Card (BRN) Sponsored');

      // Section 3: Probation, Sponsorship & Leave
      doc.moveDown(0.8);
      doc.fillColor(BRAND_RED).fontSize(11).text('3. PROBATION, SPONSORSHIP REVIEW & ANNUAL LEAVE');
      doc.moveDown(0.3);
      doc.fillColor(BRAND_SLATE).fontSize(9.5);
      doc.text(`  •  Probation Check-In: ${offer.probationMonths} months from joining date.`);
      doc.text(
        `  •  Sponsorship Review: ${offer.sponsorshipReviewMonths} months from joining date for ${offer.postProbationRewards.join(', ')} (requires >= 12 months valid visa at joining unless MD-approved).`
      );
      doc.text(
        `  •  Annual Leave: ${offer.annualLeaveRule.daysAfter6Months} days after 6 months; ${offer.annualLeaveRule.daysAfter1Year} days after 1 year.`
      );
      doc.text(`  •  Review Criteria: ${offer.reviewCriteria.join(', ')}.`);

      // Section 4: Working Schedule
      doc.moveDown(0.8);
      doc.fillColor(BRAND_RED).fontSize(11).text('4. WORKING SCHEDULE');
      doc.moveDown(0.3);
      doc
        .fillColor(BRAND_SLATE)
        .fontSize(9.5)
        .text(
          `${offer.workingSchedule.weekdays}  |  ${offer.workingSchedule.saturday}  |  Holiday: ${offer.workingSchedule.holiday}${offer.workingSchedule.flexibleForAgents ? ' (Flexible for agents)' : ''}`
        );

      // Signature block
      doc.moveDown(1.8);
      const sigY = doc.y;
      doc
        .moveTo(48, sigY)
        .lineTo(250, sigY)
        .lineWidth(0.8)
        .strokeColor(BORDER_LIGHT)
        .stroke();
      doc
        .moveTo(310, sigY)
        .lineTo(547, sigY)
        .lineWidth(0.8)
        .strokeColor(BORDER_LIGHT)
        .stroke();

      doc.fillColor(MUTED_SLATE).fontSize(9);
      doc.text(`For ${companyName} (HR — Floor 3)`, 48, sigY + 6);
      doc.text(`Accepted By: ${applicantName}   Date: __________`, 310, sigY + 6);

      doc.end();
    } catch (err) {
      doc.destroy(err instanceof Error ? err : new Error('Offer PDF generation failed'));
    }

    return completed;
  }
}
