import type { LocalDatabase } from "../../server/local/db-ops";
type ExpoDb = {
    execSync(source: string): void;
    runSync(source: string, params?: unknown[]): {
        changes: number;
        lastInsertRowId: number;
    };
    getAllSync<T = unknown>(source: string, params?: unknown[]): T[];
    getFirstSync<T = unknown>(source: string, params?: unknown[]): T | null;
    closeSync?: () => void;
};
const clean = (args: unknown[]) => args.map((value) => (value === undefined ? null : value));
export function adaptExpoDatabase(db: ExpoDb): LocalDatabase {
    const adapter = {
        exec(sql: string) { db.execSync(sql); },
        prepare(sql: string) {
            return {
                all: (...args: unknown[]) => db.getAllSync(sql, clean(args)),
                get: (...args: unknown[]) => db.getFirstSync(sql, clean(args)) ?? undefined,
                run: (...args: unknown[]) => { const r = db.runSync(sql, clean(args)); return { changes: r.changes, lastInsertRowid: r.lastInsertRowId }; },
            };
        },
        close() { db.closeSync?.(); },
    };
    return adapter as unknown as LocalDatabase;
}
