import type { Channel } from './cadenceTypesAndCore.js';

// ─── MESSAGE TEMPLATES ─────────────────────────────────────────────────
// Template content for each channel × cadence step
// Variables: {{name}}, {{agent}}, {{property}}, {{company}}, {{link}}

export interface MessageTemplate {
  key: string;
  channel: Channel;
  subject?: string; // email only
  body: string;
  variables: string[];
}

export const MESSAGE_TEMPLATES: Record<string, MessageTemplate> = {
  // ── Hot ──
  hot_initial_whatsapp: {
    key: 'hot_initial_whatsapp',
    channel: 'whatsapp',
    body: "Hi {{name}} 👋 This is {{agent}} from White Caves Real Estate. I saw you're interested in properties — I'd love to help! Are you available for a quick chat today?",
    variables: ['name', 'agent'],
  },
  hot_property_details_email: {
    key: 'hot_property_details_email',
    channel: 'email',
    subject: '{{name}}, here are the properties matching your criteria',
    body: "Dear {{name}},\n\nThank you for your interest in Dubai real estate. Based on your preferences, I've curated a selection of properties I think you'll love.\n\n{{property}}\n\nWould you like to schedule a viewing? I'm available this week.\n\nBest regards,\n{{agent}}\nWhite Caves Real Estate",
    variables: ['name', 'agent', 'property'],
  },
  hot_call_schedule: {
    key: 'hot_call_schedule',
    channel: 'call',
    body: 'Call script: Introduce yourself, confirm property interest, offer to schedule an in-person or virtual viewing. Discuss budget range and preferred areas.',
    variables: ['name', 'agent', 'property'],
  },
  hot_followup_whatsapp: {
    key: 'hot_followup_whatsapp',
    channel: 'whatsapp',
    body: "Hi {{name}}, just following up! Did you get a chance to look at the properties I sent? I have a few more options that just came on the market 🏠 Let me know if you'd like to schedule a viewing.",
    variables: ['name', 'agent'],
  },

  // ── Warm ──
  warm_initial_whatsapp: {
    key: 'warm_initial_whatsapp',
    channel: 'whatsapp',
    body: "Hello {{name}}! I'm {{agent}} from White Caves. I noticed you're exploring the Dubai property market. I'd love to share some listings that match your interests. What areas are you considering?",
    variables: ['name', 'agent'],
  },
  warm_market_update_email: {
    key: 'warm_market_update_email',
    channel: 'email',
    subject: 'Dubai Market Update — New listings for you, {{name}}',
    body: "Dear {{name}},\n\nHere's your weekly Dubai property market update with listings matching your criteria:\n\n{{property}}\n\nPrices have been favorable lately. Would you like to explore any of these?\n\nBest,\n{{agent}}\nWhite Caves Real Estate",
    variables: ['name', 'agent', 'property'],
  },
  warm_check_in_whatsapp: {
    key: 'warm_check_in_whatsapp',
    channel: 'whatsapp',
    body: "Hi {{name}}, hope you're well! Just checking in — any updates on your property search? I have some new listings I think you'll find interesting. Want me to send them over?",
    variables: ['name'],
  },
  warm_call_consultation: {
    key: 'warm_call_consultation',
    channel: 'call',
    body: 'Call script: Offer a free property consultation. Ask about timeline, budget updates, area preferences. Position yourself as a market advisor, not a salesperson.',
    variables: ['name', 'agent'],
  },

  // ── Cold ──
  cold_initial_email: {
    key: 'cold_initial_email',
    channel: 'email',
    subject: "Discover Dubai's best property opportunities, {{name}}",
    body: "Dear {{name}},\n\nI'm {{agent}} from White Caves Real Estate. Whether you're looking to invest or find your dream home, Dubai's market offers exceptional value right now.\n\nI'd love to understand your goals and share relevant opportunities.\n\nNo pressure — just let me know if you'd like to chat.\n\nWarm regards,\n{{agent}}",
    variables: ['name', 'agent'],
  },
  cold_value_whatsapp: {
    key: 'cold_value_whatsapp',
    channel: 'whatsapp',
    body: "Hi {{name}}, quick market insight: Dubai property prices in select areas have grown 15% this year. If you're considering an investment, now might be a good time. Happy to share some options!",
    variables: ['name'],
  },
  cold_reengagement_email: {
    key: 'cold_reengagement_email',
    channel: 'email',
    subject: "New price drops in Dubai — {{name}}, don't miss out",
    body: "Dear {{name}},\n\nSome exciting developments in the Dubai property market:\n\n• Several premium properties have reduced their asking prices\n• New off-plan launches with attractive payment plans\n• Golden Visa eligibility on select properties\n\nWould any of these interest you? I'm here to help whenever you're ready.\n\nBest,\n{{agent}}",
    variables: ['name', 'agent'],
  },
  cold_archive_email: {
    key: 'cold_archive_email',
    channel: 'email',
    subject: 'Still interested in Dubai property, {{name}}?',
    body: "Dear {{name}},\n\nI haven't heard from you in a while and wanted to check if you're still exploring the Dubai property market.\n\nIf your plans have changed, no worries at all! I'll keep your profile on file in case anything interesting comes up.\n\nIf you'd like to stay updated, just reply to this email and I'll keep you in the loop.\n\nAll the best,\n{{agent}}",
    variables: ['name', 'agent'],
  },

  // ── New Lead 7-Day Nurture ──
  new_lead_nurture_d1: {
    key: 'new_lead_nurture_d1',
    channel: 'whatsapp',
    body: 'Hi {{name}} 👋 Thanks for contacting White Caves. We received your request. An expert advisor is looking into properties matching your needs now. Do you prefer WhatsApp or call?',
    variables: ['name'],
  },
  new_lead_nurture_d3: {
    key: 'new_lead_nurture_d3',
    channel: 'email',
    subject: 'Curated properties matching your search',
    body: 'Dear {{name}},\n\nHere are some of our latest exclusive property listings in Dubai. I would love to schedule a private tour for you.\n\nBest,\n{{agent}}',
    variables: ['name', 'agent'],
  },
  new_lead_nurture_d7: {
    key: 'new_lead_nurture_d7',
    channel: 'call',
    body: 'Call script: Check in with new lead on property search progress. Offer free market consultation.',
    variables: ['name'],
  },

  // ── Lease Renewal 90-Day ──
  lease_renewal_90d: {
    key: 'lease_renewal_90d',
    channel: 'email',
    subject: 'Lease Renewal Notice — 90 Days Remaining',
    body: 'Dear {{name}},\n\nYour lease agreement with White Caves expires in 90 days. Please let us know if you wish to renew or vacate.\n\nBest regards,\nWhite Caves Team',
    variables: ['name'],
  },
  lease_renewal_60d: {
    key: 'lease_renewal_60d',
    channel: 'email',
    subject: 'Action Required: Lease Renewal — 60 Days Remaining',
    body: 'Dear {{name}},\n\nThis is a follow-up regarding your upcoming lease expiration in 60 days. We need your formal renewal decision.\n\nBest regards,\nWhite Caves Team',
    variables: ['name'],
  },
  lease_renewal_30d: {
    key: 'lease_renewal_30d',
    channel: 'whatsapp',
    body: 'Hi {{name}}, your lease expires in 30 days. We urgently need your response regarding renewal. Please call us ASAP.',
    variables: ['name'],
  },
  lease_renewal_7d: {
    key: 'lease_renewal_7d',
    channel: 'call',
    body: 'Call script: Final reminder for lease renewal. Urgently confirm decision or prepare move-out inspection.',
    variables: ['name'],
  },

  // ── Post Viewing 48-Hour ──
  post_viewing_30m: {
    key: 'post_viewing_30m',
    channel: 'whatsapp',
    body: 'Hi {{name}}, thanks for viewing the property today! What did you think? Let me know if you would like to make an offer or see more.',
    variables: ['name'],
  },
  post_viewing_48h: {
    key: 'post_viewing_48h',
    channel: 'email',
    subject: 'Feedback on your recent property viewing',
    body: 'Dear {{name}},\n\nThank you for taking the time to view properties with us. I would appreciate any feedback you have. Let me know if you want to proceed with an offer.\n\nBest regards,\n{{agent}}',
    variables: ['name', 'agent'],
  },
};
