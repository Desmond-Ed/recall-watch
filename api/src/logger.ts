import { pino, type DestinationStream, type Logger } from 'pino';
import type { Config } from './config.js';
import { collectSecrets } from './lib/secrets.js';

const MAX_OBJECT_DEPTH = 10;
const MAX_CAUSE_DEPTH = 5;

type LoggerConfig = Pick<Config, 'LOG_LEVEL'> &
  Partial<Pick<Config, 'DATABASE_URL' | 'TEST_DATABASE_URL' | 'OPENFDA_API_KEY'>>;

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

function scrubValue(
  value: unknown,
  redact: (value: string) => string,
  seen = new WeakSet<object>(),
  depth = 0,
): unknown {
  if (typeof value === 'string') {
    return redact(value);
  }
  if (value instanceof URL) {
    return redact(value.toString());
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  if (depth >= MAX_OBJECT_DEPTH) {
    return '[MaxDepth]';
  }
  if (value instanceof Error) {
    return serializeError(value, redact, seen, 0);
  }
  if (Array.isArray(value)) {
    seen.add(value);
    return value.map((item) => scrubValue(item, redact, seen, depth + 1));
  }
  const proto = Object.getPrototypeOf(value);
  if (proto === Object.prototype || proto === null) {
    seen.add(value);
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = scrubValue(item, redact, seen, depth + 1);
    }
    return output;
  }
  return value;
}

function serializeError(
  error: unknown,
  redact: (value: string) => string,
  seen = new WeakSet<object>(),
  causeDepth = 0,
): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { type: 'Error', message: redact(String(error)) };
  }
  if (seen.has(error)) {
    return { type: error.name, message: '[Circular]' };
  }
  seen.add(error);

  const output: Record<string, unknown> = {
    type: error.name,
    message: redact(error.message),
    stack: error.stack ? redact(error.stack) : undefined,
  };

  if ('cause' in error && error.cause !== undefined) {
    if (causeDepth >= MAX_CAUSE_DEPTH) {
      output.cause = '[MaxDepth]';
    } else if (error.cause instanceof Error) {
      output.cause = serializeError(error.cause, redact, seen, causeDepth + 1);
    } else {
      output.cause = scrubValue(error.cause, redact, seen, 0);
    }
  }

  for (const [key, value] of Object.entries(error)) {
    if (key === 'cause') {
      continue;
    }
    output[key] = scrubValue(value, redact, seen, 0);
  }
  return output;
}

export function createLogger(config: LoggerConfig, destination?: DestinationStream): Logger {
  const redact = createRedactor(
    collectSecrets({
      databaseUrl: config.DATABASE_URL,
      testDatabaseUrl: config.TEST_DATABASE_URL,
      openFdaApiKey: config.OPENFDA_API_KEY,
    }),
  );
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
