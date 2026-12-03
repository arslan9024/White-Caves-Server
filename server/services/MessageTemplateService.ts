import { DEFAULT_MESSAGE_TEMPLATES } from './templates/defaultMessageTemplates.js';
/**
 * MessageTemplateService
 * Manages WhatsApp message templates with variable substitution
 * Used for screening results, interview invitations, reminders, etc.
 */

import { SCREENING_STATUS } from '../constants/ScoreLevels.js';

class MessageTemplateService {
  templates: any;

  constructor() {
    this.templates = { ...DEFAULT_MESSAGE_TEMPLATES };
  }

  /**
   * Get all available templates
   */
  getAll() {
    return Object.values(this.templates);
  }

  /**
   * Get template by ID
   */
  getTemplate(templateId: any) {
    if (!this.templates[templateId]) {
      throw new Error(`Template not found: ${templateId}`);
    }
    return this.templates[templateId];
  }

  /**
   * Render template with variables
   * @param {string} templateId - Template ID
   * @param {object} variables - Variables to substitute
   * @returns {string} Rendered message
   */
  render(templateId: any, variables: Record<string, any> = {}) {
    const template = this.getTemplate(templateId);
    let message = template.body;

    // Replace all {{variable}} with actual values
    Object.entries(variables).forEach(([key, value]: any) => {
      const regex = new RegExp(`{{${key}}}`, 'g');
      message = message.replace(regex, value || '');
    });

    // Replace remaining unreplaced variables with empty string (for optional fields)
    message = message.replace(/{{.*?}}/g, '');

    return message;
  }

  /**
   * Validate that all required variables are provided
   */
  validate(templateId: any, variables: Record<string, any> = {}) {
    const template = this.getTemplate(templateId);
    const missing: any[] = [];

    template.variables.forEach((variable: any) => {
      if (!(variable in variables) || variables[variable] === undefined || variables[variable] === '') {
        missing.push(variable);
      }
    });

    return {
      valid: missing.length === 0,
      missing
    };
  }

  /**
   * Get screening result template with auto-calculated next action
   */
  renderScreeningResult(candidate: any, job: any, score: any) {
    let nextAction = '';

    if (score.screening_status === SCREENING_STATUS.STRONG_MATCH) {
      nextAction = 'Reply "SCHEDULE" to book an interview or "INFO" for more details.';
    } else if (score.screening_status === SCREENING_STATUS.MODERATE_MATCH) {
      nextAction = 'We\'ll contact you soon with next steps. Reply with any questions!';
    } else if (score.screening_status === SCREENING_STATUS.WEAK_MATCH) {
      nextAction = 'Feel free to apply to other positions that might be a better fit.';
    } else if (score.screening_status === SCREENING_STATUS.REJECTED) {
      nextAction = 'We encourage you to apply in the future as your skills develop.';
    } else {
      nextAction = 'We\'ll review your application and get back to you soon.';
    }

    const variables = {
      candidate_name: candidate.first_name || candidate.email || 'Candidate',
      job_title: job.title || 'the position',
      overall_score: Math.round(score.overall_score),
      screening_status: this.formatStatus(score.screening_status),
      skills_score: Math.round(score.skills_score),
      experience_score: Math.round(score.experience_score),
      education_score: Math.round(score.education_score),
      cultural_fit_score: Math.round(score.cultural_fit_score),
      location_match_score: Math.round(score.location_match_score),
      feedback: score.feedback || 'Great potential!',
      next_action: nextAction
    };

    // Validate
    const validation = this.validate('screening_result', variables);
    if (!validation.valid) {
      console.warn('Missing variables for screening_result template:', validation.missing);
    }

    return this.render('screening_result', variables);
  }

  /**
   * Format screening status for human-readable output
   */
  formatStatus(status: any) {
    const statusMap = {
      [SCREENING_STATUS.STRONG_MATCH]: 'Strong Match ⭐⭐⭐⭐⭐',
      [SCREENING_STATUS.MODERATE_MATCH]: 'Moderate Match ⭐⭐⭐⭐',
      [SCREENING_STATUS.WEAK_MATCH]: 'Weak Match ⭐⭐',
      [SCREENING_STATUS.REJECTED]: 'Not a Match',
      good_match: 'Moderate Match ⭐⭐⭐⭐',
      potential_match: 'Weak Match ⭐⭐',
      poor_match: 'Not a Match',
      does_not_match: 'Not a Match'
    };
    return statusMap[status] || status;
  }

  /**
   * Create custom template (for future DB storage)
   */
  createTemplate(templateData: any) {
    if (!templateData.id || !templateData.body || !templateData.variables) {
      throw new Error('Template must have id, body, and variables');
    }

    this.templates[templateData.id] = {
      id: templateData.id,
      name: templateData.name || templateData.id,
      category: templateData.category || 'custom',
      body: templateData.body,
      variables: templateData.variables,
      enabled: templateData.enabled !== false
    };

    return this.templates[templateData.id];
  }

  /**
   * Update template
   */
  updateTemplate(templateId: any, updates: any) {
    const template = this.getTemplate(templateId);
    Object.assign(template, updates);
    return template;
  }

