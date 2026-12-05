import { describe, expect, it } from 'vitest';
import { getRequiredDatabaseUrl, loadConfig, loadScriptConfig } from '../src/config.js';

const DATABASE_URL = 'postgresql://example/db';

describe('loadConfig', () => {
  it('returns typed config with defaults when PORT and DATABASE_URL are present', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL });
    expect(config.PORT).toBe(3000);
    expect(config.DATABASE_URL).toBe(DATABASE_URL);
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.NODE_ENV).toBe('development');
  });

  it('throws an error that names PORT when it is missing', () => {
    expect(() => loadConfig({ DATABASE_URL })).toThrow(/PORT/);
  });

  it('throws an error that names DATABASE_URL when it is missing', () => {
    expect(() => loadConfig({ PORT: '3000' })).toThrow(/DATABASE_URL/);
  });

  it('throws when PORT is not a number', () => {
    expect(() => loadConfig({ PORT: 'abc', DATABASE_URL })).toThrow(/PORT/);
  });

  it('treats blank optional values as not set', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL, OPENFDA_API_KEY: '' });
    expect(config.OPENFDA_API_KEY).toBeUndefined();
  });

  it('reads a non-empty OPENFDA_API_KEY', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL, OPENFDA_API_KEY: 'test-key' });
    expect(config.OPENFDA_API_KEY).toBe('test-key');
  });
});

describe('loadScriptConfig', () => {
  it('loads defaults without requiring PORT', () => {
    const config = loadScriptConfig({ DATABASE_URL });
    expect(config.DATABASE_URL).toBe(DATABASE_URL);
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.NODE_ENV).toBe('development');
  });
});

describe('getRequiredDatabaseUrl', () => {
  it('returns the configured database URL', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL });
    expect(getRequiredDatabaseUrl(config)).toBe(DATABASE_URL);
  });

  it('names the missing variable without printing a value', () => {
    const config = loadScriptConfig({});

    expect(() => getRequiredDatabaseUrl(config)).toThrow(/DATABASE_URL is required/);
    expect(() => getRequiredDatabaseUrl(config, 'TEST_DATABASE_URL')).toThrow(
      /TEST_DATABASE_URL is required/,
    );
  });
});
