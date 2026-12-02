import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { openLocalDatabase } from "./database";
import { LocalManagerAuth } from "./auth";
import { createLocalApi } from "./api";
import { BackupService } from "./backup";
export interface LocalHostOptions {
    dataDirectory: string;
    migrationFile: string;
    staticDirectory?: string;
    port?: number;
    host?: string;
}
export interface LocalHostHandle {
    server: Server;
    port: number;
    close: () => Promise<void>;
}
export async function startLocalHost(options: LocalHostOptions): Promise<LocalHostHandle> {
    const db = openLocalDatabase(options.dataDirectory, options.migrationFile);
    const auth = new LocalManagerAuth(db, options.dataDirectory);
    const backups = new BackupService(db, options.dataDirectory);
    const app = createLocalApi(db, auth, options.staticDirectory, backups);
    const timer = setInterval(() => { try {
        backups.runDuePlans();
    }
    catch { } }, 60000);
    timer.unref();
    const server = createServer(app);
    const port = options.port ?? 3210;
    const host = options.host ?? "0.0.0.0";
    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
            server.removeListener("error", reject);
            resolve();
        });
    });
    const address = server.address();
    const actualPort = address && typeof address !== "string" ? address.port : port;
    return {
        server,
        port: actualPort,
        close: () => new Promise<void>((resolve, reject) => {
            clearInterval(timer);
            server.close((error) => {
                try {
                    db.close();
                }
                catch { }
                if (error)
                    reject(error);
                else
                    resolve();
            });
        }),
    };
}
export function defaultMigrationPath(projectRoot: string) {
    return join(projectRoot, "database", "migrations", "0001_dawacost_next.sql");
}
