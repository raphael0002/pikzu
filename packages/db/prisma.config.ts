import { defineConfig } from 'prisma/config';

// Prisma 7 does not load .env files; DATABASE_URL must come from the environment.
export default defineConfig({
  schema: 'prisma/schema',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://pikzu:pikzu@localhost:5440/pikzu',
  },
});
