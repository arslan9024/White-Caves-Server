/**
 * Meta Business API Client - WhatsApp Business Official Integration
 * Handles: Message sending, media upload, webhook integration, status tracking
 * Requirements: Meta Business Account, WhatsApp Business App credentials
 */

import axios, { AxiosInstance, AxiosError } from 'axios';

export interface MetaAPIConfig {
  accessToken: string; // Permanent access token from Meta
  businessAccountId?: string; // Optional: needed only for account-info lookup paths
  phoneNumberId: string; // WhatsApp Business Phone Number ID
  webhookVerifyToken?: string; // For webhook verification
  apiVersion?: string; // Default: v17.0
  timeout?: number; // Default: 30000ms
}

export interface SendMessagePayload {
  messaging_product: 'whatsapp';
  recipient_type: 'individual' | 'group';
  to: string; // Recipient phone number (prefixed with country code)
  type: 'text' | 'image' | 'document' | 'template';
  text?: {
    body: string;
  };
  image?: {
    link: string; // URL to image
  };
  document?: {
    link: string; // URL to document
  };
  template?: {
    name: string;
    language: { code: string };
    components?: Array<{
      type: string;
      parameters: Array<{ type: string; text?: string }>;
    }>;
  };
}

export interface MessageResponse {
  messages: Array<{
    id: string; // Message ID
    message_status: string;
  }>;
  contacts: Array<{
    input: string;
    wa_id: string;
  }>;
}

export interface MessageStatus {
  id: string;
  status: 'accepted' | 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  recipient_id?: string;
  error?: {
    code: number;
    message: string;
  };
}

export interface MediaUploadResponse {
  id: string; // Media ID
  url: string; // URL to access media
}

export interface WebhookEvent {
  entry: Array<{
    changes: Array<{
      value: {
        messaging_product: 'whatsapp';
        metadata: {
          display_phone_number: string;
          phone_number_id: string;
        };
        messages?: Array<{
          from: string;
          id: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          image?: { id: string; mime_type: string };
          document?: { id: string; filename: string; mime_type: string };
          audio?: { id: string; mime_type: string };
          video?: { id: string; mime_type: string };
        }>;
        statuses?: Array<{
          id: string;
          status: MessageStatus['status'];
          timestamp: string;
          recipient_id: string;
          errors?: Array<{ code: number; message: string }>;
        }>;
        contacts?: Array<{
          profile?: { name?: string };
          wa_id?: string;
        }>;
      };
    }>;
  }>;
}

/**
 * Meta API Client
 */
