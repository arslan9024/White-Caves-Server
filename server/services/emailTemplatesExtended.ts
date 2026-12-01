import { wrapInBrandedTemplate, type EmailTemplate } from './emailService.js';

export const emailTemplatesExtended = {
  viewingConfirmation: (
    name: string,
    propertyTitle: string,
    dateTime: string,
    agentName: string
  ): EmailTemplate => ({
    subject: `Viewing Confirmed: ${propertyTitle}`,
    text: `Hi ${name},\n\nYour viewing is confirmed.\n\nProperty: ${propertyTitle}\nDate/Time: ${dateTime}\nAgent: ${agentName}\n\nSee you there!\nWhite Caves Team`,
    html: wrapInBrandedTemplate(
      `
      <h2>Viewing Confirmed ✅</h2>
      <p>Hi ${name}, your property viewing has been confirmed:</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0;">
        <tr><td style="padding:8px 0; color:#718096;">Property</td><td style="padding:8px 0; font-weight:600;">${propertyTitle}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Date & Time</td><td style="padding:8px 0; font-weight:600;">${dateTime}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Your Agent</td><td style="padding:8px 0; font-weight:600;">${agentName}</td></tr>
      </table>
      <p>Your agent will meet you at the property. Please arrive 5 minutes early.</p>
      <a href="https://whitecaves.com/viewings" class="cta">Manage Viewings →</a>
    `,
      { preheader: `Your viewing for ${propertyTitle} is confirmed for ${dateTime}` }
    ),
  }),

  documentReady: (name: string, documentType: string, documentTitle: string): EmailTemplate => ({
    subject: `Your ${documentType} is Ready for Review`,
    text: `Hi ${name},\n\nYour document "${documentTitle}" (${documentType}) is ready for review.\n\nPlease log in to your White Caves portal to view and sign it.\n\nBest,\nWhite Caves Team`,
    html: wrapInBrandedTemplate(`
      <h2>Document Ready 📄</h2>
      <p>Hi ${name}, your document is ready for review:</p>
      <div style="background:#f7f8fa; padding:16px; border-radius:8px; margin:16px 0;">
        <strong>${documentTitle}</strong><br>
        <span style="color:#718096;">Type: ${documentType}</span>
      </div>
      <p>Please review and sign the document at your earliest convenience.</p>
      <a href="https://whitecaves.com/documents" class="cta">Review Document →</a>
    `),
  }),

  paymentReminder: (
    name: string,
    amount: string,
    description: string,
    dueDate: string
  ): EmailTemplate => ({
    subject: `Payment Reminder: ${amount} due ${dueDate}`,
    text: `Dear ${name},\n\nFriendly reminder: your payment of ${amount} for ${description} is due on ${dueDate}.\n\nPlease contact us if you need assistance.\n\nBest,\nWhite Caves Team`,
    html: wrapInBrandedTemplate(`
      <h2>Payment Reminder</h2>
      <p>Dear ${name}, a friendly reminder about your upcoming payment:</p>
      <div style="background:#fff5f5; padding:16px; border-radius:8px; margin:16px 0; border-left:4px solid #e53e3e;">
        <strong style="font-size:20px; color:#e53e3e;">${amount}</strong><br>
        <span style="color:#718096;">${description}</span><br>
        <span style="color:#2d3748; font-weight:600;">Due: ${dueDate}</span>
      </div>
      <p>Please ensure timely payment to avoid any service disruption.</p>
      <a href="https://whitecaves.com/payments" class="cta">Make Payment →</a>
    `),
  }),

  reraExpiry: (
    name: string,
    brnNumber: string,
    expiryDate: string,
    daysRemaining: string
  ): EmailTemplate => ({
    subject: `⚠️ RERA License Expiry Alert: BRN ${brnNumber}`,
    text: `Dear ${name},\n\nYour RERA license (BRN ${brnNumber}) expires in ${daysRemaining} days on ${expiryDate}.\n\nPlease initiate renewal immediately.\n\nWhite Caves Compliance Team`,
    html: wrapInBrandedTemplate(`
      <h2>⚠️ RERA License Expiry Alert</h2>
      <p>Dear ${name}, your RERA license requires attention:</p>
      <div style="background:#fffbeb; padding:16px; border-radius:8px; margin:16px 0; border-left:4px solid #d69e2e;">
        <strong>BRN: ${brnNumber}</strong><br>
        <span style="color:#d69e2e; font-size:18px; font-weight:600;">Expires in ${daysRemaining} days</span><br>
        <span style="color:#718096;">Expiry Date: ${expiryDate}</span>
      </div>
      <p>Please initiate renewal to avoid service disruption. Our compliance team can assist.</p>
      <a href="https://whitecaves.com/compliance" class="cta">Start Renewal →</a>
    `),
  }),

  leadAssigned: (
    agentName: string,
    leadName: string,
    leadEmail: string,
    source: string
  ): EmailTemplate => ({
    subject: `New Lead Assigned: ${leadName}`,
    text: `Hi ${agentName},\n\nA new lead has been assigned to you:\n\nName: ${leadName}\nEmail: ${leadEmail}\nSource: ${source}\n\nPlease follow up within 24 hours.\n\nWhite Caves CRM`,
    html: wrapInBrandedTemplate(
      `
      <h2>New Lead Assigned 🏠</h2>
      <p>Hi ${agentName}, a new lead has been assigned to you:</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0;">
        <tr><td style="padding:8px 0; color:#718096; width:120px;">Name</td><td style="padding:8px 0; font-weight:600;">${leadName}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Email</td><td style="padding:8px 0;">${leadEmail || 'Not provided'}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Source</td><td style="padding:8px 0;"><span style="background:#C9A84C; color:#fff; padding:2px 10px; border-radius:12px; font-size:13px;">${source}</span></td></tr>
      </table>
      <p style="color:#e53e3e; font-weight:600;">⚡ Please follow up within 24 hours for best conversion rates.</p>
      <a href="https://whitecaves.com/crm/leads" class="cta">View Lead in CRM →</a>
    `,
      { preheader: `New lead ${leadName} has been assigned to you` }
    ),
  }),

  contractSigned: (
    clientName: string,
    propertyTitle: string,
    contractRef: string,
    startDate: string
  ): EmailTemplate => ({
    subject: `Contract Signed: ${propertyTitle} ✅`,
    text: `Dear ${clientName},\n\nYour tenancy contract has been successfully signed.\n\nProperty: ${propertyTitle}\nContract Ref: ${contractRef}\nStart Date: ${startDate}\n\nCongratulations! Welcome to your new home.\n\nWhite Caves Team`,
    html: wrapInBrandedTemplate(
      `
      <h2>Contract Signed Successfully ✅</h2>
      <p>Dear ${clientName}, congratulations! Your tenancy contract has been fully executed.</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0;">
        <tr><td style="padding:8px 0; color:#718096; width:130px;">Property</td><td style="padding:8px 0; font-weight:600;">${propertyTitle}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Contract Ref</td><td style="padding:8px 0; font-weight:600;">${contractRef}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Start Date</td><td style="padding:8px 0; font-weight:600;">${startDate}</td></tr>
      </table>
      <p>Your signed contract copy is available in your portal. Welcome to your new home!</p>
      <a href="https://whitecaves.com/contracts" class="cta">View Contract →</a>
    `,
      { preheader: `Your contract for ${propertyTitle} is now fully signed` }
    ),
  }),

  viewingCancelled: (
    clientName: string,
    propertyTitle: string,
    dateTime: string,
    agentName: string
  ): EmailTemplate => ({
    subject: `Viewing Cancelled: ${propertyTitle}`,
    text: `Dear ${clientName},\n\nYour viewing of ${propertyTitle} scheduled for ${dateTime} has been cancelled.\n\nPlease contact ${agentName} to reschedule.\n\nWhite Caves Team`,
    html: wrapInBrandedTemplate(
      `
      <h2>Viewing Cancelled</h2>
      <p>Dear ${clientName}, your property viewing has been cancelled:</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0;">
        <tr><td style="padding:8px 0; color:#718096; width:120px;">Property</td><td style="padding:8px 0; font-weight:600;">${propertyTitle}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Was Scheduled</td><td style="padding:8px 0;">${dateTime}</td></tr>
        <tr><td style="padding:8px 0; color:#718096;">Your Agent</td><td style="padding:8px 0;">${agentName}</td></tr>
      </table>
      <p>Please contact your agent to arrange a new viewing at a convenient time.</p>
      <a href="https://whitecaves.com/viewings" class="cta">Reschedule Viewing →</a>
    `,
      { preheader: `Your viewing of ${propertyTitle} has been cancelled` }
    ),
  }),
};
