import * as schema from "@twiggy-genie/database/schema";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export type AppDatabase = NodePgDatabase<typeof schema>;

const TRANSIENT_DB_ERROR_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNRESET"]);

let poolInstance: Pool | null = null;
let dbInstance: AppDatabase | null = null;

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" && TRANSIENT_DB_ERROR_CODES.has(code);
}

/**
 * Bounded retry for read-only / idempotent DB operations on transient DNS or socket drops.
 * Never use for non-idempotent writes such as order placement.
 */
export async function withTransientDbRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 2,
  delayMs = 250,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientDbError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function getDb(): AppDatabase {
  if (dbInstance) return dbInstance;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL");
  }

  poolInstance = new Pool({
    connectionString,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    max: 10,
  });

  poolInstance.on("error", (err: NodeJS.ErrnoException) => {
    console.error("[db] idle pool error", { code: err.code ?? err.name });
  });

  dbInstance = drizzle(poolInstance, { schema });
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
  }
}
