export type AuditErrorCode =
  | 'invalid-url'
  | 'blocked-url'
  | 'robots-blocked'
  | 'timeout'
  | 'http-error'
  | 'unsupported-content'
  | 'too-large'
  | 'network'
  | 'login-required'
  | 'rate-limited'
  | 'too-many-requests'
  | 'internal';

export class AuditError extends Error {
  readonly code: AuditErrorCode;
  readonly url: string | null;
  readonly detail: string | null;

  constructor(code: AuditErrorCode, message: string, options: { url?: string; detail?: string; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AuditError';
    this.code = code;
    this.url = options.url ?? null;
    this.detail = options.detail ?? null;
  }
}

export function isAuditError(error: unknown): error is AuditError {
  return error instanceof AuditError;
}

/** A short, user-facing message for an error from the audit. */
export function describeAuditError(error: unknown): string {
  if (isAuditError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return 'The audit failed for an unknown reason.';
}
