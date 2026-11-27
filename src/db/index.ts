import { drizzle } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import path from "node:path";
import fs from "node:fs";

const dataDir = path.join(process.cwd(), ".data");
try {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
} catch {
  // Read-only filesystem in serverless production (e.g. Vercel /var/task)
}

const tarPath = path.join(dataDir, "pgdata.tar");

function createInstance(): PGlite {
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
  __arenaDrizzle?: ReturnType<typeof drizzle>;
};

export const pglite = globalForDb.__arenaPglite ?? createInstance();
export const db = globalForDb.__arenaDrizzle ?? drizzle(pglite);

// Cache instance across invocations within the same container / process
globalForDb.__arenaPglite = pglite;
globalForDb.__arenaDrizzle = db;

let persisting: Promise<void> | null = null;
let persistQueued = false;

/** Persist database snapshot to disk asynchronously without blocking the event loop */
export async function persistDb(): Promise<void> {
  if (process.env.VERCEL === "1") return;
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

/** Persist changes back to disk snapshot asynchronously without blocking queries */
let saveTimer: NodeJS.Timeout | null = null;
export function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    await persistDb();
  }, 500);
}

export const pool = {
  end: async () => {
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
