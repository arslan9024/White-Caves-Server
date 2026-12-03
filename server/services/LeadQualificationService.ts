import { generateReasoningHelper, generateRecommendationsHelper, analyzeTrendHelper } from './leadQualificationHelpers.js';
/**
 * Lead Qualification Service - Phase 1C Part 3
 * Combines resume score + conversation metrics + intent analysis
 * Generates comprehensive lead quality score (0-100) and lead temperature
 */

import ConversationMetricsAnalyzer from './ConversationMetricsAnalyzer.js';
import EnhancedIntentDetectionService from './EnhancedIntentDetectionService.js';
import Sentiment from 'sentiment';

const sentimentAnalyzer = new Sentiment();

export class LeadQualificationService {
  // Temperature thresholds
  static TEMPERATURE_THRESHOLDS = {
    HOT: { min: 80, max: 100, label: 'Hot' },
    WARM: { min: 60, max: 79, label: 'Warm' },
    COLD: { min: 0, max: 59, label: 'Cold' }
  };

  // Lead quality factors and their weights
  static SCORE_WEIGHTS = {
    resumeScore: 0.40,        // 40% - Resume/application quality
    conversationScore: 0.25,  // 25% - Conversation metrics
    intentScore: 0.20,        // 20% - Intent alignment
    engagementVelocity: 0.10, // 10% - How quickly engagement is growing
    sentimentScore: 0.05      // 5% - Overall sentiment trend
  };

  /**
   * Calculate comprehensive lead qualification score
   * @param {Number} resumeScore - Resume screening score (0-100)
   * @param {Array} conversationMessages - Array of message objects
   * @param {String} candidateId - For reference
   * @param {Object} previousLeadScore - Previous score for velocity calculation
   * @returns {Object} Comprehensive lead score with all components
   */
  static calculateLeadScore(resumeScore: any, conversationMessages: any, candidateId: any, previousLeadScore = null) {
    // Validate inputs
    const validResumeScore = Math.max(0, Math.min(100, resumeScore || 0));

    // Get conversation metrics
    const conversationMetrics = ConversationMetricsAnalyzer.analyzeConversation(
      conversationMessages || []
    );

    // Analyze intent from latest message
    const latestMessage = conversationMessages && conversationMessages.length > 0
      ? conversationMessages[conversationMessages.length - 1].content
      : '';
    
    const intentAnalysis = EnhancedIntentDetectionService.detectIntent(
      latestMessage,
      (conversationMessages || []).slice(-5)
    );

    // Get qualification assessment
    const qualificationAssessment = EnhancedIntentDetectionService.assessQualification(
      conversationMessages || []
    );

    // Calculate individual scores
    const conversationScore = conversationMetrics.engagementScore;
    const intentScore = this.calculateIntentScore(intentAnalysis, qualificationAssessment);
    const engagementVelocity = this.calculateEngagementVelocity(
      conversationMetrics,
      previousLeadScore
    );
    const sentimentScore = this.calculateSentimentScore(conversationMessages);

    // Calculate composite score using weighted formula
    const compositeScore = 
      (validResumeScore * this.SCORE_WEIGHTS.resumeScore) +
      (conversationScore * this.SCORE_WEIGHTS.conversationScore) +
      (intentScore * this.SCORE_WEIGHTS.intentScore) +
      (engagementVelocity * this.SCORE_WEIGHTS.engagementVelocity) +
      (sentimentScore * this.SCORE_WEIGHTS.sentimentScore);

    // Ensure score is between 0-100
    const finalScore = Math.max(0, Math.min(100, compositeScore));

    // Determine lead temperature
    const temperature = this.determineTemperature(finalScore, engagementVelocity);

    // Generate reasoning and recommendations
    const reasoning = this.generateReasoning(
      finalScore,
      validResumeScore,
      conversationScore,
      intentScore,
      temperature
    );

    return {
      candidateId,
      overallScore: parseFloat(finalScore.toFixed(1)),
      scoreBreakdown: {
        resumeScore: parseFloat(validResumeScore.toFixed(1)),
        conversationScore: parseFloat(conversationScore.toFixed(1)),
        intentScore: parseFloat(intentScore.toFixed(1)),
        engagementVelocity: parseFloat(engagementVelocity.toFixed(1)),
        sentimentScore: parseFloat(sentimentScore.toFixed(1))
      },
      leadTemperature: temperature,
      qualificationLevel: qualificationAssessment.qualificationLevel,
      reasoning,
      conversationMetrics: {
        messageCount: conversationMetrics.messageCount,
        avgResponseTime: conversationMetrics.avgResponseTime,
        engagementScore: conversationMetrics.engagementScore,
        conversationDuration: conversationMetrics.conversationDuration
      },
      intentAnalysis: {
        primaryIntent: intentAnalysis.type,
        intentConfidence: intentAnalysis.confidence,
        sentiment: intentAnalysis.sentiment,
        sentimentLabel: intentAnalysis.sentimentLabel
      },
      recommendations: this.generateRecommendations(
        temperature,
        intentAnalysis.type,
        qualificationAssessment
      ),
      scoredAt: new Date().toISOString()
    };
  }

