export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function sanitizeErrorMessage(error: unknown, secrets: readonly string[] = []): string {
  const message = error instanceof Error ? error.message : String(error);
  let sanitized = message;
  for (const secret of secrets) {
    if (secret) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }
  return sanitized.slice(0, 2000);
}
