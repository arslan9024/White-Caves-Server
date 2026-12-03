  /**
   * Extract decline reason (extended from original)
   * @param {String} message
   * @returns {String}
   */
export function extractDeclineReasonHelper(cls: any, message: any) {
    if (/busy|don't have time|schedule|can't|conflict|not free/i.test(message)) {
      return 'Scheduling conflict';
    }
    if (/interested|right role|looking for|not a fit|wrong position/i.test(message)) {
      return 'Not interested in role';
    }
    if (/already found|other job|accepted|another offer|going with/i.test(message)) {
      return 'Already accepted another offer';
    }
    if (/salary|compensation|pay|amount/i.test(message)) {
      return 'Salary/compensation concern';
    }
    if (/location|remote|office|commute|travel/i.test(message)) {
      return 'Location/work arrangement concern';
    }
    if (/growth|career|development|learning|opportunity/i.test(message)) {
      return 'Career growth concern';
    }
    return 'Candidate declined';
  }

  /**
   * Calculate overall qualification score based on multi-message analysis
   * @param {Array} messages - Array of message objects with content
   * @returns {Object} Qualification assessment
   */
export function assessQualificationHelper(cls: any, messages: any) {
    if (!Array.isArray(messages) || messages.length === 0) {
      return {
        qualificationLevel: 'Unknown',
        score: 0,
        signals: [],
        concerns: []
      };
    }

    let positiveSignals = 0;
    let concerns = 0;
    let signals: any[] = [];
    let concerns_list: any[] = [];

    messages.forEach((msg: any, index: any) => {
      const intent = cls.detectIntent(msg.content || '', messages.slice(Math.max(0, index - 3), index));
      
      // Positive qualification signals
      if (
        [
          cls.INTENT_TYPES.ROLE_INTEREST,
          cls.INTENT_TYPES.INTERESTED,
          cls.INTENT_TYPES.DEEP_INQUIRY,
          cls.INTENT_TYPES.URGENCY_SIGNAL
        ].includes(intent.type) &&
        intent.confidence > 0.7
      ) {
        positiveSignals++;
        signals.push({
          type: intent.type,
          confidence: intent.confidence,
          sentiment: intent.sentiment,
          index: index
        });
      }

      // Concerns
      if (
        [
          cls.INTENT_TYPES.SKILLS_MATCH_CONCERN,
          cls.INTENT_TYPES.AVAILABILITY_CONCERN,
          cls.INTENT_TYPES.OBJECTION_HANDLING,
          cls.INTENT_TYPES.DECLINE
        ].includes(intent.type) &&
        intent.confidence > 0.7
      ) {
        concerns++;
        concerns_list.push({
          type: intent.type,
          reason: cls.extractDeclineReason(msg.content || ''),
          index: index
        });
      }
    });

    // Calculate qualification score (0-100)
    const signalWeight = positiveSignals * 15; // 15 points per positive signal
    const concernPenalty = concerns * 10; // -10 points per concern
    const qualificationScore = Math.max(0, Math.min(100, 50 + signalWeight - concernPenalty));

    let qualificationLevel = 'Poor';
    if (qualificationScore >= 80) qualificationLevel = 'Excellent';
    else if (qualificationScore >= 60) qualificationLevel = 'Good';
    else if (qualificationScore >= 40) qualificationLevel = 'Fair';
    else if (qualificationScore >= 20) qualificationLevel = 'Weak';

    return {
      qualificationLevel,
      score: qualificationScore,
      signals,
      concerns: concerns_list,
      positiveSignalCount: positiveSignals,
      concernCount: concerns,
      messageCount: messages.length
    };
  }
