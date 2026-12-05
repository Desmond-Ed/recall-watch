import { describe, expect, it } from 'vitest';
import { getRequiredDatabaseUrl, loadConfig, loadScriptConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('returns typed config with defaults when PORT is present', () => {
    const config = loadConfig({ PORT: '3000' });
    expect(config.PORT).toBe(3000);
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.NODE_ENV).toBe('development');
  });

  it('throws an error that names PORT when it is missing', () => {
    expect(() => loadConfig({})).toThrow(/PORT/);
  });

  it('throws when PORT is not a number', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('treats blank optional values as not set', () => {
    const config = loadConfig({ PORT: '3000', OPENFDA_API_KEY: '' });
    expect(config.OPENFDA_API_KEY).toBeUndefined();
  });

  it('reads a non-empty OPENFDA_API_KEY', () => {
    const config = loadConfig({ PORT: '3000', OPENFDA_API_KEY: 'test-key' });
    expect(config.OPENFDA_API_KEY).toBe('test-key');
  });
});

describe('loadScriptConfig', () => {
  it('loads defaults without requiring PORT', () => {
    const config = loadScriptConfig({ DATABASE_URL: 'postgresql://example/db' });
    expect(config.DATABASE_URL).toBe('postgresql://example/db');
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.NODE_ENV).toBe('development');
  });
});

describe('getRequiredDatabaseUrl', () => {
  it('returns the configured database URL', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL: 'postgresql://example/db' });
    expect(getRequiredDatabaseUrl(config)).toBe('postgresql://example/db');
  });

  it('names the missing variable without printing a value', () => {
    const config = loadConfig({ PORT: '3000' });

    expect(() => getRequiredDatabaseUrl(config)).toThrow(/DATABASE_URL is required/);
    expect(() => getRequiredDatabaseUrl(config, 'TEST_DATABASE_URL')).toThrow(
      /TEST_DATABASE_URL is required/,
    );
  });
});