  /**
   * Calculate intent score (0-100) from intent analysis
   * @param {Object} intentAnalysis
   * @param {Object} qualificationAssessment
   * @returns {Number} Intent score
   */
  static calculateIntentScore(intentAnalysis: any, qualificationAssessment: any) {
    let score = 0;

    // Base score from primary intent confidence
    const intentConfidence = intentAnalysis.confidence || 0;
    score += intentConfidence * 50; // Up to 50 points

    // Bonus for positive intents
    const positiveIntents = [
      'interested',
      'role_interest',
      'deep_inquiry',
      'urgency_signal',
      'qualified_prospect'
    ];

    if (positiveIntents.includes(intentAnalysis.type)) {
      score += 30;
    } else if (intentAnalysis.type === 'question' || intentAnalysis.type === 'job_fit_question') {
      score += 20;
    } else if (intentAnalysis.type === 'unsure') {
      score += 10;
    }

    // Sentiment adjustment
    const sentiment = intentAnalysis.sentiment || 0;
    score += Math.max(0, sentiment * 10); // Positive sentiment adds up to 10 points

    // Qualification assessment bonus
    if (qualificationAssessment && qualificationAssessment.positiveSignalCount > 0) {
      score += Math.min(10, qualificationAssessment.positiveSignalCount * 3);
    }

    return Math.min(100, score);
  }

  /**
   * Calculate engagement velocity (how quickly is engagement growing?)
   * @param {Object} currentMetrics
   * @param {Object} previousLeadScore
   * @returns {Number} Velocity score (0-100)
   */
  static calculateEngagementVelocity(currentMetrics: any, previousLeadScore: any) {
    // If no previous score, use current engagement as baseline
    if (!previousLeadScore) {
      return currentMetrics.engagementScore;
    }

    const previousEngagementScore = previousLeadScore.scoreBreakdown?.conversationScore || 0;
    const currentEngagementScore = currentMetrics.engagementScore;
    
    // Calculate improvement rate
    const improvement = currentEngagementScore - previousEngagementScore;
    
    // If engagement is improving, boost the score
    // Maximum boost: 20 points
    const velocityBoost = Math.min(20, Math.max(-20, improvement));
    
    return currentEngagementScore + (velocityBoost * 0.5);
  }

  /**
   * Calculate sentiment score across all messages
   * @param {Array} messages
   * @returns {Number} Sentiment score (0-100, normalized from -1 to 1)
   */
  static calculateSentimentScore(messages: any) {
    if (!Array.isArray(messages) || messages.length === 0) {
      return 50; // Neutral
    }

    let totalSentiment = 0;
    let validMessages = 0;

    messages.forEach((msg: any) => {
      if (msg.content) {
        const sentiment = sentimentAnalyzer.analyze(msg.content);
        // Normalize comparative sentiment to 0-100 scale
        // comparative ranges from about -5 to 5, normalize to -1 to 1, then to 0-100
        const normalized = Math.max(-1, Math.min(1, sentiment.comparative));
        const score = ((normalized + 1) / 2) * 100; // 0-100
        totalSentiment += score;
        validMessages++;
      }
    });

    if (validMessages === 0) return 50;
    return totalSentiment / validMessages;
  }

  /**
   * Determine lead temperature (Hot/Warm/Cold)
   * @param {Number} score
   * @param {Number} engagementVelocity
   * @returns {String}
   */
  static determineTemperature(score: any, engagementVelocity: any) {
    // Base temperature from score
    let baseTemperature = null;
    for (const [key, threshold] of Object.entries(this.TEMPERATURE_THRESHOLDS)) {
      if (score >= threshold.min && score <= threshold.max) {
        baseTemperature = key;
        break;
      }
    }

    if (!baseTemperature) {
      baseTemperature = score > 100 ? 'HOT' : 'COLD';
    }

    // Adjust based on velocity (if engagement is improving rapidly, might bump up)
    if (engagementVelocity > 70 && baseTemperature === 'WARM') {
      return 'HOT'; // Fast-warming lead
    }
    if (engagementVelocity < 30 && baseTemperature === 'WARM') {
      return 'COLD'; // Cooling lead
    }

    return baseTemperature;
  }

  /**
   * Generate human-readable reasoning for the score
   * @param {Number} score
   * @param {Number} resumeScore
   * @param {Number} conversationScore
   * @param {Number} intentScore
   * @param {String} temperature
   * @returns {String}
   */
  static generateReasoning(score: any, resumeScore: any, conversationScore: any, intentScore: any, temperature: any) { return generateReasoningHelper(score, resumeScore, conversationScore, intentScore, temperature); }
  static generateRecommendations(temperature: any, primaryIntent: any, qualificationAssessment: any) { return generateRecommendationsHelper(temperature, primaryIntent, qualificationAssessment); }
  static analyzeTrend(scoreHistory: any) { return analyzeTrendHelper(scoreHistory); }
}
export default LeadQualificationService;
