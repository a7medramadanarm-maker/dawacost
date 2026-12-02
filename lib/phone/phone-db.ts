import * as SQLite from "expo-sqlite";
import { MIGRATION_0001_SQL } from "../../database/migration-sql";
import { ensureMigrated, type LocalDatabase } from "../../server/local/db-ops";
import { createRouter, type RouteResult } from "../../server/local/router";
import { adaptExpoDatabase } from "./sqlite-adapter";
export const PHONE_DB_NAME = "dawacost-next.db";
let cached: {
    db: LocalDatabase;
    router: ReturnType<typeof createRouter>;
} | null = null;
export function getPhoneDatabase(): LocalDatabase {
    return ensure().db;
}
function ensure() {
    if (cached)
        return cached;
    const raw = SQLite.openDatabaseSync(PHONE_DB_NAME);
    const db = adaptExpoDatabase(raw as any);
    db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;");
    ensureMigrated(db, MIGRATION_0001_SQL);
    cached = { db, router: createRouter(db) };
    return cached;
}
export function phoneRequest(method: string, pathWithQuery: string, body: unknown): RouteResult {
    const [path, queryString = ""] = pathWithQuery.split("?");
    const query: Record<string, string> = {};
    for (const pair of queryString.split("&")) {
        if (!pair)
            continue;
        const [k, v = ""] = pair.split("=");
        query[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " "));
    }
    return ensure().router.handle(method.toUpperCase(), path, query, body, { actor: "هذا الهاتف", canWrite: true });
}
export function phoneDatabasePath(): string {
    return `${SQLite.defaultDatabaseDirectory}/${PHONE_DB_NAME}`.replace(/^file:\/\//, "");
}
