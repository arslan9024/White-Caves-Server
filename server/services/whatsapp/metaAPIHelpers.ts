import { MetaAPIClient } from './metaAPI.js';
import type { MetaAPIConfig, MessageResponse } from './metaAPITypes.js';

export function createMetaAPIClient(config: MetaAPIConfig): MetaAPIClient {
  return new MetaAPIClient(config);
}

/**
 * High-level helper to send a WhatsApp template message
 */
export async function sendTemplateMessage(
  toPhoneNumber: string,
  templateName: string,
  languageCode = 'en',
  bodyParams: string[] = []
): Promise<{ messageId: string }> {
  const token =
    process.env.META_WA_ACCESS_TOKEN ||
    process.env.META_ACCESS_TOKEN ||
    process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId =
    process.env.META_WA_PHONE_NUMBER_ID ||
    process.env.META_PHONE_NUMBER_ID ||
    process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return { messageId: `wmid-mock-${Date.now()}-${Math.floor(Math.random() * 1000)}` };
  }

  const client = createMetaAPIClient({
    accessToken: token,
    phoneNumberId,
  });

  const messageId = await client.sendTemplate(toPhoneNumber, templateName, bodyParams, languageCode);
  return { messageId: messageId || `wmid-${Date.now()}` };
}

