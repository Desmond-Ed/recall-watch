import { pino, type DestinationStream, type Logger } from 'pino';
import type { Config } from './config.js';

type LoggerConfig = Pick<Config, 'LOG_LEVEL'> &
  Partial<Pick<Config, 'DATABASE_URL' | 'OPENFDA_API_KEY'>>;

function databasePassword(databaseUrl: string): string | null {
  try {
    const password = new URL(databaseUrl).password;
    return password || null;
  } catch {
    return null;
  }
}

function collectSecrets(config: LoggerConfig): string[] {
  const secrets = new Set<string>();
  if (config.DATABASE_URL) {
    secrets.add(config.DATABASE_URL);
    const password = databasePassword(config.DATABASE_URL);
    if (password) {
      secrets.add(password);
    }
  }
  if (config.OPENFDA_API_KEY) {
    secrets.add(config.OPENFDA_API_KEY);
  }
  return [...secrets];
}

function createRedactor(secrets: string[]): (value: string) => string {
  if (secrets.length === 0) {
    return (value) => value;
  }
  return (value) => {
    let output = value;
    for (const secret of secrets) {
      output = output.split(secret).join('[redacted]');
    }
    return output;
  };
}

function scrubValue(value: unknown, redact: (value: string) => string): unknown {
  if (typeof value === 'string') {
    return redact(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, redact));
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = scrubValue(item, redact);
    }
    return output;
  }
  return value;
}

function serializeError(
  error: unknown,
  redact: (value: string) => string,
): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { type: 'Error', message: redact(String(error)) };
  }
  const output: Record<string, unknown> = {
    type: error.name,
    message: redact(error.message),
    stack: error.stack ? redact(error.stack) : undefined,
  };
  for (const [key, value] of Object.entries(error)) {
    output[key] = scrubValue(value, redact);
  }
  return output;
}

export function createLogger(config: LoggerConfig, destination?: DestinationStream): Logger {
  const redact = createRedactor(collectSecrets(config));
  const options = {
    level: config.LOG_LEVEL,
    serializers: {
      err: (error: unknown) => serializeError(error, redact),
    },
    formatters: {
      log(object: Record<string, unknown>) {
        const output: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(object)) {
          if (key === 'err' || key === 'req' || key === 'res') {
            output[key] = value;
            continue;
          }
          output[key] = scrubValue(value, redact);
        }
        return output;
      },
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
