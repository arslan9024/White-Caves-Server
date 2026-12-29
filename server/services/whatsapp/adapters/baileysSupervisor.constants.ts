/**
 * @file server/services/whatsapp/adapters/baileysSupervisor.constants.ts
 * @description Constants for the Baileys WebSocket WhatsApp transport adapter.
 * @governance AEG-042 (Single Source of Truth), TURING-SSOT-021
 */

export const BAILEYS_AUTH_DIR_NAME = '.baileys_auth';
export const BAILEYS_SUPERVISOR_NAME = 'BaileysSupervisor';
export const BAILEYS_DEFAULT_JID_SUFFIX = '@s.whatsapp.net';
export const BAILEYS_DISCONNECT_REASON_INIT = 'NOT_INITIALIZED';
export const BAILEYS_DISCONNECT_REASON_LOGGED_OUT = 'LOGGED_OUT';
export const BAILEYS_DISCONNECT_REASON_CLOSED = 'CONNECTION_CLOSED';
