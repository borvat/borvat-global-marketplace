// Unix-only disposable PostgreSQL for allowlisted, synthetic integration
// tests. No DSN, role, port, existing data directory or migration directory
// can be supplied by a caller. The private socket is created for this run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  existsSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = createRequire(
  new URL("../../apps/marketplace/package.json", import.meta.url),
);
const { Pool } = require("pg");
const port = 55432;
function pathFor(key) {
  const value = process.env[key];
  assert.ok(value?.startsWith("/"), key + " needs an absolute path");
  const path = realpathSync(value);
  assert.match(path, /^\/[a-zA-Z0-9_./-]+$/);
  return path;
}
export async function freshPostgres() {
  assert.ok(process.getuid?.() > 0, "use a local non-root account");
  assert.ok(
    !Object.keys(process.env).some(
      (k) =>
        /^(?:PG(?:HOST|USER|PASSWORD|PORT|DATABASE|SERVICE|SSLMODE|PASSFILE|OPTIONS|DATA)|DATABASE_URL|SUPABASE_.+)$/i.test(
          k,
        ) && process.env[k],
    ),
    "remove inherited connection settings",
  );
  const bin = pathFor("BORVAT_TEST_PG_BIN");
  const base = pathFor("BORVAT_TEST_TEMP");
  assert.ok(
    base.length < 70,
    "short test directory required for a private socket",
  );
  const dir = mkdtempSync(join(base, "pg-"));
  const data = join(dir, "fresh");
  const log = join(dir, "log");
  const role = "borvat_local_lab";
  const run = (file, args) =>
    execFileSync(join(bin, file), args, {
      cwd: dir,
      env: { LC_ALL: "C", TZ: "UTC", HOME: dir, PATH: "/usr/bin:/bin" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30000,
    }).trim();
  let pool,
    closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    try {
      await pool?.end();
    } finally {
      if (existsSync(join(data, "postmaster.pid")))
        run("pg_ctl", ["-D", data, "-m", "fast", "-t", "20", "-w", "stop"]);
      assert.ok(!existsSync(join(data, "postmaster.pid")));
      // Only remove the new private directory after the cluster is stopped.
      rmSync(dir, { recursive: true });
    }
  }
  try {
    assert.equal(statSync(dir).mode & 0o777, 0o700);
    const version = run("postgres", ["--version"]);
    assert.match(version, /PostgreSQL\) 17\./);
    run("initdb", [
      "--auth-local=trust",
      "--auth-host=reject",
      "--no-sync",
      "--locale=C",
      "--encoding=UTF8",
      "-U",
      role,
      "-D",
      data,
    ]);
    run("pg_ctl", [
      "-D",
      data,
      "-l",
      log,
      "-t",
      "20",
      "-w",
      "-o",
      "-c listen_addresses= -k " +
        dir +
        " -p " +
        port +
        " -c unix_socket_permissions=0700 -c max_connections=16 -c shared_buffers=16MB -c jit=off -c timezone=UTC -c log_min_error_statement=panic -c log_min_messages=panic",
      "start",
    ]);
    pool = new Pool({
      host: dir,
      port,
      database: "postgres",
      user: role,
      password: "local-simulation-only",
      ssl: false,
      max: 10,
      connectionTimeoutMillis: 4000,
      statement_timeout: 8000,
      lock_timeout: 4500,
      idle_in_transaction_session_timeout: 12000,
    });
    const check = await pool.query(
      "select current_database() as db,current_user as role,inet_server_addr() as address,current_setting('listen_addresses') as hosts,current_setting('data_directory') as root,current_setting('unix_socket_directories') as socket",
    );
    assert.deepEqual(check.rows, [
      {
        db: "postgres",
        role,
        address: null,
        hosts: "",
        root: data,
        socket: dir,
      },
    ]);
    return { pool, version, close };
  } catch (e) {
    await close();
    throw e;
  }
}
