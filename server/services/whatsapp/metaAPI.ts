export * from './metaAPITypes.js';
export { createMetaAPIClient, sendTemplateMessage } from './metaAPIHelpers.js';
import axios, { AxiosInstance, AxiosError } from 'axios';
import { META_API_TIMEOUT_MS, META_GRAPH_BASE_URL } from './metaAPI.constants.js';
import type { MetaAPIConfig, SendMessagePayload, MessageResponse, MessageStatus, MediaUploadResponse, WebhookEvent } from './metaAPITypes.js';

export class MetaAPIClient {
  private client: AxiosInstance;
  private config: MetaAPIConfig;
  private readonly BASE_URL = META_GRAPH_BASE_URL;

  constructor(config: MetaAPIConfig) {
    if (!config.accessToken || !config.phoneNumberId) {
      throw new Error('Meta API config incomplete: accessToken and phoneNumberId required');
    }

    this.config = {
      apiVersion: 'v17.0',
      timeout: META_API_TIMEOUT_MS,
      ...config,
    };

    this.client = axios.create({
      baseURL: `${this.BASE_URL}/${this.config.apiVersion}`,
      timeout: this.config.timeout,
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Send text message
   */
  public async sendMessage(toPhoneNumber: string, messageText: string): Promise<string> {
    try {
      const { hasWhatsAppConsent } = await import('./consentManager.js');
      if (!(await hasWhatsAppConsent(toPhoneNumber))) {
        console.warn(`[Meta API] Blocked message to ${toPhoneNumber} due to opt-out status.`);
        return 'blocked_no_consent';
      }

      const payload: SendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhoneNumber,
        type: 'text',
        text: {
          body: messageText,
        },
      };

      const response = await this.client.post<MessageResponse>(
        `/${this.config.phoneNumberId}/messages`,
        payload
      );

      const messageId = response.data.messages[0]?.id;
      console.log(`[Meta API] Message sent: ${messageId} to ${toPhoneNumber}`);

      return messageId;
    } catch (error: any) {
      console.error('[Meta API] Error sending message:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Send message with template
   */
  public async sendTemplate(
    toPhoneNumber: string,
    templateName: string,
    parameters?: string[],
    languageCode = 'en'
  ): Promise<string> {
    try {
      const { hasWhatsAppConsent } = await import('./consentManager.js');
      if (!(await hasWhatsAppConsent(toPhoneNumber))) {
        console.warn(`[Meta API] Blocked template to ${toPhoneNumber} due to opt-out status.`);
        return 'blocked_no_consent';
      }

      const payload: SendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhoneNumber,
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
          ...(parameters && {
            components: [
              {
                type: 'body',
                parameters: parameters.map((param: any) => ({
                  type: 'text',
                  text: param,
                })),
              },
            ],
          }),
        },
      };

      const response = await this.client.post<MessageResponse>(
        `/${this.config.phoneNumberId}/messages`,
        payload
      );

      return response.data.messages[0]?.id;
    } catch (error: any) {
      console.error('[Meta API] Error sending template:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Send image
   */
  public async sendImage(toPhoneNumber: string, imageUrl: string): Promise<string> {
    try {
      const { hasWhatsAppConsent } = await import('./consentManager.js');
      if (!(await hasWhatsAppConsent(toPhoneNumber))) {
        console.warn(`[Meta API] Blocked image to ${toPhoneNumber} due to opt-out status.`);
        return 'blocked_no_consent';
      }

      const payload: SendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhoneNumber,
        type: 'image',
        image: {
          link: imageUrl,
        },
      };

      const response = await this.client.post<MessageResponse>(
        `/${this.config.phoneNumberId}/messages`,
        payload
      );

      return response.data.messages[0]?.id;
    } catch (error: any) {
      console.error('[Meta API] Error sending image:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Send document
   */
  public async sendDocument(
    toPhoneNumber: string,
    documentUrl: string,
    filename?: string
  ): Promise<string> {
    try {
      const { hasWhatsAppConsent } = await import('./consentManager.js');
      if (!(await hasWhatsAppConsent(toPhoneNumber))) {
        console.warn(`[Meta API] Blocked document to ${toPhoneNumber} due to opt-out status.`);
        return 'blocked_no_consent';
      }

      const payload: SendMessagePayload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhoneNumber,
        type: 'document',
        document: {
          link: documentUrl,
        },
      };

      const response = await this.client.post<MessageResponse>(
        `/${this.config.phoneNumberId}/messages`,
        payload
      );

      return response.data.messages[0]?.id;
    } catch (error: any) {
      console.error('[Meta API] Error sending document:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Get message status
   */
  public async getMessageStatus(messageId: string): Promise<MessageStatus> {
    try {
      const response = await this.client.get<any>(`/${messageId}`);

      return {
        id: messageId,
        status: response.data.status,
        timestamp: response.data.timestamp,
        recipient_id: response.data.recipient_id,
        error: response.data.error,
      };
    } catch (error: any) {
      console.error('[Meta API] Error getting message status:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Upload media for reuse
   */
  public async uploadMedia(
    fileBuffer: Buffer,
    mimeType: string,
    filename: string
  ): Promise<MediaUploadResponse> {
    try {
      const formData = new FormData();
      const blob = new Blob([fileBuffer as unknown as BlobPart], { type: mimeType });
      formData.append('file', blob, filename);
      formData.append('type', mimeType);

      const response = await this.client.post<{ id: string }>(
        `/${this.config.phoneNumberId}/media`,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        }
      );

      return {
        id: response.data.id,
        url: `${this.BASE_URL}/${this.config.apiVersion}/${response.data.id}`,
      };
    } catch (error: any) {
      console.error('[Meta API] Error uploading media:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Download media
   */
  public async downloadMedia(mediaId: string): Promise<Buffer> {
    try {
      const response = await this.client.get(`/${mediaId}`, {
        responseType: 'arraybuffer',
      });

      return Buffer.from(response.data);
    } catch (error: any) {
      console.error('[Meta API] Error downloading media:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Verify webhook
   */
  public verifyWebhook(mode: string, challenge: string, verifyToken: string): string | null {
    if (mode === 'subscribe' && verifyToken === this.config.webhookVerifyToken) {
      console.log('[Meta API] Webhook verified');
      return challenge;
    }
    console.warn('[Meta API] Webhook verification failed');
    return null;
  }

  /**
   * Parse webhook event
   */
  public parseWebhookEvent(body: unknown): WebhookEvent {
    return body as WebhookEvent;
  }

  /**
   * Get business account info
   */
  public async getAccountInfo(): Promise<unknown> {
    try {
      if (!this.config.businessAccountId) {
        throw new Error('businessAccountId is required for getAccountInfo()');
      }

      const response = await this.client.get(`/${this.config.businessAccountId}`);
      return response.data;
    } catch (error: any) {
      console.error('[Meta API] Error getting account info:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Get phone number info
   */
  public async getPhoneNumberInfo(): Promise<any> {
    try {
      const response = await this.client.get(`/${this.config.phoneNumberId}`);
      return response.data;
    } catch (error: any) {
      console.error('[Meta API] Error getting phone number info:', error);
      throw this.handleError(error);
    }
  }

  /**
   * Handle API errors
   */
  private handleError(error: unknown): Error {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<{ error?: { code?: number; message?: string } }>;

      if (axiosError.response?.data?.error) {
        const errorData = axiosError.response.data.error;
        return new Error(
          `Meta API Error [${errorData.code}]: ${errorData.message || 'Unknown error'}`
        );
      }
    }

    return error instanceof Error ? error : new Error('Unknown error occurred');
  }

  /**
   * Get API statistics
   */
  public getStats(): {
    apiVersion: string;
    businessAccountId?: string;
    phoneNumberId: string;
  } {
    return {
      apiVersion: this.config.apiVersion!,
      businessAccountId: this.config.businessAccountId,
      phoneNumberId: this.config.phoneNumberId,
    };
  }
}

/**
 * Factory function
 */
