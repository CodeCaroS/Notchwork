import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

// `drizzle-kit generate` works offline; `push` and `migrate` need these env vars.
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: process.env['SQL_HOST'] || 'localhost',
    port: Number(process.env['SQL_PORT'] || 5432),
    user: process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'] || 'notchwork',
    password: process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'] || '',
    database: process.env['SQL_DB_NAME'] || 'notchwork',
    ssl: false,
  },
  verbose: true,
});
