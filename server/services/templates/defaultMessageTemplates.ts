// @ts-nocheck
    // Default templates - can be stored in DB later
    export const DEFAULT_MESSAGE_TEMPLATES = {
      screening_result: {
        id: 'screening_result',
        name: 'Screening Result Notification',
        category: 'screening',
        body: `Hi {{candidate_name}}, 👋

We've reviewed your resume for the {{job_title}} position.

📊 *Your Assessment Results:*
• *Overall Score:* {{overall_score}}/100 ({{screening_status}})
• *Skills Match:* {{skills_score}}/100
• *Experience:* {{experience_score}}/100
• *Education:* {{education_score}}/100
• *Cultural Fit:* {{cultural_fit_score}}/100
• *Location Match:* {{location_match_score}}/100

💡 *Feedback:*
{{feedback}}

🎯 *Next Steps:*
{{next_action}}

If you have any questions, feel free to reply to this message.

— Recruitment Team`,
        variables: [
          'candidate_name',
          'job_title',
          'overall_score',
          'screening_status',
          'skills_score',
          'experience_score',
          'education_score',
          'cultural_fit_score',
          'location_match_score',
          'feedback',
          'next_action'
        ],
        enabled: true
      },

      interview_invitation: {
        id: 'interview_invitation',
        name: 'Interview Invitation',
        category: 'interview',
        body: `Congratulations {{candidate_name}}! 🎉

You've been selected to interview for the {{job_title}} position.

📅 *Interview Details:*
• *Position:* {{job_title}}
• *Type:* {{interview_type}}
• *Duration:* {{interview_duration}} minutes

⏰ *Available Times:*
{{available_times}}

🔗 *Meeting Link:*
{{meeting_link}}

Please reply with your preferred time, or reply "HELP" if you have questions.

— Recruitment Team`,
        variables: [
          'candidate_name',
          'job_title',
          'interview_type',
          'interview_duration',
          'available_times',
          'meeting_link'
        ],
        enabled: true
      },

      interview_reminder: {
        id: 'interview_reminder',
        name: 'Interview Reminder',
        category: 'reminder',
        body: `Reminder {{candidate_name}}: Your interview is tomorrow! ⏰

📅 *Date & Time:* {{interview_date}} at {{interview_time}}
🔗 *Link:* {{meeting_link}}
⏱️ *Duration:* {{interview_duration}} minutes

Please confirm your attendance by replying "YES" or "CONFIRM"

See you soon! 👋

— Recruitment Team`,
        variables: [
          'candidate_name',
          'interview_date',
          'interview_time',
          'meeting_link',
          'interview_duration'
        ],
        enabled: true
      },

      offer_letter: {
        id: 'offer_letter',
        name: 'Job Offer',
        category: 'offer',
        body: `Great News {{candidate_name}}! 🎊

We are pleased to offer you the position of *{{job_title}}* at {{company_name}}.

💼 *Position Details:*
• *Title:* {{job_title}}
• *Department:* {{department}}
• *Start Date:* {{start_date}}
• *Salary:* {{salary}}

🎯 *Next Steps:*
1. Reply "ACCEPT" to confirm
2. We'll send detailed offer via email
3. Onboarding begins {{start_date}}

Congratulations! 🎉

— Recruitment Team`,
        variables: [
          'candidate_name',
          'job_title',
          'company_name',
          'department',
          'start_date',
          'salary'
        ],
        enabled: true
      },

      onboarding_welcome: {
        id: 'onboarding_welcome',
        name: 'Onboarding Welcome',
        category: 'onboarding',
        body: `Welcome to {{company_name}}, {{candidate_name}}! 🎉

Your onboarding for the *{{job_title}}* role starts on *{{start_date}}*.

📋 *Your First-Day Checklist:*
{{checklist_items}}

🤝 *Buddy Support:*
{{buddy_name}}

📚 *Training Modules:*
{{training_modules}}

If you need any help before day one, reply to this message.

— Recruitment Team`,
        variables: [
          'candidate_name',
          'company_name',
          'job_title',
          'start_date',
          'checklist_items',
          'buddy_name',
          'training_modules'
        ],
        enabled: true
      },

      rejection_notification: {
        id: 'rejection_notification',
        name: 'Rejection Notification',
        category: 'screening',
        body: `Hi {{candidate_name}},

Thank you for applying for the {{job_title}} position. We appreciate your interest in our company.

After careful review, we've decided to move forward with other candidates whose qualifications more closely match our current needs.

We encourage you to apply again in the future when there's a better match.

Best of luck with your job search! 🤝

— Recruitment Team`,
        variables: [
          'candidate_name',
          'job_title'
        ],
        enabled: true
      },

      follow_up: {
        id: 'follow_up',
        name: 'Follow-up Message',
        category: 'follow_up',
        body: `Hi {{candidate_name}},

Just checking in regarding your application for {{job_title}}.

We're still reviewing applications and will get back to you with an update by {{expected_date}}.

In the meantime, feel free to reach out if you have any questions!

— Recruitment Team`,
        variables: [
          'candidate_name',
          'job_title',
          'expected_date'
        ],
        enabled: true
      }
    };
