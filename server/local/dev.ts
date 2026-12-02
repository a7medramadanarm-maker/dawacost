import { resolve } from "node:path";
import { startLocalHost } from "./index";
const projectRoot = process.cwd();
const dataDirectory = process.env.DAWACOST_DATA_DIR || resolve(projectRoot, ".dawacost-local-data");
const migrationFile = resolve(projectRoot, "database/migrations/0001_dawacost_next.sql");
const port = Number(process.env.DAWACOST_PORT || 3210);
const host = process.env.DAWACOST_HOST || "0.0.0.0";
const localHost = await startLocalHost({ dataDirectory, migrationFile, port, host });
process.stdout.write(`Dawacost Next local API listening on ${host}:${localHost.port}\n`);
const shutdown = async () => {
    await localHost.close();
    process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
