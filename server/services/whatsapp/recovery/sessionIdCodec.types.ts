export class SessionIdValidationError extends Error {
  public readonly code = 'INVALID_SESSION_ID' as const;
  public readonly maskedInput: string;

  constructor(message: string, maskedInput: string) {
    super(message);
    this.name = 'SessionIdValidationError';
    this.maskedInput = maskedInput;
  }
}
