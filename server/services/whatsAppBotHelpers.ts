// @ts-nocheck
export function isRetryableErrorHelper(svc: any, error: unknown): boolean {
    if (!(error instanceof Error)) {
      return true;
    }

    const normalized = error.message.toLowerCase();
    return (
      normalized.includes('timeout') ||
      normalized.includes('rate') ||
      normalized.includes('429') ||
      normalized.includes('503') ||
      normalized.includes('network') ||
      normalized.includes('econn')
    );
  }

export function getRetryDelayMsHelper(svc: any, attempt: number): number {
    if (process.env.NODE_ENV === 'test') {
      return 0;
    }

    return svc.baseRetryDelayMs * attempt;
  }

export function parsePositiveIntHelper(svc: any, 
    raw: string | undefined,
    fallback: number,
    min: number,
    max: number
  ): number {
    if (!raw) {
      return fallback;
    }

    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      return fallback;
    }

    return Math.max(min, Math.min(max, parsed));
  }

export function assertValidPhoneNumberHelper(svc: any, phoneNumber: string): void {
    if (!phoneNumber || !phoneNumber.trim()) {
      throw new Error('phoneNumber is required');
    }
  }

export function assertValidMessageBodyHelper(svc: any, message: string): void {
    if (!message || !message.trim()) {
      throw new Error('message body is required');
    }
  }

export function assertValidTemplateNameHelper(svc: any, templateName: string): void {
    if (!templateName || !templateName.trim()) {
      throw new Error('templateName is required');
    }
  }

export function recordSendFailureHelper(svc: any, error: unknown): void {
    svc.stats.failedSends += 1;
    svc.stats.lastFailureMessage = svc.getErrorMessage(error);
  }

export function getErrorMessageHelper(svc: any, error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return typeof error === 'string' ? error : 'Unknown error';
  }

export async function delayHelper(svc: any, ms: number): Promise<void> {
    if (ms <= 0) {
      return;
    }

    await new Promise(resolve => setTimeout(resolve, ms));
  }
