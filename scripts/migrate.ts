/**
 * Production database migration script.
 * Run with: npx tsx scripts/migrate.ts
 *
 * This runs the drizzle migrations from drizzle/migrations/ against the
 * DATABASE_URL environment variable (Supabase Postgres in production).
 *
 * Usage in Vercel build: add "migrate": "tsx scripts/migrate.ts" to package.json scripts
 * and set DATABASE_URL in Vercel environment variables.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import path from "node:path";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Skipping migrations.");
    process.exit(0);
  }

  // Skip if pointing to local dev DB (migration is handled by PGlite self-heal)
  if (url.includes("127.0.0.1") || url.includes("localhost")) {
    console.log("Local DATABASE_URL detected — skipping production migration.");
    process.exit(0);
  }

  console.log("Running database migrations against:", url.replace(/:[^@]+@/, ":***@"));

  const pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });

  const db = drizzle(pool);

  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle", "migrations"),
  });

  await pool.end();
  console.log("Migrations completed successfully.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
