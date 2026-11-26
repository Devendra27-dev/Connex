// Applies supabase/migrations/*.sql in order to SUPABASE_DB_URL, tracking applied files in
// supabase_migrations.connex_applied. Alternative: `supabase db push` with the Supabase CLI.
import { config } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

config({ path: ".env.local" });
const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("Set SUPABASE_DB_URL in .env.local (Supabase → Project settings → Database → connection string), or run `supabase db push`.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
await client.query("create schema if not exists supabase_migrations; create table if not exists supabase_migrations.connex_applied (name text primary key, applied_at timestamptz default now())");
const done = new Set((await client.query("select name from supabase_migrations.connex_applied")).rows.map((r) => r.name));
const dir = "supabase/migrations";
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  if (done.has(f)) { console.log(`skip  ${f}`); continue; }
  const sql = fs.readFileSync(path.join(dir, f), "utf8");
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("insert into supabase_migrations.connex_applied(name) values ($1)", [f]);
    await client.query("commit");
    console.log(`apply ${f}`);
  } catch (e) {
    await client.query("rollback");
    console.error(`FAILED ${f}: ${(e as Error).message}`);
    process.exit(1);
  }
}
await client.end();
