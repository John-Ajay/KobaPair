import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { vault, storage } from "./storage.mjs";
import { providers, checkConfig } from "./providers.mjs";
const key = randomBytes(32).toString("hex"),
  origin = "http://127.0.0.1:4196",
  env = {
    GOOGLE_CLIENT_ID: "example",
    GOOGLE_CLIENT_SECRET: "test",
    BREVO_API_KEY: "test",
    MAIL_FROM: "test@example.com",
  };
test("encrypted records bind to workspace and reject damage", () => {
  const v = vault(key),
    data = "fictional ₦100",
    enc = v.seal("book:a", data);
  assert.equal(v.open("book:a", enc), data);
  assert.notEqual(enc, v.seal("book:a", data));
  assert.throws(() => v.open("book:b", enc));
  assert.throws(() => v.open("book:a", enc.slice(0, -8)));
  assert.throws(() => vault("bad"));
});
test("SQLite migrates legacy ledger and drafts, rejects wrong key and rolls back", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kp-migration-"));
  const db = new DatabaseSync(join(dir, "store.sqlite"));
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  db.exec(
    "INSERT INTO users(email) VALUES('a');INSERT INTO spaces(id,name,owner,category,book) VALUES('s','test','a','shop','{}');INSERT INTO drafts VALUES('s','D','private customer','ref',300);",
  );
  db.close();
  const store = await storage({ KOBA_KEY: key }, dir);
  const row = await store.get("SELECT * FROM drafts");
  assert.equal(row.ref, "");
  assert.equal(row.amount, 0);
  assert(!row.customer.includes("private customer"));
  assert.equal(
    JSON.parse(store.open("draft:s:D", row.customer))[0],
    "private customer",
  );
  assert.equal(
    store.open("book:s", (await store.get("SELECT book FROM spaces")).book),
    "{}",
  );
  await assert.rejects(
    store.transaction(async () => {
      await store.run("UPDATE spaces SET rev=2");
      throw Error("cancel");
    }),
  );
  assert.equal((await store.get("SELECT rev FROM spaces")).rev, 0);
  await assert.rejects(
    storage({ KOBA_KEY: randomBytes(32).toString("hex") }, dir),
    /mismatch/,
  );
});
test("Google authorization binds callback, state, verifier, nonce, audience and verified email", async (t) => {
  const { google } = providers(env, origin);
  const { url, cookie } = google.start(),
    p = new URL(url).searchParams;
  assert.equal(p.get("redirect_uri"), origin + "/oauth");
  assert.equal(p.get("code_challenge_method"), "S256");
  assert.ok(p.get("code_challenge"));
  assert.equal(p.get("nonce"), cookie.split(".")[2]);
  const params = new URLSearchParams({ code: "test", state: p.get("state") });
  await assert.rejects(
    google.complete(cookie, new URLSearchParams()),
    /expired/,
  );
  t.mock.method(OAuth2Client.prototype, "getToken", async (o) => {
    assert.equal(o.codeVerifier, cookie.split(".")[1]);
    return { tokens: { id_token: "test" } };
  });
  const data = {
    sub: "1",
    nonce: p.get("nonce"),
    email_verified: true,
    email: "test@example.com",
  };
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async (o) => {
    assert.equal(o.audience, env.GOOGLE_CLIENT_ID);
    return { getPayload: () => data };
  });
  assert.equal((await google.complete(cookie, params)).email, data.email);
  data.email_verified = false;
  await assert.rejects(google.complete(cookie, params));
  data.email_verified = true;
  data.nonce = "wrong";
  await assert.rejects(google.complete(cookie, params));
});
test("Brevo HTTPS delivery accepts message IDs and rejects failed sends", async () => {
  const address = "owner@example.com";
  await providers(env, origin, async (url, init) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(init.redirect, "error");
    assert.equal(JSON.parse(init.body).to[0].email, address);
    return Response.json({ messageId: "id" }, { status: 201 });
  }).deliver(address, "Test", "Example");
  for (const status of [201, 401, 429, 500])
    await assert.rejects(
      providers(env, origin, async () => Response.json({}, { status })).deliver(
        address,
        "Test",
        "Example",
      ),
    );
});
test("incomplete production configuration refuses startup", () => {
  const full = {
    ...env,
    KOBA_KEY: key,
    DATABASE_URL: "postgres://example",
    NODE_ENV: "production",
    KOBA_REGISTRATION: "public-email-google",
  };
  assert.doesNotThrow(() => checkConfig(full, true));
  for (const k of Object.keys(full).filter((k) => k !== "NODE_ENV"))
    assert.throws(() => checkConfig({ ...full, [k]: "" }, true));
  assert.throws(() => checkConfig(full, false));
  assert.throws(() => checkConfig({ ...full, KOBA_PG_TEST: "1" }, true));
});
test("staging SQL limits the application role to required operations", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      readFileSync(new URL("./schema.sql", import.meta.url), "utf8"),
    );
    await db.exec("CREATE ROLE kobapair_app LOGIN");
    await db.exec(
      readFileSync(new URL("./privileges.sql", import.meta.url), "utf8"),
    );
    await db.exec("SET ROLE kobapair_app");
    await db.exec(
      "INSERT INTO key_check VALUES(1,'sample') ON CONFLICT(id) DO NOTHING; INSERT INTO users(email) VALUES ('owner@example.com'); INSERT INTO spaces(id,name,category,owner) VALUES ('a','Sample','Test','owner@example.com');UPDATE spaces SET rev=rev+1 WHERE id='a';",
    );
    assert.equal((await db.query("SELECT rev FROM spaces")).rows[0].rev, 1);
    await assert.rejects(
      db.exec("CREATE TABLE forbidden(id text)"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec("UPDATE key_check SET marker='other'"),
      /permission denied/,
    );
    await assert.rejects(db.exec("DELETE FROM users"), /permission denied/);
  } finally {
    await db.close();
  }
});

