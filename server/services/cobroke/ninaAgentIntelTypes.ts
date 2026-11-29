export interface ExtractedPropertyLead {
  type: 'LANDLORD' | 'TENANT' | 'BUYER' | 'SELLER' | 'UNKNOWN';
  dealType: 'LEASING' | 'SALE';
  community?: string;
  cluster?: string;
  unitOrVilla?: string;
  bedrooms?: number;
  phoneE164?: string;
  email?: string;
  ownerName?: string;
  rawSnippet: string;
}

export interface PartnerAgentConversationAnalysis {
  partnerName: string;
  partnerPhoneE164: string;
  totalMessagesAnalyzed: number;
  extractedLeads: ExtractedPropertyLead[];
  extractedEmails: string[];
  extractedPhones: string[];
  coHuntingSummary: {
    landlordsFound: number;
    tenantsFound: number;
    sellersFound: number;
    buyersFound: number;
  };
}

export interface CrossChannelCampaignBatchPayload {
  campaignName: string;
  sourcePartner: string;
  leads: ExtractedPropertyLead[];
  dispatchWhatsapp: boolean;
  dispatchEmail: boolean;
  whatsappSimDigits?: string; // e.g. '971589969886' (Hunter 04)
}

export interface CampaignDispatchResult {
  campaignId: string;
  totalLeads: number;
  whatsappQueued: number;
  emailsQueued: number;
  status: 'DISPATCHED' | 'QUEUED' | 'SIMULATED';
  timestamp: string;
}
