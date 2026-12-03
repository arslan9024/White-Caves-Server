  /**
   * Get holistic candidate assessment combining all signals
   * @param {Object} candidateData - Complete candidate data
   * @returns {Object} Comprehensive assessment
   */
export function generateComprehensiveAssessmentHelper(config: any, candidateData: any) {
    const { leadScore, resumeScore } = candidateData;

    if (!leadScore) {
      return {
        assessment: 'Incomplete',
        reason: 'Lead score not available'
      };
    }

    const assessment = {
      candidateId: candidateData.candidateId,
      generatedAt: new Date(),

      // Overall recommendation
      overallRecommendation: getOverallRecommendationHelper(config, leadScore),

      // Strength assessment
      strengths: identifyStrengthsHelper(config, leadScore, resumeScore),
      weaknesses: identifyWeaknessesHelper(config, leadScore, resumeScore),

      // Fit assessment
      jobFit: {
        resumeFit: resumeScore >= 70 ? 'Strong' : resumeScore >= 50 ? 'Moderate' : 'Weak',
        conversationFit: leadScore.conversationMetrics.engagementScore >= 70 ? 'Engaged' : 'Moderate',
        culturalFit: assessCulturalFitHelper(config, leadScore)
      },

      // Risk assessment
      riskLevel: assessRiskHelper(config, leadScore),

      // Next steps
      recommendedActions: leadScore.recommendations,

      // Interview readiness
      interviewReadiness: {
        prepared: leadScore.intentAnalysis?.confidence > 0.8,
        engaged: leadScore.conversationMetrics.engagementScore > 70,
        qualificationMatch: leadScore.qualificationLevel !== 'Poor'
      }
    };

    logDecisionHelper(config, 'Comprehensive Assessment', assessment);

    return assessment;
  }

  /**
   * Determine overall recommendation
   * @param {Object} leadScore
   * @returns {String}
   */
export function getOverallRecommendationHelper(config: any, leadScore: any) {
    const score = leadScore.overallScore;

    if (score >= 85) {
      return '✅ STRONGLY RECOMMEND - Schedule interview immediately';
    } else if (score >= 70) {
      return '✓ RECOMMEND - Schedule interview within week';
    } else if (score >= 55) {
      return '⚠ CONSIDER - Review and follow up to assess further';
    } else if (score >= 40) {
      return '✗ UNLIKELY - Consider for alternative roles';
    } else {
      return '✗✗ NOT RECOMMENDED - Archive for future reference';
    }
  }

  /**
   * Identify candidate strengths from assessment
   * @param {Object} leadScore
   * @param {Number} resumeScore
   * @returns {Array}
   */
export function identifyStrengthsHelper(config: any, leadScore: any, resumeScore: any) {
    const strengths: any[] = [];

    if (resumeScore >= 75) strengths.push('Strong resume match');
    if (leadScore.conversationMetrics.engagementScore >= 75) strengths.push('High engagement level');
    if (leadScore.intentAnalysis?.sentiment > 0.5) strengths.push('Positive outlook and enthusiasm');
    if (leadScore.qualificationLevel === 'Excellent') strengths.push('Excellent qualification signals');
    if (leadScore.conversationMetrics.avgResponseTime < 10) strengths.push('Responsive and attentive');

    return strengths.length > 0 ? strengths : ['Meets minimum requirements'];
  }

  /**
   * Identify candidate weaknesses from assessment
   * @param {Object} leadScore
   * @param {Number} resumeScore
   * @returns {Array}
   */
export function identifyWeaknessesHelper(config: any, leadScore: any, resumeScore: any) {
    const weaknesses: any[] = [];

    if (resumeScore < 60) weaknesses.push('Resume has gaps or less relevant experience');
    if (leadScore.conversationMetrics.engagementScore < 40) weaknesses.push('Low engagement level');
    if (leadScore.intentAnalysis?.sentiment < -0.3) weaknesses.push('Concerns or skepticism detected');
    if (leadScore.qualificationLevel === 'Poor') weaknesses.push('Poor qualification signals');
    if (leadScore.conversationMetrics.messageCount < 3) weaknesses.push('Limited conversation history');

    return weaknesses;
  }

  /**
   * Assess cultural fit from conversation
   * @param {Object} leadScore
   * @returns {String}
   */
export function assessCulturalFitHelper(config: any, leadScore: any) {
    const sentiment = leadScore.intentAnalysis?.sentiment || 0;
    const engagement = leadScore.conversationMetrics.engagementScore || 0;

    if (sentiment > 0.3 && engagement > 70) {
      return 'Likely Good Fit';
    } else if (sentiment > -0.3 && engagement > 40) {
      return 'Possible Fit';
    } else {
      return 'Uncertain Fit';
    }
  }

  /**
   * Assess risk level
   * @param {Object} leadScore
   * @returns {String}
   */
export function assessRiskHelper(config: any, leadScore: any) {
    const score = leadScore.overallScore;
    const sentiment = leadScore.intentAnalysis?.sentiment || 0;

    if (score < 40 || sentiment < -0.5) {
      return 'High Risk';
    } else if (score < 60 || sentiment < 0) {
      return 'Medium Risk';
    } else {
      return 'Low Risk';
    }
  }

  /**
   * Log integration decision for audit trail
   * @param {String} context
   * @param {Object} decision
   */
export function logDecisionHelper(config: any, context: any, decision: any) {
    if (!config.logging.enabled) return;

    const logEntry = {
      context,
      decision,
      timestamp: new Date(),
      logLevel: 'INFO'
    };

    if (config.logging.logDecisions) {
      console.log(`[${context}]`, JSON.stringify(logEntry, null, 2));
    }

    // Could be extended to save to database for audit trail
    if (config.logging.auditTrail) {
      // audit_log_collection.insert(logEntry);
    }
  }
