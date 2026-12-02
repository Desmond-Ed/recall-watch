import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function loadRepoEnv(): void {
  const apiDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const envPath = path.resolve(apiDirectory, '../.env');
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}
