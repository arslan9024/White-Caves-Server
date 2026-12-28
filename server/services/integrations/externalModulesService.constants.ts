export const EXTERNAL_MODULE_ROUTES = {
  HENRY_ARCHIVE: '/api/records/archive',
  HENRY_HEALTH: '/health',
  LINDA_STATUS: '/api/linda/status',
  LINDA_SEND: '/api/send',
  LINDA_BROADCAST: '/api/broadcast',
} as const;

export const EXTERNAL_MODULE_DEFAULT_URLS = {
  LINDA_BASE: 'http://127.0.0.1:3200',
  HENRY_BASE: 'http://127.0.0.1:5100',
} as const;
