/**
 * @file driveInventory.constants.ts
 * @description Canonical Google Drive API scopes and URL templates for Henry Drive Inventory.
 */

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'] as const;

export const GOOGLE_DRIVE_URLS = {
  FOLDER_BASE: 'https://drive.google.com/drive/folders',
  UC_EXPORT_VIEW: 'https://drive.google.com/uc?export=view&id=',
} as const;
