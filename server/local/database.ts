import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { LocalDatabase } from "./db-ops.ts";
import { ensureMigrated } from "./db-ops.ts";
export * from "./db-ops.ts";
export function openLocalDatabase(dataDirectory: string, migrationFile: string): LocalDatabase {
    mkdirSync(dataDirectory, { recursive: true });
    const db = new DatabaseSync(join(dataDirectory, "dawacost-next.sqlite"));
    db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;");
    ensureMigrated(db, readFileSync(migrationFile, "utf8"));
    return db;
}
