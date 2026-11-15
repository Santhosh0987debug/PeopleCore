import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export interface DatabaseOptions {
  connectionString: string;
  poolMax: number;
}

export interface Database {
  client: PrismaClient;
  checkHealth: () => Promise<void>;
  disconnect: () => Promise<void>;
}

export function createDatabase({ connectionString, poolMax }: DatabaseOptions): Database {
  const adapter = new PrismaPg({
    connectionString,
    max: poolMax,
  });

  const client = new PrismaClient({ adapter });

  return {
    client,
    async checkHealth() {
      await client.$queryRaw`SELECT 1`;
    },
    async disconnect() {
      await client.$disconnect();
    },
  };
}
