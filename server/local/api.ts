import express, { type NextFunction, type Request, type Response } from "express";
import { networkInterfaces } from "node:os";
import { join, basename } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import type { LocalDatabase } from "./db-ops";
import { LocalManagerAuth } from "./auth";
import { BackupService } from "./backup";
import { createRouter } from "./router";
const text = (value: unknown, max = 200) => typeof value === "string" ? value.trim().slice(0, max) : "";
const isoNow = () => new Date().toISOString();
function isPrivateNetworkAddress(address: string | undefined): boolean {
    if (!address)
        return false;
    const normalized = address.replace(/^::ffff:/i, "").split("%", 1)[0].toLowerCase();
    if (normalized === "::1" || normalized === "localhost")
        return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:"))
        return true;
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
        return false;
    const [a, b] = parts;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}
function isLoopbackAddress(address: string | undefined) {
    if (!address)
        return false;
    const normalized = address.replace(/^::ffff:/i, "").split("%", 1)[0].toLowerCase();
    return normalized === "::1" || normalized === "127.0.0.1" || normalized.startsWith("127.");
}
export function createLocalApi(db: LocalDatabase, auth: LocalManagerAuth, staticDirectory?: string, backups?: BackupService) {
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "2mb" }));
    app.use((req, res, next) => {
        if (!isPrivateNetworkAddress(req.socket.remoteAddress))
            return res.status(403).json({ error: "private_network_only" });
        return next();
    });
    app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (!origin || origin === "null" || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            if (origin)
                res.setHeader("Access-Control-Allow-Origin", origin);
            res.setHeader("Vary", "Origin");
            res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
            res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
            if (req.method === "OPTIONS")
                return res.sendStatus(204);
            return next();
        }
        return res.status(403).json({ error: "origin_not_allowed" });
    });
    const requireManager = (req: Request, res: Response, next: NextFunction) => {
        const header = req.headers.authorization ?? "";
        const token = header.startsWith("Bearer ") ? header.slice(7) : "";
        const manager = auth.verify(token);
        if (!manager)
            return res.status(401).json({ error: "manager_auth_required" });
        (req as Request & {
            manager?: typeof manager;
        }).manager = manager;
        next();
    };
    app.get("/api/health", (_req, res) => res.json({ ok: true, app: "Dawacost Next", time: isoNow() }));
    app.get("/api/network", (_req, res) => {
        const addresses = Object.values(networkInterfaces()).flatMap((entries) => (entries ?? [])
            .filter((entry) => !entry.internal && entry.family === "IPv4" && isPrivateNetworkAddress(entry.address))
            .map((entry) => entry.address));
        return res.json({ port: 3210, addresses: [...new Set(addresses)] });
    });
    app.get("/api/setup/status", (_req, res) => res.json({ managerConfigured: auth.isConfigured() }));
    app.post("/api/setup", (req, res) => {
        if (!isLoopbackAddress(req.socket.remoteAddress))
            return res.status(403).json({ error: "manager_setup_local_only" });
        try {
            auth.setup(text(req.body?.username, 64), typeof req.body?.password === "string" ? req.body.password : "");
            return res.status(201).json({ configured: true });
        }
        catch (error) {
            return res.status(400).json({ error: error instanceof Error ? error.message : "invalid" });
        }
    });
    app.get("/api/auth/session", requireManager, (req, res) => {
        const manager = (req as Request & {
            manager?: {
                id: string;
                username: string;
            };
        }).manager;
        return res.json({ manager });
    });
    app.post("/api/auth/login", (req, res) => {
        try {
            const token = auth.login(text(req.body?.username, 64), typeof req.body?.password === "string" ? req.body.password : "", req.ip ?? "unknown");
            return res.json({ token, expiresInSeconds: 8 * 60 * 60, role: "manager" });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : "login_failed";
            return res.status(message === "login_temporarily_locked" ? 429 : 401).json({ error: message });
        }
    });
    app.post("/api/backups/upload", requireManager, express.raw({ type: "*/*", limit: "500mb" }), (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            if (!Buffer.isBuffer(req.body) || req.body.length < 100)
                throw new Error("invalid_upload");
            const raw = basename(String(req.query.name ?? "upload.sqlite")).replace(/[^\w.\-\u0600-\u06FF]/g, "_") || "upload.sqlite";
            const dir = join(backups.defaultDirectory, "incoming");
            mkdirSync(dir, { recursive: true });
            const path = join(dir, `${Date.now()}-${raw.endsWith(".sqlite") ? raw : `${raw}.sqlite`}`);
            writeFileSync(path, req.body, { flag: "wx" });
            return res.status(201).json({ path });
        }
        catch (error) {
            return res.status(400).json({ error: error instanceof Error ? error.message : "invalid_upload" });
        }
    });
    app.get("/api/backups/download", requireManager, (req, res) => {
        try {
            if (!backups)
                throw new Error("backups_unavailable");
            const wanted = String(req.query.path ?? "");
            const hit = backups.listBackups().find((b) => b.path === wanted);
            if (!hit)
                throw new Error("backup_file_not_found");
            return res.download(hit.path, hit.fileName);
        }
        catch (error) {
            return res.status(404).json({ error: error instanceof Error ? error.message : "backup_file_not_found" });
        }
    });
    const router = createRouter(db, backups);
    app.all("/api/*", (req, res) => {
        const header = req.headers.authorization ?? "";
        const manager = auth.verify(header.startsWith("Bearer ") ? header.slice(7) : "");
        const result = router.handle(req.method, req.path, req.query as Record<string, any>, req.body, { actor: manager?.username ?? "", canWrite: Boolean(manager) });
        return res.status(result.status).json(result.json);
    });
    if (staticDirectory) {
        app.use(express.static(staticDirectory, { index: false, fallthrough: true, etag: true, maxAge: "1h" }));
        app.get("*", (req, res, next) => {
            if (req.path.startsWith("/api/"))
                return next();
            return res.sendFile(join(staticDirectory, "index.html"));
        });
    }
    return app;
}
