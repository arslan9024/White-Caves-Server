// sequenceIndex: 1.1.8.2.3.1 — Henry Legal & Compliance · EvaluateCompliance · Service
/**
 * Henry Compliance Engine
 *
 * RERA/DLD document compliance rule catalog ported from
 * `arslan9024/Henry` → `src/compliance/ruleCatalog/`.
 *
 * Provides server-side compliance checking for:
 *   - Tenancy Contracts (Law 26/2007, Decree 43/2013)
 *   - Sales/MOU agreements (DLD transfer rules)
 *   - Addenda and notices (RERA Circular 21-2016, Law 4/2026)
 *   - Ejari registration requirements
 *
 * Used by: POST /api/henry/compliance/check
 * Also consumed by: server/routes/contracts.ts for pre-save validation
 */

import type { Severity, TemplateKey, ComplianceRule, ComplianceResult, ComplianceReport } from './complianceRuleHelpers.js';
import { COMPLIANCE_RULES } from './complianceRuleCatalog.js';
export type { Severity, TemplateKey, ComplianceRule, ComplianceResult, ComplianceReport };
export { COMPLIANCE_RULES };

// ─── Evaluation engine ───────────────────────────────────────────────────────

// sequenceIndex: 1.1.8.2.3.1 — Henry Legal & Compliance · EvaluateCompliance · Service
/**
 * Evaluate compliance for a document against the applicable rule set.
 *
 * @param templateKey  Which Henry template is being checked
 * @param documentData Key-value map of document fields
 * @returns            ComplianceReport with per-rule pass/fail results
 */
export function evaluateCompliance(
  templateKey: TemplateKey,
  documentData: Record<string, unknown>
): ComplianceReport {
  const applicableRules = COMPLIANCE_RULES.filter(
    (r: any) => r.templateKeys === 'all' || r.templateKeys.includes(templateKey)
  );

  const results: ComplianceResult[] = applicableRules.map((rule: any) => {
    let passed = false;
    try {
      passed = rule.check(documentData);
    } catch {
      passed = false; // Treat check errors as failures
    }
    return {
      ruleId: rule.ruleId,
      severity: rule.severity,
      title: rule.title,
      message: rule.message,
      passed,
      uaeLawReference: rule.uaeLawReference,
    };
  });

  const passedCount = results.filter((r: any) => r.passed).length;
  const errorCount = results.filter((r: any) => !r.passed && r.severity === 'error').length;
  const warningCount = results.filter((r: any) => !r.passed && r.severity === 'warning').length;

  return {
    templateKey,
    passedCount,
    warningCount,
    errorCount,
    totalRules: results.length,
    isCompliant: errorCount === 0,
    results,
    evaluatedAt: new Date(),
  };
}

// sequenceIndex: 1.1.8.2.3.1 — Henry Legal & Compliance · EvaluateCompliance · Service
/**
 * Return all rules applicable to a given template (without running checks).
 */
export function getRulesForTemplate(templateKey: TemplateKey): ComplianceRule[] {
  return COMPLIANCE_RULES.filter(
    (r: any) => r.templateKeys === 'all' || r.templateKeys.includes(templateKey)
  );
}

// sequenceIndex: 1.1.8.2.3.1 — Henry Legal & Compliance · EvaluateCompliance · Service
/**
 * Return a summary of all available templates and their rule counts.
 */
export function getComplianceSummary(): Record<string, { totalRules: number; errorRules: number; warningRules: number }> {
  const templates: TemplateKey[] = [
    'tenancy_contract', 'booking_form', 'addendum', 'viewing_agreement',
    'key_handover', 'offer_letter', 'invoice', 'salary_certificate', 'gov_employee_booking',
  ];

  const summary: Record<string, { totalRules: number; errorRules: number; warningRules: number }> = {};
  for (const tpl of templates) {
    const rules = getRulesForTemplate(tpl);
    summary[tpl] = {
      totalRules: rules.length,
      errorRules: rules.filter((r: any) => r.severity === 'error').length,
      warningRules: rules.filter((r: any) => r.severity === 'warning').length,
    };
  }
  return summary;
}

