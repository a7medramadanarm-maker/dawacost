import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { LocalDatabase } from "./db-ops";
import { attachFile, countRows, detachFile, inspectAttached, restoreFromAttached, snapshotInto, stampSnapshot, userTables } from "./backup-core";
export const KNOWN_MIGRATIONS = ["0001_dawacost_next"];
export type BackupFrequency = "manual" | "daily" | "weekly";
export interface BackupPlan {
    id: string;
    name: string;
    directory: string;
    frequency: BackupFrequency;
    timeOfDay: string;
    enabled: boolean;
    keepLast: number | null;
    createdAt: string;
    updatedAt: string;
    lastRunAt: string | null;
}
export interface BackupManifest {
    format: "dawacost-next-backup-v1";
    id: string;
    createdAt: string;
    createdBy: string;
    reason: "manual" | "scheduled" | "pre-restore";
    planId: string | null;
    schemaMigrations: string[];
    sha256: string;
    sizeBytes: number;
    counts: Record<string, number>;
    fileName: string;
}
export interface BackupInfo extends BackupManifest {
    path: string;
    manifestPath: string;
}
const sha256File = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const stampOf = (iso: string) => iso.replace(/[:.]/g, "-");
const pad = (n: number) => String(n).padStart(2, "0");
const isHHMM = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export class BackupService {
    private readonly plansPath: string;
    private readonly logPath: string;
    readonly defaultDirectory: string;
    readonly safetyDirectory: string;
    constructor(private readonly db: LocalDatabase, private readonly dataDirectory: string) {
        this.plansPath = join(dataDirectory, "backup-plans.json");
        this.logPath = join(dataDirectory, "backup-log.json");
        this.defaultDirectory = join(dataDirectory, "backups");
        this.safetyDirectory = join(dataDirectory, "backups", "pre-restore");
    }
    listPlans(): BackupPlan[] {
        if (!existsSync(this.plansPath))
            return [];
        try {
            return JSON.parse(readFileSync(this.plansPath, "utf8")) as BackupPlan[];
        }
        catch {
            throw new Error("backup_plans_file_corrupt");
        }
    }
    private writePlans(plans: BackupPlan[]) {
        const tmp = `${this.plansPath}.tmp`;
        writeFileSync(tmp, JSON.stringify(plans, null, 2));
        renameSync(tmp, this.plansPath);
    }
    private validatePlanInput(input: Partial<BackupPlan>, partial: boolean) {
        if (!partial || input.name !== undefined) {
            if (!String(input.name ?? "").trim())
                throw new Error("invalid_plan_name");
        }
        if (!partial || input.frequency !== undefined) {
            if (!["manual", "daily", "weekly"].includes(String(input.frequency)))
                throw new Error("invalid_plan_frequency");
        }
        if (input.timeOfDay !== undefined && !isHHMM(input.timeOfDay))
            throw new Error("invalid_plan_time");
        if (!partial || input.directory !== undefined) {
            if (!String(input.directory ?? "").trim())
                throw new Error("invalid_plan_directory");
        }
        if (input.keepLast !== undefined && input.keepLast !== null && (!Number.isInteger(input.keepLast) || input.keepLast < 1))
            throw new Error("invalid_plan_keep_last");
    }
    createPlan(input: Partial<BackupPlan>): BackupPlan {
        this.validatePlanInput(input, false);
        const now = new Date().toISOString();
        const plan: BackupPlan = {
            id: randomUUID(), name: String(input.name).trim(), directory: resolve(String(input.directory)),
            frequency: input.frequency as BackupFrequency, timeOfDay: input.timeOfDay ?? "02:00",
            enabled: input.enabled !== false, keepLast: input.keepLast ?? null, createdAt: now, updatedAt: now, lastRunAt: null,
        };
        this.writePlans([...this.listPlans(), plan]);
        return plan;
    }
    updatePlan(id: string, input: Partial<BackupPlan>): BackupPlan {
        this.validatePlanInput(input, true);
        const plans = this.listPlans();
        const index = plans.findIndex((p) => p.id === id);
        if (index < 0)
            throw new Error("plan_not_found");
        const current = plans[index];
        const next: BackupPlan = {
            ...current,
            name: input.name !== undefined ? String(input.name).trim() : current.name,
            directory: input.directory !== undefined ? resolve(String(input.directory)) : current.directory,
            frequency: (input.frequency as BackupFrequency) ?? current.frequency,
            timeOfDay: input.timeOfDay ?? current.timeOfDay,
            enabled: input.enabled ?? current.enabled,
            keepLast: input.keepLast !== undefined ? input.keepLast : current.keepLast,
            updatedAt: new Date().toISOString(),
        };
        plans[index] = next;
        this.writePlans(plans);
        return next;
    }
    private appendLog(entry: Record<string, unknown>) {
        let log: unknown[] = [];
        try {
            if (existsSync(this.logPath))
                log = JSON.parse(readFileSync(this.logPath, "utf8"));
        }
        catch {
            log = [];
        }
        log.push({ at: new Date().toISOString(), ...entry });
        writeFileSync(this.logPath, JSON.stringify(log, null, 2));
    }
    readLog(): unknown[] {
        try {
            return existsSync(this.logPath) ? JSON.parse(readFileSync(this.logPath, "utf8")) : [];
        }
        catch {
            return [];
        }
    }
    createBackup(opts: {
        directory?: string;
        reason: BackupManifest["reason"];
        planId?: string | null;
        actor: string;
    }): BackupInfo {
        const directory = resolve(opts.directory ?? this.defaultDirectory);
        mkdirSync(directory, { recursive: true });
        const createdAt = new Date().toISOString();
        const id = randomUUID();
        const fileName = `dawacost-next-${stampOf(createdAt)}-${id.slice(0, 8)}.sqlite`;
        const finalPath = join(directory, fileName);
        const tmpPath = `${finalPath}.partial`;
        snapshotInto(this.db, tmpPath);
        stampSnapshot(this.db, tmpPath, "windows");
        const snap = new DatabaseSync(tmpPath, { readOnly: true });
        let counts: Record<string, number>;
        let migrations: string[];
        try {
            const check = (snap.prepare("PRAGMA integrity_check").get() as any).integrity_check;
            if (check !== "ok")
                throw new Error("backup_integrity_failed");
            counts = countRows(snap);
            migrations = (snap.prepare("SELECT version FROM schema_migrations ORDER BY version").all() as any[]).map((r) => String(r.version));
        }
        finally {
            snap.close();
        }
        renameSync(tmpPath, finalPath);
        const manifest: BackupManifest = {
            format: "dawacost-next-backup-v1", id, createdAt, createdBy: opts.actor, reason: opts.reason, planId: opts.planId ?? null,
            schemaMigrations: migrations, sha256: sha256File(finalPath), sizeBytes: statSync(finalPath).size, counts, fileName,
        };
        const manifestPath = `${finalPath}.json`;
        writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        this.appendLog({ event: "backup_created", id, reason: opts.reason, planId: opts.planId ?? null, path: finalPath, actor: opts.actor });
        return { ...manifest, path: finalPath, manifestPath };
    }
    listBackups(directories: string[] = []): BackupInfo[] {
        const dirs = new Set([this.defaultDirectory, this.safetyDirectory, ...this.listPlans().map((p) => p.directory), ...directories.map((d) => resolve(d))]);
        const out: BackupInfo[] = [];
        for (const dir of dirs) {
            if (!existsSync(dir))
                continue;
            for (const name of readdirSync(dir)) {
                if (!name.endsWith(".sqlite.json"))
                    continue;
                try {
                    const manifestPath = join(dir, name);
                    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as BackupManifest;
                    if (manifest.format !== "dawacost-next-backup-v1")
                        continue;
                    out.push({ ...manifest, path: join(dir, manifest.fileName), manifestPath });
                }
                catch { }
            }
        }
        return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    verifyBackup(path: string): {
        ok: true;
        manifest: BackupManifest | null;
        info: import("./backup-core").BackupInfo | null;
        counts: Record<string, number>;
    } {
        const file = resolve(path);
        const manifestPath = `${file}.json`;
        if (!existsSync(file))
            throw new Error("backup_file_not_found");
        let manifest: BackupManifest | null = null;
        if (existsSync(manifestPath)) {
            try {
                manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
            }
            catch {
                throw new Error("backup_manifest_invalid");
            }
            if (manifest!.format !== "dawacost-next-backup-v1")
                throw new Error("backup_format_unsupported");
            if (sha256File(file) !== manifest!.sha256)
                throw new Error("backup_checksum_mismatch");
        }
        attachFile(this.db, file, "verify_src");
        let inspected;
        try {
            inspected = inspectAttached(this.db, "verify_src");
        }
        finally {
            detachFile(this.db, "verify_src");
        }
        return { ok: true, manifest, info: inspected.info, counts: inspected.counts };
    }
    restoreBackup(path: string, actor: string): {
        restored: true;
        safetyBackup: BackupInfo;
        manifest: BackupManifest | null;
    } {
        const { manifest } = this.verifyBackup(path);
        const safetyBackup = this.createBackup({ directory: this.safetyDirectory, reason: "pre-restore", actor });
        const file = resolve(path);
        attachFile(this.db, file, "restore_src");
        try {
            restoreFromAttached(this.db, "restore_src");
        }
        catch (error) {
            this.appendLog({ event: "restore_failed", from: file, actor, error: error instanceof Error ? error.message : String(error) });
            throw error;
        }
        finally {
            detachFile(this.db, "restore_src");
        }
        this.appendLog({ event: "restore_done", from: file, backupId: manifest?.id ?? null, safetyBackupId: safetyBackup.id, actor });
        return { restored: true, safetyBackup, manifest };
    }
    isDue(plan: BackupPlan, now: Date): boolean {
        if (!plan.enabled || plan.frequency === "manual")
            return false;
        const [h, m] = plan.timeOfDay.split(":").map(Number);
        const slot = new Date(now);
        slot.setHours(h, m, 0, 0);
        if (now < slot)
            return false;
        if (plan.frequency === "weekly") {
            const base = plan.lastRunAt ? new Date(plan.lastRunAt) : null;
            return !base || now.getTime() - base.getTime() >= 7 * 86400000 - 60000;
        }
        const last = plan.lastRunAt ? new Date(plan.lastRunAt) : null;
        return !last || last < slot;
    }
    runDuePlans(now = new Date()): BackupInfo[] {
        const made: BackupInfo[] = [];
        const plans = this.listPlans();
        for (const plan of plans) {
            if (!this.isDue(plan, now))
                continue;
            try {
                made.push(this.createBackup({ directory: plan.directory, reason: "scheduled", planId: plan.id, actor: "scheduler" }));
                plan.lastRunAt = now.toISOString();
                this.applyRetention(plan);
            }
            catch (error) {
                this.appendLog({ event: "scheduled_backup_failed", planId: plan.id, error: error instanceof Error ? error.message : String(error) });
            }
        }
        if (made.length)
            this.writePlans(plans);
        return made;
    }
    private applyRetention(plan: BackupPlan) {
        if (!plan.keepLast)
            return;
        const mine = this.listBackups([plan.directory]).filter((b) => b.planId === plan.id && b.reason === "scheduled");
        for (const old of mine.slice(plan.keepLast)) {
            try {
                unlinkSync(old.path);
                unlinkSync(old.manifestPath);
                this.appendLog({ event: "backup_pruned_by_plan", planId: plan.id, id: old.id });
            }
            catch { }
        }
    }
}
