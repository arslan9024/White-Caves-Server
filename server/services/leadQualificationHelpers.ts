export function generateReasoningHelper(score: any, resumeScore: any, conversationScore: any, intentScore: any, temperature: any) {
    let reasoning: any[] = [];

    // Resume assessment
    if (resumeScore >= 80) {
      reasoning.push('Strong resume match');
    } else if (resumeScore >= 60) {
      reasoning.push('Good resume match');
    } else {
      reasoning.push('Resume needs review');
    }

    // Conversation assessment
    if (conversationScore >= 70) {
      reasoning.push('High engagement in conversation');
    } else if (conversationScore >= 40) {
      reasoning.push('Moderate engagement level');
    } else if (conversationScore > 0) {
      reasoning.push('Limited conversation activity');
    }

    // Intent assessment
    if (intentScore >= 70) {
      reasoning.push('Strong positive intent signals');
    } else if (intentScore >= 40) {
      reasoning.push('Mixed intent signals');
    } else {
      reasoning.push('Unclear or negative intent');
    }

    // Temperature
    reasoning.push(`Lead classified as ${temperature.toLowerCase()}`);

    return reasoning.join('. ') + '.';
  }

  /**
   * Generate actionable recommendations based on lead quality
   * @param {String} temperature
   * @param {String} primaryIntent
   * @param {Object} qualificationAssessment
   * @returns {Array} Recommendations
   */
export function generateRecommendationsHelper(temperature: any, primaryIntent: any, qualificationAssessment: any) {
    const recommendations: any[] = [];

    if (temperature === 'HOT') {
      recommendations.push({
        action: 'PRIORITY_INTERVIEW',
        priority: 'High',
        description: 'Schedule interview within 24 hours'
      });
      recommendations.push({
        action: 'ASSIGN_SENIOR_INTERVIEWER',
        priority: 'High',
        description: 'Assign to senior team member for premium experience'
      });
      recommendations.push({
        action: 'PERSONALIZED_FOLLOW_UP',
        priority: 'Medium',
        description: 'Send personalized role-specific information'
      });
    } else if (temperature === 'WARM') {
      recommendations.push({
        action: 'SCHEDULE_INTERVIEW',
        priority: 'Medium',
        description: 'Schedule interview within 3-5 days'
      });
      recommendations.push({
        action: 'SEND_ENCOURAGEMENT',
        priority: 'Medium',
        description: 'Send encouraging message addressing any concerns'
      });
      if (qualificationAssessment.concernCount > 0) {
        recommendations.push({
          action: 'ADDRESS_CONCERNS',
          priority: 'High',
          description: `Address identified concerns: ${qualificationAssessment.concerns
            .map((c: any) => c.reason)
            .join(', ')}`
        });
      }
    } else if (temperature === 'COLD') {
      recommendations.push({
        action: 'NURTURE_SEQUENCE',
        priority: 'Low',
        description: 'Add to nurture email sequence'
      });
      recommendations.push({
        action: 'MANUAL_REVIEW',
        priority: 'Medium',
        description: 'Flag for hiring manager review'
      });
      recommendations.push({
        action: 'ALTERNATIVE_ROLES',
        priority: 'Low',
        description: 'Consider for future alternative roles'
      });
    }

    // Intent-based recommendations
    if (primaryIntent === 'skills_match_concern') {
      recommendations.push({
        action: 'SKILL_DEVELOPMENT_PATH',
        priority: 'Medium',
        description: 'Offer skill development or training information'
      });
    }

    if (primaryIntent === 'urgency_signal') {
      recommendations.push({
        action: 'EXPEDITE_PROCESS',
        priority: 'High',
        description: 'Expedite interview scheduling to match timeline'
      });
    }

    return recommendations;
  }

  /**
   * Get lead score history trend (improving, stable, declining)
   * @param {Array} scoreHistory - Array of previous LeadScore objects
   * @returns {Object} Trend analysis
   */
export function analyzeTrendHelper(scoreHistory: any) {
    if (!Array.isArray(scoreHistory) || scoreHistory.length < 2) {
      return { trend: 'Insufficient data', direction: null, change: 0 };
    }

    const latest = scoreHistory[scoreHistory.length - 1].overallScore;
    const previous = scoreHistory[scoreHistory.length - 2].overallScore;
    const change = latest - previous;
    const changePercent = ((change / previous) * 100).toFixed(1);

    let trend = 'Stable';
    if (change > 5) trend = 'Improving';
    if (change < -5) trend = 'Declining';

    return {
      trend,
      direction: change > 0 ? 'up' : change < 0 ? 'down' : 'stable',
      change: parseFloat(changePercent),
      previousScore: previous,
      currentScore: latest
    };
  }
