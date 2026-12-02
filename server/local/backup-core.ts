import type { LocalDatabase } from "./db-ops";
export const NOT_RESTORED_TABLES = new Set(["schema_migrations", "manager_credentials"]);
const q = (value: string) => value.replace(/'/g, "''");
export function userTables(db: LocalDatabase, schema = "main"): string[] {
    return (db.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid`).all() as any[]).map((r) => String(r.name));
}
export function countRows(db: LocalDatabase, schema = "main"): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of userTables(db, schema))
        out[t] = Number((db.prepare(`SELECT count(*) AS c FROM ${schema}."${t}"`).get() as any).c);
    return out;
}
export function attachFile(db: LocalDatabase, file: string, alias: string) {
    db.exec(`ATTACH DATABASE '${q(file)}' AS ${alias}`);
}
export function detachFile(db: LocalDatabase, alias: string) {
    try {
        db.exec(`DETACH DATABASE ${alias}`);
    }
    catch { }
}
export function snapshotInto(db: LocalDatabase, targetFile: string) {
    db.exec(`VACUUM INTO '${q(targetFile)}'`);
}
export type BackupInfo = {
    app: "dawacost-next";
    format: 1;
    createdAt: string;
    device: string;
    counts: Record<string, number>;
};
export function stampSnapshot(db: LocalDatabase, file: string, device: string): BackupInfo {
    attachFile(db, file, "stamp_dst");
    try {
        const info: BackupInfo = { app: "dawacost-next", format: 1, createdAt: new Date().toISOString(), device, counts: countRows(db, "stamp_dst") };
        db.prepare(`INSERT INTO stamp_dst.app_meta (key, value, updated_at) VALUES ('backup_info', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(info), info.createdAt);
        return info;
    }
    finally {
        detachFile(db, "stamp_dst");
    }
}
export function readBackupInfo(db: LocalDatabase, alias: string): BackupInfo | null {
    try {
        const row: any = db.prepare(`SELECT value FROM ${alias}.app_meta WHERE key = 'backup_info'`).get();
        return row ? (JSON.parse(String(row.value)) as BackupInfo) : null;
    }
    catch {
        return null;
    }
}
export function inspectAttached(db: LocalDatabase, alias: string): {
    counts: Record<string, number>;
    migrations: string[];
    info: BackupInfo | null;
} {
    let integrity: string;
    try {
        integrity = String((db.prepare(`PRAGMA ${alias}.integrity_check`).get() as any)?.integrity_check ?? "");
    }
    catch {
        throw new Error("backup_not_a_database");
    }
    if (integrity !== "ok")
        throw new Error("backup_integrity_failed");
    let migrations: string[];
    try {
        migrations = (db.prepare(`SELECT version FROM ${alias}.schema_migrations ORDER BY version`).all() as any[]).map((r) => String(r.version));
    }
    catch {
        throw new Error("backup_not_a_database");
    }
    const live = (db.prepare("SELECT version FROM main.schema_migrations ORDER BY version").all() as any[]).map((r) => String(r.version));
    if (JSON.stringify(migrations) !== JSON.stringify(live))
        throw new Error("backup_schema_version_incompatible");
    const liveTables = userTables(db, "main").filter((t) => !NOT_RESTORED_TABLES.has(t)).sort();
    const backupTables = userTables(db, alias).filter((t) => !NOT_RESTORED_TABLES.has(t)).sort();
    if (JSON.stringify(liveTables) !== JSON.stringify(backupTables))
        throw new Error("backup_schema_version_incompatible");
    for (const t of liveTables) {
        const a = (db.prepare(`PRAGMA main.table_info("${t}")`).all() as any[]).map((c) => c.name).join(",");
        const b = (db.prepare(`PRAGMA ${alias}.table_info("${t}")`).all() as any[]).map((c) => c.name).join(",");
        if (a !== b)
            throw new Error("backup_schema_version_incompatible");
    }
    return { counts: countRows(db, alias), migrations, info: readBackupInfo(db, alias) };
}
export function restoreFromAttached(db: LocalDatabase, alias: string) {
    const tables = userTables(db).filter((t) => !NOT_RESTORED_TABLES.has(t));
    db.exec("PRAGMA foreign_keys = OFF");
    try {
        db.exec("BEGIN IMMEDIATE");
        try {
            for (const t of [...tables].reverse())
                db.exec(`DELETE FROM main."${t}"`);
            for (const t of tables) {
                const cols = (db.prepare(`PRAGMA main.table_info("${t}")`).all() as any[]).map((c) => `"${c.name}"`).join(",");
                db.exec(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM ${alias}."${t}"`);
            }
            if (db.prepare("PRAGMA foreign_key_check").all().length)
                throw new Error("restore_foreign_key_violation");
            for (const t of tables) {
                const a = Number((db.prepare(`SELECT count(*) AS c FROM main."${t}"`).get() as any).c);
                const b = Number((db.prepare(`SELECT count(*) AS c FROM ${alias}."${t}"`).get() as any).c);
                if (a !== b)
                    throw new Error("restore_count_mismatch");
            }
            db.prepare("DELETE FROM main.app_meta WHERE key = 'backup_info'").run();
            db.exec("COMMIT");
        }
        catch (error) {
            try {
                db.exec("ROLLBACK");
            }
            catch { }
            throw error;
        }
    }
    finally {
        db.exec("PRAGMA foreign_keys = ON");
    }
}
