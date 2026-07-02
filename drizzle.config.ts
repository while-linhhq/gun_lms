import { defineConfig } from 'drizzle-kit';

// Migrations are generated to src/main/db/migrations and bundled into the app.
// The actual runtime DB path is resolved at runtime (app userData dir).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/main/db/schema.ts',
  out: './src/main/db/migrations',
});
