import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/logger.js';

const DATABASE_URL = 'postgresql://recall_watch:local-secret-password@localhost:5434/recall_watch';
const OPENFDA_API_KEY = 'openfda-secret-key-123';

function captureLogger(level: 'info' | 'error' = 'info') {
  const lines: string[] = [];
  const logger = createLogger(
    { LOG_LEVEL: level, DATABASE_URL, OPENFDA_API_KEY },
    {
      write(message: string) {
        lines.push(message);
      },
    },
  );
  return { logger, lines, output: () => lines.join('\n') };
}

describe('createLogger', () => {
  it('redacts the database URL, its password and the openFDA key from errors', () => {
    const { logger, lines, output } = captureLogger('error');

    logger.error(
      { err: new Error(`connect failed at ${DATABASE_URL} with key ${OPENFDA_API_KEY}`) },
      'database problem',
    );

    const text = output();
    expect(lines).toHaveLength(1);
    expect(text).not.toContain(DATABASE_URL);
    expect(text).not.toContain('local-secret-password');
    expect(text).not.toContain(OPENFDA_API_KEY);
    expect(text).toContain('[redacted]');
  });

  it('redacts secrets in plain string fields', () => {
    const { logger, output } = captureLogger();

    logger.info({ detail: `tried ${DATABASE_URL}` }, 'note');

    const text = output();
    expect(text).not.toContain(DATABASE_URL);
    expect(text).toContain('[redacted]');
  });

  it('leaves text without secrets unchanged', () => {
    const { logger, output } = captureLogger();

    logger.info({ detail: 'nothing sensitive here' }, 'note');

    expect(output()).toContain('nothing sensitive here');
  });
});
