import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LocalDatabase } from "./database";
const SESSION_SECONDS = 8 * 60 * 60;
const SCRYPT_KEY_LENGTH = 64;
function loadOrCreateSecret(dataDirectory: string): Buffer {
    const path = join(dataDirectory, ".session-secret");
    if (existsSync(path))
        return readFileSync(path);
    const secret = randomBytes(48);
    writeFileSync(path, secret, { mode: 0o600, flag: "wx" });
    return secret;
}
function hashPassword(password: string): string {
    const salt = randomBytes(16);
    const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH, { N: 16384, r: 8, p: 1 });
    return `scrypt$16384$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}
function verifyPassword(password: string, stored: string): boolean {
    const [algorithm, n, r, p, saltText, hashText] = stored.split("$");
    if (algorithm !== "scrypt" || !n || !r || !p || !saltText || !hashText)
        return false;
    try {
        const expected = Buffer.from(hashText, "base64url");
        const actual = scryptSync(password, Buffer.from(saltText, "base64url"), expected.length, {
            N: Number(n), r: Number(r), p: Number(p),
        });
        return expected.length === actual.length && timingSafeEqual(expected, actual);
    }
    catch {
        return false;
    }
}
export class LocalManagerAuth {
    private readonly db: LocalDatabase;
    private readonly secret: Buffer;
    private readonly attempts = new Map<string, {
        count: number;
        blockedUntil: number;
    }>();
    constructor(db: LocalDatabase, dataDirectory: string) {
        this.db = db;
        this.secret = loadOrCreateSecret(dataDirectory);
    }
    isConfigured(): boolean {
        const row: any = this.db.prepare("SELECT id FROM manager_credentials LIMIT 1").get();
        return Boolean(row);
    }
    setup(username: string, password: string, now = new Date()): void {
        const normalizedUsername = username.trim();
        if (this.isConfigured())
            throw new Error("manager_already_configured");
        if (normalizedUsername.length < 3 || normalizedUsername.length > 64)
            throw new Error("invalid_username");
        if (!/^\d{8,256}$/.test(password))
            throw new Error("weak_password");
        this.db.exec("BEGIN IMMEDIATE");
        try {
            if (this.isConfigured())
                throw new Error("manager_already_configured");
            this.db.prepare(`INSERT INTO manager_credentials (id, username, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)`)
                .run("manager-primary", normalizedUsername, hashPassword(password), now.toISOString(), now.toISOString());
            this.db.exec("COMMIT");
        }
        catch (error) {
            try {
                this.db.exec("ROLLBACK");
            }
            catch { }
            throw error;
        }
    }
    login(username: string, password: string, ip: string, now = new Date()): string {
        const timestamp = now.getTime();
        const attempt = this.attempts.get(ip) ?? { count: 0, blockedUntil: 0 };
        if (attempt.blockedUntil > timestamp)
            throw new Error("login_temporarily_locked");
        const row: any = this.db.prepare("SELECT id, username, password_hash FROM manager_credentials WHERE username = ? LIMIT 1").get(username.trim());
        const valid = Boolean(row && verifyPassword(password, String(row.password_hash)));
        if (!valid) {
            attempt.count += 1;
            if (attempt.count >= 5) {
                attempt.count = 0;
                attempt.blockedUntil = timestamp + 5 * 60 * 1000;
            }
            this.attempts.set(ip, attempt);
            throw new Error("invalid_credentials");
        }
        this.attempts.delete(ip);
        this.db.prepare("UPDATE manager_credentials SET last_login_at = ? WHERE id = ?").run(now.toISOString(), String(row.id));
        const payload = Buffer.from(JSON.stringify({ sub: String(row.id), username: String(row.username), exp: Math.floor(timestamp / 1000) + SESSION_SECONDS, nonce: randomBytes(12).toString("base64url") })).toString("base64url");
        const signature = createHmac("sha256", this.secret).update(payload).digest("base64url");
        return `${payload}.${signature}`;
    }
    verify(token: string | undefined): {
        id: string;
        username: string;
    } | null {
        if (!token)
            return null;
        const [payload, signature] = token.split(".");
        if (!payload || !signature)
            return null;
        const expected = createHmac("sha256", this.secret).update(payload).digest();
        let actual: Buffer;
        try {
            actual = Buffer.from(signature, "base64url");
        }
        catch {
            return null;
        }
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
            return null;
        try {
            const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
                sub?: string;
                username?: string;
                exp?: number;
            };
            if (!data.sub || !data.username || !Number.isFinite(data.exp) || (data.exp ?? 0) <= Math.floor(Date.now() / 1000))
                return null;
            return { id: data.sub, username: data.username };
        }
        catch {
            return null;
        }
    }
}
