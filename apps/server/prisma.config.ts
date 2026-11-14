import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'prisma/config';

const configDirectory = dirname(fileURLToPath(import.meta.url));

for (const envPath of [resolve(configDirectory, '.env'), resolve(configDirectory, '../../.env')]) {
  if (existsSync(envPath)) {
    loadDotenv({ path: envPath, override: false, quiet: true });
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
