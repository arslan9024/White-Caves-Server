export class KycPdfMergeError extends Error {
  readonly statusCode = 400 as const;
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'KycPdfMergeError';
    this.code = code;
  }
}
