import { defineConfig } from 'drizzle-kit'

/**
 * Drizzle Kit reads the single application schema, which re-exports the auth
 * tables and declares the Albins content tables, and writes flat SQL
 * migrations into ./migrations.
 * Apply them with `pnpm --filter @albins/admin db:migrate:local`.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './migrations',
  strict: true,
  verbose: true,
})
