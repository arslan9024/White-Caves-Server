/**
 * dldPdfOverlay.service.ts — OOP service (AEG-046)
 *
 * Stamps verified text onto official DLD/RERA PDF templates without
 * altering template geometry. Complies with DLD Visual Preservation Law.
 *
 * Uses pdf-lib for coordinate-precise text overlay.
 * Template PDFs must be placed under server/assets/pdf/templates/.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import {
  FORM_A_COORDINATES,
  FORM_B_COORDINATES,
  FORM_I_COORDINATES,
  TENANCY_CONTRACT_COORDINATES,
  type FormTemplate,
} from './dldCoordinates.data';

export type FormType = 'FORM_A' | 'FORM_B' | 'FORM_I' | 'TENANCY';

export type OverlayResult = {
  success: boolean;
  pdfBytes?: Uint8Array;
  error?: string;
};

const TEMPLATE_DIR = path.resolve(__dirname, '../../assets/pdf/templates');

const TEMPLATE_MAP: Record<FormType, FormTemplate> = {
  FORM_A: FORM_A_COORDINATES,
  FORM_B: FORM_B_COORDINATES,
  FORM_I: FORM_I_COORDINATES,
  TENANCY: TENANCY_CONTRACT_COORDINATES,
};

export class DldPdfOverlayService {
  /**
   * Stamps field values onto the official DLD template PDF.
   * Only adds text at defined coordinates — NEVER modifies template geometry.
   */
  async stampForm(
    formType: FormType,
    fields: Record<string, string>,
  ): Promise<OverlayResult> {
    const template = TEMPLATE_MAP[formType];
    if (!template) {
      return { success: false, error: `Unknown form type: ${formType}` };
    }

    const templatePath = path.join(TEMPLATE_DIR, template.templateFileName);
    if (!fs.existsSync(templatePath)) {
      return {
        success: false,
        error: `Template not found: ${template.templateFileName}. Place official DLD PDF in ${TEMPLATE_DIR}.`,
      };
    }

    try {
      const templateBytes = fs.readFileSync(templatePath);
      const pdfDoc = await PDFDocument.load(templateBytes);
      const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();

      for (const [fieldKey, value] of Object.entries(fields)) {
        const coord = template.fields[fieldKey];
        if (!coord || !value) continue;

        const pageIndex = coord.page - 1;
        if (pageIndex < 0 || pageIndex >= pages.length) continue;

        const page = pages[pageIndex];
        page.drawText(String(value), {
          x: coord.x,
          y: coord.y,
          size: coord.size,
          font: helvetica,
          color: rgb(0, 0, 0),
          maxWidth: coord.maxWidth,
        });
      }

      const pdfBytes = await pdfDoc.save();
      return { success: true, pdfBytes };
    } catch (err: any) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: `PDF overlay failed: ${message}` };
    }
  }

  /** Generate RERA Form A (Listing Agreement) */
  async generateFormA(
    fields: Record<string, string>,
  ): Promise<OverlayResult> {
    return this.stampForm('FORM_A', fields);
  }

  /** Generate RERA Form B (Buyer/Tenant Representation) */
  async generateFormB(
    fields: Record<string, string>,
  ): Promise<OverlayResult> {
    return this.stampForm('FORM_B', fields);
  }

  /** Generate RERA Form I (Agent-to-Agent Co-Broking) */
  async generateFormI(
    fields: Record<string, string>,
  ): Promise<OverlayResult> {
    return this.stampForm('FORM_I', fields);
  }

  /** Generate Dubai Unified Tenancy Contract */
  async generateTenancyContract(
    fields: Record<string, string>,
  ): Promise<OverlayResult> {
    return this.stampForm('TENANCY', fields);
  }
}

export const dldPdfOverlayService = new DldPdfOverlayService();
