export interface SecretSources {
  databaseUrl?: string;
  testDatabaseUrl?: string;
  openFdaApiKey?: string;
}

function addDatabaseUrlSecrets(secrets: Set<string>, rawUrl: string | undefined): void {
  if (!rawUrl) {
    return;
  }
  secrets.add(rawUrl);
  try {
    const password = new URL(rawUrl).password;
    if (!password) {
      return;
    }
    secrets.add(password);
    try {
      const decoded = decodeURIComponent(password);
      if (decoded) {
        secrets.add(decoded);
      }
    } catch {
      // Ignore malformed percent-encoding and keep the raw password.
    }
  } catch {
    // Ignore non-URL strings and keep the raw value.
  }
}

export function collectSecrets(sources: SecretSources): string[] {
  const secrets = new Set<string>();
  addDatabaseUrlSecrets(secrets, sources.databaseUrl);
  addDatabaseUrlSecrets(secrets, sources.testDatabaseUrl);
  if (sources.openFdaApiKey) {
    secrets.add(sources.openFdaApiKey);
  }
  return [...secrets].filter(Boolean).sort((a, b) => b.length - a.length);
}
