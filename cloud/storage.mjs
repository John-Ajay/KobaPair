import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

export function vault(key) {
  if (!/^[a-f0-9]{64}$/i.test(key || ""))
    throw Error("A 32-byte hex KOBA_KEY is required");
  const material = Buffer.from(key, "hex");
  const mac = (label) =>
    createHmac("sha256", material).update(label).digest("hex");
  const dataKey = Buffer.from(mac("kobapair:storage:v1"), "hex");
  function seal(context, value) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", dataKey, iv);
    cipher.setAAD(Buffer.from(context));
    return (
      "v1." +
      Buffer.concat([
        iv,
        cipher.update(value, "utf8"),
        cipher.final(),
        cipher.getAuthTag(),
      ]).toString("base64")
    );
  }
  function open(context, value) {
    if (!value.startsWith("v1.")) throw Error("Unknown storage version");
    const raw = Buffer.from(value.slice(3), "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      dataKey,
      raw.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(raw.subarray(-16));
    return Buffer.concat([
      decipher.update(raw.subarray(12, -16)),
      decipher.final(),
    ]).toString("utf8");
  }
  return { mac, seal, open };
}
export async function storage(env, dir) {
  const url = env.DATABASE_URL,
    embedded = env.KOBA_PG_TEST === "1" && env.NODE_ENV === "test";
  const schema = url
    ? ""
    : readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  const context = new AsyncLocalStorage();
  let key = env.KOBA_KEY,
    query,
    transaction;
  if (url || embedded) {
    let engine;
    if (embedded) {
      const embeddedPackage = "@electric-sql/pglite";
      const { PGlite } = await import(embeddedPackage);
      engine = new PGlite();
      await engine.exec(schema);
      await engine.exec("CREATE ROLE kobapair_app LOGIN");
      await engine.exec(
        readFileSync(new URL("./deletion.sql", import.meta.url), "utf8"),
      );
    } else {
      const u = new URL(url);
      if (
        !["postgres:", "postgresql:"].includes(u.protocol) ||
        !u.hostname.endsWith(".neon.tech") ||
        !u.password
      )
        throw Error("Expected Neon PostgreSQL with TLS");
      engine = new pg.Pool({
        host: u.hostname,
        port: Number(u.port || 5432),
        database: decodeURIComponent(u.pathname.slice(1)),
        user: decodeURIComponent(u.username),
        password: decodeURIComponent(u.password),
        ssl: { rejectUnauthorized: true },
        onConnect: async (client) => {
          const socket = client.connection.stream;
          if (!socket.encrypted || !socket.authorized)
            throw Error("Unverified database TLS connection");
        },
        max: 4,
        connectionTimeoutMillis: 12000,
        idleTimeoutMillis: 15000,
      });
      engine.on("error", () => console.error("Postgres connection lost"));
    }
    query = async (q, ...args) => {
      let i = 0;
      const result = await (context.getStore() || engine).query(
        q.replace(/\?/g, () => "$" + ++i),
        args,
      );
      return {
        rows: result.rows,
        changes: result.rowCount ?? result.affectedRows,
      };
    };
    transaction = async (fn) => {
      if (embedded)
        return engine.transaction((client) => context.run(client, fn));
      const c = await engine.connect();
      try {
        await c.query("BEGIN");
        const value = await context.run(c, fn);
        await c.query("COMMIT");
        return value;
      } catch (err) {
        await c.query("ROLLBACK");
        throw err;
      } finally {
        c.release();
      }
    };
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const keyPath = resolve(dir, "vault.key");
    if (!key) {
      if (!existsSync(keyPath))
        writeFileSync(keyPath, randomBytes(32).toString("hex"), {
          flag: "wx",
          mode: 0o600,
        });
      key = readFileSync(keyPath, "utf8").trim();
    }
    const db = new DatabaseSync(resolve(dir, "store.sqlite"));
    db.exec(
      "PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA secure_delete=ON;" +
        schema,
    );
    if (
      !db
        .prepare("PRAGMA table_info(spaces)")
        .all()
        .some((c) => c.name === "contact")
    )
      db.exec("ALTER TABLE spaces ADD COLUMN contact TEXT");
    let tail = Promise.resolve();
    function serialize(fn) {
      const p = tail.then(fn);
      tail = p.catch(() => {});
      return p;
    }
    query = (q, ...args) => {
      const execute = () => {
        const statement = db.prepare(q);
        if (statement.columns().length) return { rows: statement.all(...args) };
        return statement.run(...args);
      };
      return context.getStore() ? execute() : serialize(execute);
    };
    transaction = (fn) =>
      serialize(async () => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const result = await context.run(db, fn);
          db.exec("COMMIT");
          return result;
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
      });
  }
  const { mac, open, seal } = vault(key);
  const get = async (...args) => (await query(...args)).rows[0],
    all = async (...args) => (await query(...args)).rows;
  await transaction(async () => {
    await query(
      "INSERT INTO key_check VALUES(1,?) ON CONFLICT(id) DO NOTHING",
      mac("key-check"),
    );
    if (
      (await get("SELECT marker FROM key_check WHERE id=1")).marker !==
      mac("key-check")
    )
      throw Error("Database key mismatch");
    if (!url && !embedded) {
      for (const row of await all(
        "SELECT id,book FROM spaces WHERE book IS NOT NULL AND book NOT LIKE 'v1.%'",
      )) {
        JSON.parse(row.book);
        await query(
          "UPDATE spaces SET book=? WHERE id=?",
          seal("book:" + row.id, row.book),
          row.id,
        );
      }
      for (const row of await all(
        "SELECT * FROM drafts WHERE ref<>'' OR amount<>0",
      )) {
        await query(
          "UPDATE drafts SET customer=?,ref='',amount=0 WHERE space=? AND id=?",
          seal(
            "draft:" + row.space + ":" + row.id,
            JSON.stringify([row.customer, row.ref, row.amount]),
          ),
          row.space,
          row.id,
        );
      }
    }
  });
  return {
    get,
    all,
    run: query,
    transaction,
    seal,
    open,
    mac,
    postgres: !!(url || embedded),
  };
}
