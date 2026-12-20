import { PrismaClient } from '@prisma/client';
import { ResumeParserService } from './ResumeParserService.js';
import MessageTemplateService from './MessageTemplateService.js';
import { WhatsAppMessage, WhatsAppContact } from '../lib/database.js';
import { SCORE_THRESHOLDS, SCREENING_STATUS } from '../constants/ScoreLevels.js';
import { normalizeCandidateScore } from './recruitmentRecordMapper.js';

import { prisma } from '../database.js';
import { calculateSkillsScore, calculateExperienceScore, calculateEducationScore, calculateCulturalFitScore, calculateLocationMatchScore, determineScreeningStatus, generateFeedback } from './candidateScoring/scoringFactors.js';

/**
 * Candidate Scoring Service - Phase 1B
 *
 * Implements a 5-factor scoring algorithm for resume screening:
 * 1. Skills Match (0-100) - Percentage of job-required skills found
 * 2. Experience Level (0-100) - Years of experience vs. job requirement
 * 3. Education Fit (0-100) - Degree type and field alignment
 * 4. Cultural Fit (0-100) - Company values indicators from resume
 * 5. Location Match (0-100) - Geographic alignment with job location
 *
 * Overall Score = Weighted average of the 5 factors
 * Weights can be adjusted per job or using defaults
 */

export class CandidateScoringService {
  // Default weights for the 5-factor model (can be customized per job)
  static DEFAULT_WEIGHTS = {
    skills: 0.35, // 35% - Most important for technical roles
    experience: 0.25, // 25%
    education: 0.15, // 15%
    cultural_fit: 0.15, // 15%
    location_match: 0.1, // 10%
  };

  // Skill proficiency levels (used in experience calculations)
  static SKILL_CATEGORIES = {
    expert: { min_years: 5, weight: 1.0 },
    senior: { min_years: 3, weight: 0.85 },
    mid: { min_years: 1, weight: 0.7 },
    junior: { min_years: 0, weight: 0.5 },
  };

  /**
   * Score a single candidate against a specific job
   * This is the main entry point for scoring
   */
  static async scoreCandidateForJob(candidateId: any, jobId: any, weights = null) {
    try {
      // Fetch candidate and job details
      const candidate = await prisma.candidate.findUnique({
        where: { id: candidateId },
        include: { applications: true },
      });

      const job = await prisma.job.findUnique({
        where: { id: jobId },
      });

      if (!candidate || !job) {
        throw new Error('Candidate or Job not found');
      }

      // Use provided weights or defaults
      const finalWeights = weights || this.DEFAULT_WEIGHTS;

      // Calculate individual factor scores
      const skillsScore = this.calculateSkillsScore(candidate, job);
      const experienceScore = this.calculateExperienceScore(candidate, job);
      const educationScore = this.calculateEducationScore(candidate, job);
      const culturalScore = this.calculateCulturalFitScore(candidate, job);
      const locationScore = this.calculateLocationMatchScore(candidate, job);

      // Calculate weighted overall score
      const overallScore = Math.round(
        skillsScore * finalWeights.skills +
          experienceScore * finalWeights.experience +
          educationScore * finalWeights.education +
          culturalScore * finalWeights.cultural_fit +
          locationScore * finalWeights.location_match
      );

      // Create scoring record in database
      const scoreRecord = await prisma.candidateScore.create({
        data: {
          candidate_id: candidateId,
          job_id: jobId,
          overall_score: overallScore,
          skills_score: skillsScore,
          experience_score: experienceScore,
          education_score: educationScore,
          cultural_fit: culturalScore,
          location_match: locationScore,
          scoring_method: 'rule_based_v1',
          feedback: this.generateFeedback({
            skills: skillsScore,
            experience: experienceScore,
            education: educationScore,
            cultural_fit: culturalScore,
            location_match: locationScore,
          }),
        },
      });

      // Trigger WhatsApp message if candidate has phone number
      let messageSent = false;
      if (candidate.phone || candidate.whatsapp_phone) {
        try {
          messageSent = Boolean(
            await this.sendScoringResultViaMeta(
              candidate,
              job,
              normalizeCandidateScore(scoreRecord)
            )
          );
        } catch (whatsappError: any) {
          console.warn('Failed to send WhatsApp message:', whatsappError.message);
          // Don't fail the scoring if WhatsApp fails
        }
      }

      return { ...normalizeCandidateScore(scoreRecord), message_sent: messageSent };
    } catch (error: any) {
      console.error('Error scoring candidate:', error);
      throw error;
    }
  }

  /**
   * Send any recruitment template via WhatsApp
   */
  static async sendTemplateMessageViaMeta(candidate: any, templateId: any, variables: any, messageType = 'text') {
    try {
      const phone = candidate.whatsapp_phone || candidate.phone;
      if (!phone) return null;

      const formattedPhone = this.formatPhoneForWhatsApp(phone);
      const waId = formattedPhone.replace('+', '') + '@c.us';
      const messageBody = MessageTemplateService.render(templateId, variables);

      let contact = await (WhatsAppContact as any).findOne({ waId });

      if (!contact) {
        contact = await (WhatsAppContact as any).create({
          waId,
          phoneNumber: formattedPhone,
          name: candidate.first_name || candidate.email,
          lastMessageAt: new Date(),
          unreadCount: 0,
          conversationStatus: 'active',
        });
      } else {
        contact.lastMessageAt = new Date();
        await contact.save();
      }

      const message = await (WhatsAppMessage as any).create({
        waId,
        phoneNumber: formattedPhone,
        contactName: candidate.first_name || 'Candidate',
        direction: 'outgoing',
        messageType,
        content: messageBody,
        status: 'sent',
        createdAt: new Date(),
      });

      return message;
    } catch (error: any) {
      console.error('Error sending WhatsApp template message:', error);
      throw error;
    }
  }

