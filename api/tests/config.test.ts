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

  it('provides safe hardening defaults', () => {
    const config = loadConfig({ PORT: '3000', DATABASE_URL });

    expect(config.ALLOWED_ORIGINS).toEqual([]);
    expect(config.JSON_BODY_LIMIT).toBe('32kb');
    expect(config.WRITE_RATE_LIMIT_WINDOW_MS).toBe(60000);
    expect(config.WRITE_RATE_LIMIT_MAX).toBe(60);
    expect(config.WRITE_IP_RATE_LIMIT_WINDOW_MS).toBe(60000);
    expect(config.WRITE_IP_RATE_LIMIT_MAX).toBe(120);
    expect(config.READ_RATE_LIMIT_WINDOW_MS).toBe(60000);
    expect(config.READ_RATE_LIMIT_MAX).toBe(300);
    expect(config.TRUST_PROXY).toBe(false);
    expect(config.DB_POOL_MAX).toBe(10);
    expect(config.DB_STATEMENT_TIMEOUT_MS).toBe(10000);
    expect(config.HEALTH_CHECK_TIMEOUT_MS).toBe(2000);
    expect(config.SHUTDOWN_TIMEOUT_MS).toBe(10000);
  });

  it('validates pool and timeout overrides', () => {
    const config = loadConfig({
      PORT: '3000',
      DATABASE_URL,
      DB_POOL_MAX: '25',
      DB_STATEMENT_TIMEOUT_MS: '5000',
      HEALTH_CHECK_TIMEOUT_MS: '1500',
    });
    expect(config.DB_POOL_MAX).toBe(25);
    expect(config.DB_STATEMENT_TIMEOUT_MS).toBe(5000);
    expect(config.HEALTH_CHECK_TIMEOUT_MS).toBe(1500);
    expect(() => loadConfig({ PORT: '3000', DATABASE_URL, DB_POOL_MAX: '0' })).toThrow(
      /DB_POOL_MAX/,
    );
    expect(() =>
      loadConfig({ PORT: '3000', DATABASE_URL, HEALTH_CHECK_TIMEOUT_MS: 'abc' }),
    ).toThrow(/HEALTH_CHECK_TIMEOUT_MS/);
  });

  it('parses valid TRUST_PROXY values and rejects invalid ones', () => {
    expect(loadConfig({ PORT: '3000', DATABASE_URL, TRUST_PROXY: 'TRUE' }).TRUST_PROXY).toBe(true);
    expect(loadConfig({ PORT: '3000', DATABASE_URL, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(
      false,
    );
    expect(loadConfig({ PORT: '3000', DATABASE_URL, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(loadConfig({ PORT: '3000', DATABASE_URL, TRUST_PROXY: '0' }).TRUST_PROXY).toBe(0);
    expect(() => loadConfig({ PORT: '3000', DATABASE_URL, TRUST_PROXY: 'loopback' })).toThrow(
      /TRUST_PROXY/,
    );
  });

  it('parses a comma separated ALLOWED_ORIGINS list', () => {
    const config = loadConfig({
      PORT: '3000',
      DATABASE_URL,
      ALLOWED_ORIGINS: ' https://app.example , https://admin.example , ',
    });

    expect(config.ALLOWED_ORIGINS).toEqual(['https://app.example', 'https://admin.example']);
  });

  it('rejects an invalid JSON body limit', () => {
    expect(() => loadConfig({ PORT: '3000', DATABASE_URL, JSON_BODY_LIMIT: 'a lot' })).toThrow(
      /JSON_BODY_LIMIT/,
    );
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
