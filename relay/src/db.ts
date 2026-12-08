// The one SQLite file. Everything kept belongs to a tenant, a wallet address; "" is a self-hosted
// relay's single owner.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

// hedges and policy were keyed without a tenant, so they are remade rather than altered
const TABLES: Record<string, string> = {
  rows: "id TEXT PRIMARY KEY, body TEXT NOT NULL, tenant TEXT NOT NULL DEFAULT ''",
  watches: "id TEXT PRIMARY KEY, body TEXT NOT NULL, tenant TEXT NOT NULL DEFAULT ''",
  fired: "watch TEXT NOT NULL, at INTEGER NOT NULL, value REAL, row TEXT, tenant TEXT NOT NULL DEFAULT ''",
  drafts: "at INTEGER NOT NULL, tenant TEXT NOT NULL DEFAULT ''",
  hedges: "tenant TEXT NOT NULL DEFAULT '', surface TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (tenant, surface)",
  policy: "tenant TEXT PRIMARY KEY, body TEXT NOT NULL",
  sessions: "hash TEXT PRIMARY KEY, tenant TEXT NOT NULL, expires INTEGER NOT NULL",
  tokens: "id TEXT PRIMARY KEY, tenant TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created INTEGER NOT NULL",
};

/** `home`: the tenant that data from before tenants goes to, once. */
export function openDb(file: string, home = "") {
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout = 5000"); // a replicator may hold the file for a moment
  const columns = (table: string) => (db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as { name: string }[]).map((c) => c.name);
  const old = Object.keys(TABLES).filter((t) => columns(t).length && !columns(t).includes("tenant"));
  const moving = home && Object.keys(TABLES).some((t) => columns(t).length && (old.includes(t) || db.prepare(`SELECT 1 FROM ${t} WHERE tenant = '' LIMIT 1`).get()));
  // a copy as it was, before anything is moved
  if ((old.length || moving) && file !== ":memory:" && !existsSync(`${file}.before-tenants`)) db.prepare("VACUUM INTO ?").run(`${file}.before-tenants`);
  db.exec("BEGIN");
  for (const table of old) {
    if (table === "hedges" || table === "policy") {
      db.exec(`ALTER TABLE ${table} RENAME TO ${table}_old; CREATE TABLE ${table} (${TABLES[table]})`);
      db.exec(table === "hedges" ? "INSERT INTO hedges (surface, body) SELECT surface, body FROM hedges_old" : "INSERT INTO policy (tenant, body) SELECT '', body FROM policy_old");
      db.exec(`DROP TABLE ${table}_old`);
    } else db.exec(`ALTER TABLE ${table} ADD COLUMN tenant TEXT NOT NULL DEFAULT ''`);
  }
  for (const [table, shape] of Object.entries(TABLES)) db.exec(`CREATE TABLE IF NOT EXISTS ${table} (${shape})`);
  db.exec("CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  if (home) for (const table of Object.keys(TABLES)) db.prepare(`UPDATE OR IGNORE ${table} SET tenant = ? WHERE tenant = ''`).run(home);
  db.exec("COMMIT");
  return db;
}
