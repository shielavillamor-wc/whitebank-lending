// Prepares the isolated UI e2e database before the API starts (design D10). Plain JS so the
// Playwright web server can run it: create the database if missing, drop the schema, migrate, seed.
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const url = process.env.DATABASE_URL;
const name = url ? new URL(url).pathname.slice(1) : "";
if (!name.endsWith("_e2e")) {
  console.error(`UI e2e: refusing to reset database "${name}"; DATABASE_URL must name a database ending in _e2e`);
  process.exit(1);
}

const admin = new URL(url);
admin.pathname = "/postgres";
const a = new pg.Client({ connectionString: admin.toString() });
await a.connect();
const exists = await a.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
if (exists.rowCount === 0) await a.query(`CREATE DATABASE "${name}"`);
await a.end();

const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await c.end();

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../api");
for (const cmd of ["run", "seed"]) {
  execFileSync(process.execPath, ["-r", "dotenv/config", "dist/database/cli.js", cmd], { cwd: apiDir, env: process.env, stdio: "inherit" });
}
