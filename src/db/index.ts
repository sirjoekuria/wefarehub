import path from "node:path";
import fs from "node:fs";

// ---------------------------------------------------------------------------
// Dual-adapter: use real Postgres (via DATABASE_URL) in production/Vercel,
// fall back to PGlite for local development.
// ---------------------------------------------------------------------------

function isValidPostgresUrl(url?: string): boolean {
  if (!url) return false;
  if (url.includes("YOUR-SUPABASE-DB-PASSWORD") || url.includes("[") || url.includes("]")) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
  } catch {
    return false;
  }
}

export const USE_POSTGRES = Boolean(
  isValidPostgresUrl(process.env.DATABASE_URL) &&
    (process.env.VERCEL === "1" || process.env.NODE_ENV === "production"),
);

// ── Postgres adapter (production) ──────────────────────────────────────────
let _pgPool: import("pg").Pool | undefined;
let _pgDrizzle: import("drizzle-orm/node-postgres").NodePgDatabase | undefined;

function getPgPool(): import("pg").Pool {
  if (!_pgPool) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    _pgPool = new Pool({
      connectionString: process.env.DATABASE_URL!,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
    });
  }
  return _pgPool;
}

function getPgDrizzle(): import("drizzle-orm/node-postgres").NodePgDatabase {
  if (!_pgDrizzle) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/node-postgres") as typeof import("drizzle-orm/node-postgres");
    _pgDrizzle = drizzle(getPgPool());
  }
  return _pgDrizzle;
}

// ── PGlite adapter (local dev) ─────────────────────────────────────────────
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";

const dataDir = path.join(process.cwd(), ".data");
try {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
} catch {
  // Read-only filesystem in serverless production (e.g. Vercel /var/task)
}

const tarPath = path.join(dataDir, "pgdata.tar");

function createPgliteInstance(): PGlite {
  if (fs.existsSync(tarPath)) {
    try {
      const buf = fs.readFileSync(tarPath);
      return new PGlite({ loadDataDir: new Blob([buf]) });
    } catch (e) {
      console.warn("Failed to load pgdata.tar, using in-memory fallback:", e);
    }
  }
  return new PGlite();
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaPglite?: PGlite;
  __arenaDrizzle?: ReturnType<typeof drizzlePglite>;
};

export const pglite: PGlite = USE_POSTGRES
  ? (null as unknown as PGlite) // not used in production
  : (globalForDb.__arenaPglite ?? createPgliteInstance());

export const db = USE_POSTGRES
  ? getPgDrizzle()
  : (globalForDb.__arenaDrizzle ?? drizzlePglite(pglite));

if (!USE_POSTGRES) {
  // Cache PGlite instance across hot-reloads within the same process
  globalForDb.__arenaPglite = pglite;
  globalForDb.__arenaDrizzle = db as ReturnType<typeof drizzlePglite>;
}

// ── Persistence helpers ────────────────────────────────────────────────────

let persisting: Promise<void> | null = null;
let persistQueued = false;

/**
 * Flush PGlite's in-memory state to disk (.data/pgdata.tar).
 * - In production (Postgres) this is a no-op — Postgres persists itself.
 * - In local dev with PGlite it writes the snapshot to disk so data
 *   survives a server restart.
 */
export async function persistDb(): Promise<void> {
  // Postgres persists itself; nothing to do.
  if (USE_POSTGRES) return;
  if (persisting) {
    persistQueued = true;
    return persisting;
  }
  persisting = (async () => {
    try {
      do {
        persistQueued = false;
        const blob = await pglite.dumpDataDir();
        const buf = Buffer.from(await blob.arrayBuffer());
        await fs.promises.writeFile(tarPath, buf);
      } while (persistQueued);
    } catch (e) {
      console.error("Failed to persist database snapshot:", e);
    } finally {
      persisting = null;
    }
  })();
  return persisting;
}

/** Schedule a debounced disk flush (local dev only). */
let saveTimer: NodeJS.Timeout | null = null;
export function scheduleSave() {
  if (USE_POSTGRES) return;
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    await persistDb();
  }, 500);
}

export const pool = {
  end: async () => {
    if (USE_POSTGRES) {
      try {
        await getPgPool().end();
      } catch {
        // ignore
      }
      return;
    }
    try {
      const blob = await pglite.dumpDataDir();
      const buf = Buffer.from(await blob.arrayBuffer());
      fs.writeFileSync(tarPath, buf);
      await pglite.close();
    } catch {
      // ignore
    }
  },
};