test("pilot restricts email, invites and active sessions", async (t) => {
  const { spawn } = await import("node:child_process");
  const { once } = await import("node:events");
  const { readdirSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "kp-pilot-"));
  const port = process.env.KOBA_PG_TEST === "1" ? 4277 : 4276;
  const base = "http://127.0.0.1:" + port;
  const email = "tester@example.invalid",
    outside = "visitor@example.invalid";
  let child;
  async function start(list) {
    child = spawn(process.execPath, ["server.mjs"], {
      env: {
        ...process.env,
        PORT: String(port),
        APP_ORIGIN: base,
        KOBA_DATA: dir,
        KOBA_PILOT_EMAILS: list,
        NODE_ENV: "test",
        KOBA_PG_TEST: "",
        DATABASE_URL: "",
        SMTP_URL: "",
        BREVO_API_KEY: "",
        GOOGLE_CLIENT_SECRET: "",
        GOOGLE_CLIENT_ID: "",
        RENDER: "",
        KOBA_KEY: key,
      },
    });
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve);
      child.once("exit", () => reject(Error("server stopped")));
    });
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
  }
  t.after(stop);
  let cookie = "";
  async function post(op, data = {}) {
    return fetch(base + "/api", {
      method: "POST",
      headers: {
        Origin: base,
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify({ op, ...data }),
    });
  }
  await start(email.toUpperCase());
  for (const op of ["register", "reset", "verify", "recover", "login"])
    assert.equal((await post(op, { email: outside })).status, 403);
  assert.equal(readdirSync(dir).filter((n) => n.endsWith(".mail")).length, 0);
  assert.equal((await post("register", { email })).status, 200);
  const code = readFileSync(
    join(
      dir,
      readdirSync(dir).find((n) => n.endsWith(".mail")),
    ),
    "utf8",
  ).match(/[0-9]{8}/)[0];
  const verified = await post("verify", {
    email,
    code,
    password: randomBytes(24).toString("hex"),
  });
  assert.equal(verified.status, 200);
  cookie = verified.headers.get("set-cookie").split(";")[0];
  const created = await post("create", {
    user: email,
    name: "Pilot",
    category: "Test",
    contact: "Owner",
  });
  assert.equal(created.status, 200);
  const space = (await (await post("session")).json()).spaces[0].id;
  const denied = await post("invite", {
    user: email,
    email: outside,
    id: space,
    role: "Sales",
    rev: 0,
  });
  assert.match((await denied.json()).error, /invited testers/);
  await stop();
  await start(outside);
  assert.equal((await post("session")).status, 403);
  assert.equal((await post("logout", { user: email })).status, 200);
  assert.equal((await post("session")).status, 200);
});

test("Netlify signup is opt-in and conflicting launch settings fail closed", () => {
  const base = {
    KOBA_FUNCTION: "1",
    DATABASE_URL: "postgres://example",
    KOBA_KEY: key,
    GOOGLE_CLIENT_ID: "example",
    GOOGLE_CLIENT_SECRET: "test",
  };
  assert.throws(() => checkConfig(base, true));
  assert.doesNotThrow(() =>
    checkConfig({ ...base, KOBA_PILOT_EMAILS: "owner@example.org" }, true),
  );
  const open = { ...base, KOBA_REGISTRATION: "public-google" };
  assert.doesNotThrow(() => checkConfig(open, true));
  for (const extra of [
    { KOBA_PILOT_EMAILS: "owner@example.org" },
    { KOBA_GOOGLE_ONLY: "1" },
    { KOBA_REGISTRATION: "yes" },
    { KOBA_REGISTRATION: "public-email-google" },
    { BREVO_API_KEY: "test", MAIL_FROM: "owner@example.org" },
  ])
    assert.throws(() => checkConfig({ ...open, ...extra }, true));
});
