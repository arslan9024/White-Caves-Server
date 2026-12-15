import type { PrismaClient } from '@prisma/client';

export const RUP_CATALOG_TEMPLATES = [
  // AMGR-FIN: 9 Atomic Finance & VAT Supervisors
  { code: 'SUP-FN-01', amgrCode: 'AMGR-FIN', title: 'Deal-to-Invoice Trigger', hrJobDescriptionBullet: 'Validate signed Form F or Tenancy Contract and transition deal to PENDING_COLLECTION.', aiSystemPrompt: 'Verify signed Form F/Tenancy PDF and lock deal status to PENDING_COLLECTION.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 15, orderIndex: 1 },
  { code: 'SUP-FN-02', amgrCode: 'AMGR-FIN', title: 'TRN & KYC Verification', hrJobDescriptionBullet: 'Verify client TRN, Emirates ID, and AML/KYC clearance before invoicing.', aiSystemPrompt: 'Validate client TRN and KYC/AML documents.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 20, orderIndex: 2 },
  { code: 'SUP-FN-03', amgrCode: 'AMGR-FIN', title: 'FTA 5% VAT Tax Invoice Generation', hrJobDescriptionBullet: 'Generate FTA-compliant 5% VAT Tax Invoice using vatInvoice.fp.ts.', aiSystemPrompt: 'Compute 5% UAE VAT and generate FTA-compliant Tax Invoice PDF.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 15, orderIndex: 3 },
  { code: 'SUP-FN-04', amgrCode: 'AMGR-FIN', title: 'Proforma & Deposit Receipting', hrJobDescriptionBullet: 'Issue proforma invoices and log security/booking deposit receipts.', aiSystemPrompt: 'Generate proforma invoice and record deposit receipt reference.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 20, orderIndex: 4 },
  { code: 'SUP-FN-05', amgrCode: 'AMGR-FIN', title: 'Payment & Cheque Clearance Tracker', hrJobDescriptionBullet: 'Verify bank transfer or PDC clearance to unlock CLOSED_PAID deal status.', aiSystemPrompt: 'Verify cleared bank transfer/cheque proof and unlock CLOSED_PAID.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 30, orderIndex: 5 },
  { code: 'SUP-FN-06', amgrCode: 'AMGR-FIN', title: 'Overdue Receivables Chaser', hrJobDescriptionBullet: 'Execute T+3, T+7, and T+14 automated and human follow-ups on overdue receivables.', aiSystemPrompt: 'Send T+3/T+7/T+14 overdue receivable reminders.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 20, orderIndex: 6 },
  { code: 'SUP-FN-07', amgrCode: 'AMGR-FIN', title: 'Broker & AI Mesh Split Calculator', hrJobDescriptionBullet: 'Calculate commission splits across broker, team, and AI Mesh.', aiSystemPrompt: 'Compute commission split percentages and net payout.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 15, orderIndex: 7 },
  { code: 'SUP-FN-08', amgrCode: 'AMGR-FIN', title: 'Commission Disbursement Voucher', hrJobDescriptionBullet: 'Approve and sign final bank disbursement voucher for broker commission.', aiSystemPrompt: 'HUMAN_ONLY: Present disbursement voucher for MD/Finance approval.', executionMode: 'HUMAN_ONLY', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 30, orderIndex: 8 },
  { code: 'SUP-FN-09', amgrCode: 'AMGR-FIN', title: 'FTA VAT Return & Audit Ledger Roll-Up', hrJobDescriptionBullet: 'Reconcile monthly 5% VAT ledger for FTA filing.', aiSystemPrompt: 'Aggregate verified VAT invoices into FTA audit ledger.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'FINANCE_VAT', estimatedMinutes: 45, orderIndex: 9 },

  // AMGR-PM & AMGR-LIST key triggers
  { code: 'SUP-PM-01', amgrCode: 'AMGR-PM', title: 'T-120 Ejari Renewal Trigger', hrJobDescriptionBullet: 'Auto-spawn renewal RUP workflow 120 days before Ejari expiry.', aiSystemPrompt: 'Check Ejari expiry <= 120 days and initiate RERA renewal notice.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'PROPERTY_MGMT', estimatedMinutes: 15, orderIndex: 1 },
  { code: 'SUP-INV-01', amgrCode: 'AMGR-LIST', title: 'Trakheesi 48h Auto-Pause', hrJobDescriptionBullet: 'Pause portal XML syndication 48 hours before RERA Trakheesi permit expiry.', aiSystemPrompt: 'Pause portalXmlFeed.fp.ts syndication when Trakheesi permit expires within 48h.', executionMode: 'AI_AUTONOMOUS', lifecycleStage: 'LISTING_HYGIENE', estimatedMinutes: 15, orderIndex: 1 },

  // DAMAC Hills 2 Composable Captain & Hunter Templates
  { code: 'ROLE-DH2-LEASING', amgrCode: 'AMGR-LS', title: 'DAMAC Hills 2 Leasing Agent', hrJobDescriptionBullet: 'Qualify DH2 rental leads, verify 5-key unit records, and route WARM leasing deals to Daisy (SUP-LS).', aiSystemPrompt: 'Route DH2 leasing leads to Daisy (SUP-LS / AMGR-LS) upon WARM conversion.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'LEASING', estimatedMinutes: 20, orderIndex: 1 },
  { code: 'ROLE-DH2-SALES', amgrCode: 'AMGR-SL', title: 'DAMAC Hills 2 Sales Agent', hrJobDescriptionBullet: 'Qualify DH2 sales leads, verify 5-key unit records, and route WARM sales deals to Sales Supervisor (SUP-SL).', aiSystemPrompt: 'Route DH2 sales leads to Sales Supervisor (SUP-SL / AMGR-SL) upon WARM conversion.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'SALES', estimatedMinutes: 20, orderIndex: 1 },
  { code: 'ROLE-DH2-DUAL', amgrCode: 'AMGR-LS', title: 'DAMAC Hills 2 Dual Leasing & Sales Agent', hrJobDescriptionBullet: 'Operate across both DH2 Leasing (SUP-LS) and Sales (SUP-SL) pipelines with 5-key inventory unlocking.', aiSystemPrompt: 'Route DH2 dual-intent leads to SUP-LS (Leasing) or SUP-SL (Sales) based on owner availability.', executionMode: 'AI_DRAFT_HUMAN_APPROVE', lifecycleStage: 'DUAL_PIPELINE', estimatedMinutes: 25, orderIndex: 2 },
  { code: 'ROLE-DH2-CAPTAIN', amgrCode: 'AMGR-LS', title: 'DAMAC Hills 2 Acting Squad Captain', hrJobDescriptionBullet: 'Combine DH2 Leasing, Sales, and 3-9 Hunter squad supervision to unlock 70/30 split at 10,000 AED/mo.', aiSystemPrompt: 'Supervise 3-9 DH2 Hunters, verify 5-key records, and route deals to SUP-LS / SUP-SL.', executionMode: 'HUMAN_ONLY', lifecycleStage: 'SQUAD_LEADERSHIP', estimatedMinutes: 30, orderIndex: 3 },
] as const;

export async function seedRupCatalog(prisma: PrismaClient): Promise<number> {
  let count = 0;
  for (const tpl of RUP_CATALOG_TEMPLATES) {
    await (prisma as unknown as Record<string, any>).rupTaskTemplate.upsert({
      where: { code: tpl.code },
      update: tpl,
      create: tpl,
    });
    count++;
  }
  return count;
}
