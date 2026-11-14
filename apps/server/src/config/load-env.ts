import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const configDirectory = dirname(fileURLToPath(import.meta.url));
const serverEnvPath = resolve(configDirectory, '../../.env');
const repositoryEnvPath = resolve(configDirectory, '../../../../.env');

/**
 * Loads environment files without overriding values already present in the
 * process. The workspace-local file wins over the repository-level file.
 */
export function loadEnvironment(): void {
  for (const envPath of [serverEnvPath, repositoryEnvPath]) {
    if (existsSync(envPath)) {
      loadDotenv({ path: envPath, override: false, quiet: true });
    }
  }
}
