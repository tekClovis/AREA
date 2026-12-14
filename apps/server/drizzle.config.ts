import { defineConfig } from 'drizzle-kit';

// Used by `npm run db:generate` only; the app migrates itself at startup.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  schemaFilter: ['public'],
  dbCredentials: { url: process.env.DATABASE_URL! },
});