  /**
   * Send screening result via WhatsApp
   * Uses the MessageTemplateService to render personalized messages
   */
  static async sendScoringResultViaMeta(candidate: any, job: any, scoreRecord: any) {
    try {
      const variables = {
        candidate_name: candidate.first_name || candidate.email || 'Candidate',
        job_title: job.title || 'the position',
        overall_score: Math.round(scoreRecord.overall_score),
        screening_status: MessageTemplateService.formatStatus(scoreRecord.screening_status),
        skills_score: Math.round(scoreRecord.skills_score),
        experience_score: Math.round(scoreRecord.experience_score),
        education_score: Math.round(scoreRecord.education_score),
        cultural_fit_score: Math.round(scoreRecord.cultural_fit_score),
        location_match_score: Math.round(scoreRecord.location_match_score),
        feedback: scoreRecord.feedback || 'Great potential!',
        next_action:
          MessageTemplateService.renderScreeningResult(candidate, job, scoreRecord)
            .split('🎯 *Next Steps:*\n')[1]
            ?.split('\n\nIf you have any questions')[0] || 'We will contact you soon.',
      };

      const message = await this.sendTemplateMessageViaMeta(
        candidate,
        'screening_result',
        variables,
        'text'
      );

      const phone = candidate.whatsapp_phone || candidate.phone;
      const formattedPhone = this.formatPhoneForWhatsApp(phone);
      console.log(`✅ Screening result sent to ${formattedPhone} (Message ID: ${message?._id})`);

      return message;
    } catch (error: any) {
      console.error('Error sending WhatsApp scoring result:', error);
      throw error;
    }
  }

  /**
   * Format phone number to WhatsApp E.164 format
   * Handles various input formats
   */
  static formatPhoneForWhatsApp(phone: any) {
    // Remove common formatting characters
    let cleaned = phone.replace(/[\s\-()\.]/g, '');

    // Remove leading zeros
    if (cleaned.startsWith('0')) {
      cleaned = cleaned.substring(1);
    }

    // Add country code if missing (assume UAE +971)
    if (!cleaned.startsWith('+')) {
      if (cleaned.startsWith('971')) {
        cleaned = '+' + cleaned;
      } else {
        cleaned = '+971' + cleaned;
      }
    }

    return cleaned;
  }

  /**
   * Calculate Skills Match Score (0-100)
   * Based on percentage of job-required skills found in resume
   */
  static calculateSkillsScore = calculateSkillsScore;
  static calculateExperienceScore = calculateExperienceScore;
  static calculateEducationScore = calculateEducationScore;
  static calculateCulturalFitScore = calculateCulturalFitScore;
  static calculateLocationMatchScore = calculateLocationMatchScore;
  static determineScreeningStatus = determineScreeningStatus;
  static generateFeedback = generateFeedback;
  static async batchScoreCandidatesForJob(jobId: any, weights = null) {
    try {
      const job = await prisma.job.findUnique({
        where: { id: jobId },
        include: {
          applications: {
            include: { candidate: true },
            where: { status: { in: ['applied', 'screening'] } },
          },
        },
      });

      if (!job) {
        throw new Error('Job not found');
      }

      const scores: any[] = [];

      // Score each candidate
      for (const application of job.applications) {
        const score = await this.scoreCandidateForJob(application.candidate_id, jobId, weights);
        scores.push(score);
      }

      // Sort by overall score (highest first)
      scores.sort((a: any, b: any) => b.overall_score - a.overall_score);

      return scores;
    } catch (error: any) {
      console.error('Error batch scoring candidates:', error);
      throw error;
    }
  }

  /**
   * Get top candidates for a job
   * Returns candidates above a certain score threshold
   */
  static async getTopCandidatesForJob(jobId: any, threshold = 75, limit = 10) {
    try {
      const topCandidates = await prisma.candidateScore.findMany({
        where: {
          job_id: jobId,
          overall_score: { gte: threshold },
        },
        include: {
          candidate: true,
          job: true,
        },
        orderBy: { overall_score: 'desc' },
        take: limit,
      });

      return topCandidates;
    } catch (error: any) {
      console.error('Error fetching top candidates:', error);
      throw error;
    }
  }

  /**
   * Update job weights for scoring
   * Allows customization per job or department
   */
  static async updateJobScoringWeights(jobId: any, weights: any) {
    try {
      // Validate weights sum to 1.0
      const totalWeight: any = Object.values(weights).reduce((sum: any, w: any) => sum + w, 0);
      if (Math.abs(totalWeight - 1.0) > 0.01) {
        throw new Error('Weights must sum to 1.0');
      }

      // Store in job metadata or create a separate scoring config
      await prisma.job.update({
        where: { id: jobId },
        data: {
          scoring_weights: JSON.stringify(weights),
        } as any,
      });

      return weights;
    } catch (error: any) {
      console.error('Error updating job scoring weights:', error);
      throw error;
    }
  }
}

