export const GOOGLE_DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
export const googleDriveExportViewUrl = (fileId: string): string =>
  `https://drive.google.com/uc?export=view&id=${fileId}`;
