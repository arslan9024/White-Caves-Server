import { SCORE_THRESHOLDS, SCREENING_STATUS } from '../../constants/ScoreLevels.js';
import { ResumeParserService } from '../ResumeParserService.js';

const SKILL_CATEGORIES = {
  expert: { min_years: 5, weight: 1.0 },
  senior: { min_years: 3, weight: 0.85 },
  mid: { min_years: 1, weight: 0.7 },
  junior: { min_years: 0, weight: 0.5 },
};

export function calculateSkillsScore(candidate: any, job: any) {
    try {
      // Parse candidate resume to extract skills
      const resumeData = ResumeParserService.parseResumeText(candidate.resume_text || '');
      const candidateSkills = resumeData.skills.map((s: any) => s.toLowerCase());

      // Parse job required skills
      const requiredSkills = (job.required_skills || []).map((s: any) => s.toLowerCase());

      if (requiredSkills.length === 0) return 50; // Default if no requirements specified

      // Calculate skill match percentage
      const matchedSkills = requiredSkills.filter((skill: any) =>
        candidateSkills.some((cSkill: any) => cSkill.includes(skill) || skill.includes(cSkill))
      );

      const skillMatchPercentage = (matchedSkills.length / requiredSkills.length) * 100;

      // Bonus for having additional relevant skills not in requirements
      const additionalSkillsCount = candidateSkills.length - matchedSkills.length;
      const additionalBonus = Math.min(additionalSkillsCount * 2, 15); // Max 15% bonus

      return Math.min(Math.round(skillMatchPercentage + additionalBonus), 100);
    } catch (error: any) {
      console.error('Error calculating skills score:', error);
      return 0;
    }
  }

  /**
   * Calculate Experience Level Score (0-100)
   * Based on years of experience vs. job requirements
   */
export function calculateExperienceScore(candidate: any, job: any) {
    try {
      // Extract experience from resume
      const resumeData = ResumeParserService.parseResumeText(candidate.resume_text || '');
      const experiences = resumeData.experience || [];

      // Calculate total years of relevant experience
      let totalYears = 0;
      experiences.forEach((exp: any) => {
        const durationMatch = exp.duration?.match(/(\d+)/);
        if (durationMatch) {
          totalYears += parseInt(durationMatch[1]);
        }
      });

      // Default to 0 years if no experience found
      if (totalYears === 0 && experiences.length === 0) {
        totalYears = 0;
      } else if (totalYears === 0 && experiences.length > 0) {
        totalYears = experiences.length; // Estimate 1 year per job
      }

      // Score based on requirement levels
      let experienceScore = 0;

      // Typical job experience requirements
      // Entry-level: 0-2 years, Mid-level: 2-5 years, Senior: 5+ years
      if (totalYears === 0) {
        experienceScore = 30; // Entry-level candidate
      } else if (totalYears <= 2) {
        experienceScore = 60; // Junior candidate
      } else if (totalYears <= 5) {
        experienceScore = 85; // Mid-level candidate
      } else {
        experienceScore = 100; // Senior candidate
      }

      return experienceScore;
    } catch (error: any) {
      console.error('Error calculating experience score:', error);
      return 0;
    }
  }

  /**
   * Calculate Education Fit Score (0-100)
   * Based on degree type and field of study
   */
export function calculateEducationScore(candidate: any, job: any) {
    try {
      // Extract education from resume
      const resumeData = ResumeParserService.parseResumeText(candidate.resume_text || '');
      const educations = resumeData.education || [];

      if (educations.length === 0) {
        return 40; // Candidate with no formal education listed
      }

      let highestScore = 0;

      // Degree hierarchy
      const degreeValues = {
        phd: 100,
        master: 90,
        bachelor: 80,
        associate: 60,
        diploma: 50,
        certificate: 40,
      };

      educations.forEach((edu: any) => {
        // Extract degree type
        const degreeText = edu.degree.toLowerCase();
        let degreeScore = 40; // Default

        Object.keys(degreeValues).forEach((degree: any) => {
          if (degreeText.includes(degree)) {
            degreeScore = (degreeValues as Record<string, any>)[degree];
          }
        });

        // Check if field is relevant to job
        const fieldText = edu.field.toLowerCase();
        const jobDepartment = (job.department || '').toLowerCase();
        const jobTitle = (job.title || '').toLowerCase();

        let fieldBonus = 0;
        if (
          fieldText.includes('computer') ||
          fieldText.includes('software') ||
          fieldText.includes('information') ||
          fieldText.includes('engineering')
        ) {
          if (
            jobDepartment.includes('tech') ||
            jobTitle.includes('developer') ||
            jobTitle.includes('engineer') ||
            jobTitle.includes('programmer')
          ) {
            fieldBonus = 10;
          }
        }

        const totalScore = Math.min(degreeScore + fieldBonus, 100);
        highestScore = Math.max(highestScore, totalScore);
      });

      return highestScore;
    } catch (error: any) {
      console.error('Error calculating education score:', error);
      return 40; // Default for error cases
    }
  }

  /**
   * Calculate Cultural Fit Score (0-100)
   * Based on indicators in resume (values, interests, previous roles)
   */