  /**
   * Delete template (for custom templates only)
   */
  deleteTemplate(templateId: any) {
    // Don't allow deleting default templates
    const defaultTemplates = [
      'screening_result',
      'interview_invitation',
      'interview_reminder',
      'offer_letter',
      'onboarding_welcome',
      'rejection_notification',
      'follow_up'
    ];

    if (defaultTemplates.includes(templateId)) {
      throw new Error('Cannot delete default template');
    }

    delete this.templates[templateId];
  }

  /**
   * Get template variables list
   */
  getTemplateVariables(templateId: any) {
    const template = this.getTemplate(templateId);
    return template.variables;
  }

  /**
   * Preview template with sample data
   */
  getPreview(templateId: any) {
    const template = this.getTemplate(templateId);

    // Create sample variables
    const sampleData = {
      candidate_name: 'Ahmed',
      job_title: 'Senior Developer',
      company_name: 'White Caves Real Estate',
      overall_score: '87',
      screening_status: 'Strong Match ⭐⭐⭐⭐⭐',
      skills_score: '92',
      experience_score: '85',
      education_score: '78',
      cultural_fit_score: '88',
      location_match_score: '90',
      feedback: 'Excellent technical skills and cultural alignment.',
      next_action: 'Reply "SCHEDULE" to book an interview.',
      interview_type: 'Technical Round',
      interview_duration: '45',
      available_times: '• Monday 2 PM\n• Tuesday 3 PM\n• Wednesday 10 AM',
      meeting_link: 'https://zoom.us/j/12345678',
      interview_date: '2026-01-20',
      interview_time: '2:00 PM',
      department: 'Engineering',
      start_date: '2026-02-01',
      salary: 'AED 15,000 - 20,000 per month',
      checklist_items: '• Bring Emirates ID\n• Sign HR documents\n• Collect laptop from IT',
      buddy_name: 'Sarah Johnson',
      training_modules: '• HR Orientation\n• CRM Access Setup\n• Role-Specific Enablement',
      expected_date: '2026-01-25'
    };

    return this.render(templateId, sampleData);
  }

  /**
   * Validate one template against production-readiness rules.
   */
  validateTemplateForProduction(templateId: any, options: Record<string, any> = {}) {
    const template = this.getTemplate(templateId);
    const issues: any[] = [];
    const warnings: any[] = [];
    const maxBodyLength = options.maxBodyLength || 3500;

    const body = template.body || '';
    const bodyLength = body.length;
    const declaredVariables = Array.isArray(template.variables) ? template.variables : [];
    const bodyVariables = [...new Set((body.match(/{{\s*([a-zA-Z0-9_]+)\s*}}/g) || []).map((token: any) => token.replace(/[{}\s]/g, '')))];

    if (!template.enabled) {
      warnings.push('Template is disabled and will not be used in production sends.');
    }

    if (!body.trim()) {
      issues.push('Template body is empty.');
    }

    if (bodyLength > maxBodyLength) {
      issues.push(`Template body exceeds ${maxBodyLength} characters (found ${bodyLength}).`);
    }

    const duplicateVariables = declaredVariables.filter((variable: any, index: any) => declaredVariables.indexOf(variable) !== index);
    if (duplicateVariables.length > 0) {
      issues.push(`Duplicate declared variables: ${[...new Set(duplicateVariables)].join(', ')}`);
    }

    const undeclaredBodyVariables = bodyVariables.filter((variable: any) => !declaredVariables.includes(variable));
    if (undeclaredBodyVariables.length > 0) {
      issues.push(`Variables used in body but not declared: ${undeclaredBodyVariables.join(', ')}`);
    }

    const declaredButUnused = declaredVariables.filter((variable: any) => !bodyVariables.includes(variable));
    if (declaredButUnused.length > 0) {
      warnings.push(`Declared variables not used in template body: ${declaredButUnused.join(', ')}`);
    }

    const sampleVariables = declaredVariables.reduce((accumulator: any, variable: any) => {
      accumulator[variable] = `[${variable}]`;
      return accumulator;
    }, {});

    const renderedPreview = this.render(templateId, sampleVariables);
    if (/{{\s*[^}]+\s*}}/.test(renderedPreview)) {
      issues.push('Rendered preview still contains unreplaced placeholders.');
    }

    return {
      template_id: template.id,
      name: template.name,
      category: template.category,
      enabled: template.enabled,
      valid: issues.length === 0,
      issues,
      warnings,
      metrics: {
        body_length: bodyLength,
        declared_variables: declaredVariables.length,
        body_variables: bodyVariables.length
      }
    };
  }

  /**
   * Validate all templates and return production readiness summary.
   */
  validateAllTemplatesForProduction(options: Record<string, any> = {}) {
    const validations = this.getAll().map((template: any) => this.validateTemplateForProduction(template.id, options));
    const invalidTemplates = validations.filter((item: any) => !item.valid).length;

    return {
      summary: {
        total_templates: validations.length,
        valid_templates: validations.length - invalidTemplates,
        invalid_templates: invalidTemplates,
        checked_at: new Date().toISOString()
      },
      templates: validations
    };
  }
}

// Export singleton instance
export default new MessageTemplateService();

