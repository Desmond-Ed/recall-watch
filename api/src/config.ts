import { z } from 'zod';

const scriptEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  OPENFDA_API_KEY: z.string().min(1).optional(),
});

const bodyLimitSchema = z
  .string()
  .regex(/^\d+(?:\.\d+)?(?:b|kb|mb|gb)$/i, 'Use a size such as 32kb or 1mb');

const originListSchema = z
  .string()
  .optional()
  .transform((value) =>
    value
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : [],
  );

const trustProxySchema = z.preprocess(
  (value) => (value === undefined ? 'false' : value),
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const lower = value.toLowerCase();
      if (lower === 'false') {
        return false;
      }
      if (lower === 'true') {
        return true;
      }
      if (/^\d+$/.test(value)) {
        return Number(value);
      }
      ctx.addIssue({
        code: 'custom',
        message: 'Use true, false, or a non-negative integer hop count',
      });
      return z.NEVER;
    }),
);

const envSchema = scriptEnvSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: z.string().min(1),
  ALLOWED_ORIGINS: originListSchema,
  JSON_BODY_LIMIT: bodyLimitSchema.default('32kb'),
  WRITE_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1).default(60000),
  WRITE_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  WRITE_IP_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1).default(60000),
  WRITE_IP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  READ_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1).default(60000),
  READ_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  TRUST_PROXY: trustProxySchema,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1).default(10000),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(1).default(2000),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1).default(10000),
});

export type ScriptConfig = z.infer<typeof scriptEnvSchema>;
export type Config = z.infer<typeof envSchema>;

function withoutBlanks(source: Record<string, string | undefined>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== '') {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(withoutBlanks(source));
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `- ${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  return parseEnv(envSchema, source);
}

export function loadScriptConfig(
  source: Record<string, string | undefined> = process.env,
): ScriptConfig {
  return parseEnv(scriptEnvSchema, source);
}

export function getRequiredDatabaseUrl(
  config: Pick<ScriptConfig, 'DATABASE_URL' | 'TEST_DATABASE_URL'>,
  key: 'DATABASE_URL' | 'TEST_DATABASE_URL' = 'DATABASE_URL',
): string {
  const value = config[key];
  if (!value) {
    throw new Error(`${key} is required. Add it to the repository .env file.`);
  }
  return value;
}
