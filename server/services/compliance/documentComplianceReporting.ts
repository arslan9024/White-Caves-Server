// @ts-nocheck
import logger from '../../utils/logger.js';

  /**
   * Check against sanctions lists and watchlists
   */
export async function checkSanctionsAndWatchlistsHelper(cls, documentData) {
    try {
      const fields = documentData.extractedFields || {};
      const screening = {
        isClear: true,
        alerts: [],
        sources: ['OFAC', 'EU Sanctions', 'UN Sanctions', 'Local Watchlist'],
        timestamp: new Date()
      };

      // Static fallback for sanctions check
      // In production, this would integrate with actual sanctions APIs
      const suspiciousNames = ['kim jong', 'bashar', 'raul'];
      const fullName = (fields.firstName + ' ' + fields.lastName).toLowerCase();

      if (suspiciousNames.some(name => fullName.includes(name))) {
        screening.isClear = false;
        screening.alerts.push('Potential match with watchlist (high false-positive rate)');
      }

      logger.info('Sanctions and watchlist screening completed');
      return screening;
    } catch (error) {
      logger.error(`Sanctions check failed: ${error.message}`);
      throw new Error(`Sanctions check failed: ${error.message}`);
    }
  }

  /**
   * Generate compliance report
   */
export function generateComplianceReportHelper(cls, documentData, validation, authenticity, screening) {
    return {
      summary: {
        documentType: documentData.documentType,
        overallStatus: validation.isValid && screening.isClear ? 'approved' : 'rejected',
        riskLevel: validation.riskLevel,
        timestamp: new Date()
      },
      validation,
      authenticity,
      screening,
      extractedData: documentData.extractedFields,
      recommendations: validation.recommendations,
      nextSteps: getNextStepsHelper(cls, validation, screening)
    };
  }

  /**
   * Determine next steps based on validation results
   */
export function getNextStepsHelper(cls, validation, screening) {
    const steps = [];

    if (!validation.isValid) {
      steps.push({
        action: 'REQUEST_CORRECTION',
        description: 'Request user to correct document or upload clearer image',
        priority: 'high'
      });
    }

    if (validation.riskLevel === 'high' || validation.riskLevel === 'critical') {
      steps.push({
        action: 'COMPLIANCE_REVIEW',
        description: 'Escalate to compliance officer for manual review',
        priority: validation.riskLevel === 'critical' ? 'urgent' : 'high'
      });
    }

    if (!screening.isClear) {
      steps.push({
        action: 'SANCTIONS_INVESTIGATION',
        description: 'Investigate potential sanctions list match',
        priority: 'urgent'
      });
    }

    if (validation.warnings.length > 0) {
      steps.push({
        action: 'COLLECT_SUPPORTING_DOCS',
        description: 'Request additional supporting documents',
        priority: 'medium'
      });
    }

    return steps;
  }