export function calculateCulturalFitScore(candidate: any, job: any) {
    try {
      const resumeText = (candidate.resume_text || '').toLowerCase();

      let culturalScore = 50; // Neutral baseline

      // Positive indicators
      const positiveIndicators = [
        'leadership',
        'team',
        'collaboration',
        'innovation',
        'problem-solving',
        'initiative',
        'mentor',
        'volunteer',
        'community',
        'agile',
        'startup',
        'fast-paced',
        'growth',
        'learning',
        'creative',
        'dynamic',
      ];

      const positiveMatches = positiveIndicators.filter((indicator: any) =>
        resumeText.includes(indicator)
      ).length;

      culturalScore += Math.min(positiveMatches * 3, 30); // Max +30

      // Company culture alignment (if specified in job description)
      const jobDescription = (job.description || '').toLowerCase();
      const descriptionKeywords = jobDescription.match(/\b\w+\b/g) || [];

      if (descriptionKeywords.length > 0) {
        const alignmentScore = descriptionKeywords.filter(
          (keyword: any) => resumeText.includes(keyword) && keyword.length > 4
        ).length;

        culturalScore += Math.min(alignmentScore * 2, 15); // Max +15
      }

      // Negative indicators that might reduce score
      const redFlags = ['fired', 'terminated', 'lawsuit', 'scandal'];
      const redFlagMatches = redFlags.filter((flag: any) => resumeText.includes(flag)).length;

      culturalScore -= redFlagMatches * 10;

      return Math.max(Math.min(culturalScore, 100), 0);
    } catch (error: any) {
      console.error('Error calculating cultural fit score:', error);
      return 50; // Neutral default
    }
  }

  /**
   * Calculate Location Match Score (0-100)
   * Based on geographic alignment with job location
   */
export function calculateLocationMatchScore(candidate: any, job: any) {
    try {
      const candidateLocation = (candidate.location || '').toLowerCase().trim();
      const jobLocation = (job.location || '').toLowerCase().trim();

      // If either location is not specified, give neutral score
      if (!candidateLocation || !jobLocation) {
        return 50;
      }

      // Exact match
      if (candidateLocation === jobLocation) {
        return 100;
      }

      // Same city/region but different state/country
      const candidateParts = candidateLocation.split(/[,\s]+/);
      const jobParts = jobLocation.split(/[,\s]+/);

      const matchedParts = candidateParts.filter((part: any) =>
        jobParts.some((jobPart: any) => jobPart === part)
      ).length;

      if (matchedParts > 0) {
        // Partial match (same city or region)
        if (candidateParts[0] === jobParts[0]) {
          return 95; // Same city
        }
        return 75; // Same state/country
      }

      // Check for remote work flexibility (if mentioned in resume or job)
      const resumeText = (candidate.resume_text || '').toLowerCase();
      const isRemoteCandidate = resumeText.includes('remote') || resumeText.includes('relocation');
      const isRemoteJob = jobLocation.includes('remote') || jobLocation.includes('anywhere');

      if (isRemoteCandidate && isRemoteJob) {
        return 90;
      }

      if (isRemoteJob) {
        return 80; // Job allows remote, candidate not stated as remote
      }

      if (isRemoteCandidate) {
        return 70; // Candidate willing to relocate, job is local
      }

      // Different locations with no match
      return 30;
    } catch (error: any) {
      console.error('Error calculating location match score:', error);
      return 50; // Neutral default
    }
  }

  /**
   * Determine screening status based on overall score
   */
export function determineScreeningStatus(score: any) {
    if (score >= SCORE_THRESHOLDS.EXCELLENT) return SCREENING_STATUS.STRONG_MATCH;
    if (score >= SCORE_THRESHOLDS.STRONG) return SCREENING_STATUS.MODERATE_MATCH;
    if (score >= SCORE_THRESHOLDS.FAIR) return SCREENING_STATUS.WEAK_MATCH;
    return SCREENING_STATUS.REJECTED;
  }

  /**
   * Generate human-readable feedback based on factor scores
   */
export function generateFeedback(scores: any) {
    const feedback: any[] = [];

    // Skills feedback
    if (scores.skills >= 85) {
      feedback.push('Excellent skills match with job requirements');
    } else if (scores.skills >= 70) {
      feedback.push('Good skills match; candidate has most required skills');
    } else if (scores.skills >= 50) {
      feedback.push('Moderate skills match; candidate may need training in some areas');
    } else {
      feedback.push('Weak skills match; significant skill gaps identified');
    }

    // Experience feedback
    if (scores.experience >= 85) {
      feedback.push('Strong experience level for this role');
    } else if (scores.experience >= 60) {
      feedback.push('Adequate experience; suitable for the position');
    } else {
      feedback.push('Limited experience; may require mentoring');
    }

    // Education feedback
    if (scores.education >= 90) {
      feedback.push('Excellent educational background');
    } else if (scores.education >= 75) {
      feedback.push('Solid educational credentials');
    } else if (scores.education >= 50) {
      feedback.push('Basic educational requirements met');
    } else {
      feedback.push('Limited formal education on record');
    }

    // Location feedback
    if (scores.location_match >= 90) {
      feedback.push('Perfect location alignment or remote flexibility');
    } else if (scores.location_match >= 70) {
      feedback.push('Good geographic fit');
    } else if (scores.location_match >= 50) {
      feedback.push('Location considerations may apply');
    }

    return feedback.join('. ');
  }

  /**
   * Batch score multiple candidates for a job
   * Returns sorted list of scores for screening pipeline
   */
