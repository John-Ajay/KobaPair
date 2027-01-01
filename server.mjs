import { deletion } from "./cloud/deletion.mjs";
import { betaVersion, checkSample, checkBook, betaError } from "./src/beta.ts";
import { createServer } from "node:http";
import { storage } from "./cloud/storage.mjs";
import {
  randomBytes,
  randomInt,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, extname } from "node:path";
import {
  checkConfig,
  providers,
  registrationPolicy,
} from "./cloud/providers.mjs";
import mail from "nodemailer";
import { validate, view } from "./src/ledger.ts";
import { review, decide } from "./src/domain/batch.ts";
const env = process.env,
  port = Number(env.PORT || 4196),
  origin = env.APP_ORIGIN || "http://127.0.0.1:" + port,
  secure = origin.startsWith("https://");
if (
  new URL(origin).origin !== origin ||
  (!secure && origin !== "http://127.0.0.1:" + port)
)
  throw Error("Use the loopback default or an HTTPS origin");
const dir = resolve(env.KOBA_DATA || resolve(homedir(), ".kobapair")),
  smtp =
    env.SMTP_URL && mail.createTransport(env.SMTP_URL, { requireTLS: true });
checkConfig(env, secure);
const { googleOnly, publicSignup } = registrationPolicy(env, secure);
const { get, all, run, seal, open, mac, transaction, postgres } = await storage(
  env,
  dir,
);
const { google, deliver } = providers(env, origin);
const token = () => randomBytes(32).toString("hex"),
  hash = (s) => createHash("sha256").update(s).digest("hex");
const derive = async (p, s) =>
  await promisify(scrypt)(p, s, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 160 * 1024 * 1024,
  });
function need(
  ok,
  status = 400,
  message = "Check the information you entered.",
) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const clean = (s, n = 80) => {
  need(
    typeof s === "string" &&
      s.trim() &&
      s.length <= n &&
      !/[\x00-\x1f\x7f]/.test(s),
  );
  return s.trim();
};
function emailOf(s) {
  const e = clean(s, 254).toLowerCase();
  need(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e));
  return e;
}
const testers = new Set(
  (env.KOBA_PILOT_EMAILS || "").split(",").filter(Boolean).map(emailOf),
);
if (secure && !publicSignup && !testers.size)
  throw Error("Configure pilot accounts before HTTPS startup");
function requireTester(email) {
  need(
    !testers.size || testers.has(email),
    403,
    "This private pilot is limited to invited testers.",
  );
}
async function limit(k, n, windowMs = 600000) {
  const now = Date.now();
  await run("DELETE FROM quotas WHERE expires<=?", now);
  const row = await get(
    "INSERT INTO quotas VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=quotas.hits+1 RETURNING hits",
    mac("rate:" + k),
    now + windowMs,
  );
  need(
    row.hits <= n,
    429,
    windowMs === 60000
      ? "Wait one minute before requesting another code."
      : "Too many attempts. Please try again later.",
  );
}
async function send(email, subject, text) {
  if (env.BREVO_API_KEY) {
    await limit("mail:" + new Date().toISOString().slice(0, 10), 280, 86400000);
    return deliver(email, subject, text);
  }
  if (smtp)
    await smtp.sendMail({ from: env.MAIL_FROM, to: email, subject, text });
  else
    writeFileSync(
      resolve(dir, Date.now() + "-" + token().slice(0, 8) + ".mail"),
      [email, subject, text].join("\n"),
      { mode: 0o600 },
    );
}
const cookieName = secure ? "__Host-koba" : "koba",
  flags = "; Path=/; HttpOnly; SameSite=Lax" + (secure ? "; Secure" : "");
let deriving = 0;
async function password(p, s) {
  need(deriving < 2, 429, "Server busy. Try again.");
  deriving++;
  try {
    return await derive(p, s);
  } finally {
    deriving--;
  }
}
async function shape(space, role) {
  const b = JSON.parse(
      space.book ? open("book:" + space.id, space.book) : null,
    ),
    info = {
      id: space.id,
      name: space.name,
      category: space.category,
      role,
      rev: space.rev,
      contact: role === "Owner" ? space.contact : undefined,
    };
  if (role === "Dispatch")
    return {
      ...info,
      ready: b
        ? b.batches.flatMap((_, i) =>
            review(view(b, i))
              .filter((r) => r.status === "Approved")
              .map((r) => r.id),
          )
        : [],
    };
  const drafts =
    role === "Accountant"
      ? []
      : await all(
          "SELECT id,customer,ref,amount FROM drafts WHERE space=?",
          space.id,
        );
  for (const d of drafts) {
    [d.customer, d.ref, d.amount] = JSON.parse(
      open("draft:" + space.id + ":" + d.id, d.customer),
    );
  }
  if (role === "Sales") return { ...info, drafts };
  return {
    ...info,
    drafts,
    book: b,
    members:
      role === "Owner"
        ? await all(
            "SELECT email,role,accepted FROM members WHERE space=?",
            space.id,
          )
        : [],
  };
}
const api = async (req, res) => {
  const url = new URL(req.url, origin),
    path = url.pathname;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'",
  );
  if (secure) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  if (path === "/health" && req.method === "GET") return res.end("ok");
  need(req.headers.host === new URL(origin).host, 403);
  const cookies = Object.fromEntries(
    (req.headers.cookie || "").split(/;\s*/).map((v) => v.split("=")),
  );
  const sid = hash(cookies[cookieName] || ""),
    now = Date.now();
  const proofCookie = secure ? "__Host-koba-erase" : "koba-erase";
  const eraser = (user) =>
    deletion({
      sid,
      user,
      proof: cookies[proofCookie],
      seal,
      open,
      mac,
      get,
      run,
      transaction,
      postgres,
      need,
      google,
      limit,
      verifyPassword: async (value, secret) => {
        const [salt, digest] = secret.split(":");
        return timingSafeEqual(
          await password(value, salt),
          Buffer.from(digest, "hex"),
        );
      },
      setProof: (value, seconds) =>
        res.setHeader(
          "Set-Cookie",
          proofCookie + "=" + value + flags + "; Max-Age=" + seconds,
        ),
      setState: (value) =>
        res.setHeader(
          "Set-Cookie",
          "kpstate=" + value + flags + "; Max-Age=300",
        ),
    });
  async function login(email) {
    await run("DELETE FROM sessions WHERE id=? OR expires<=?", sid, Date.now());
    const id = token();
    await run(
      "INSERT INTO sessions VALUES(?,?,?)",
      hash(id),
      email,
      Date.now() + 28800000,
    );
    res.setHeader(
      "Set-Cookie",
      cookieName + "=" + id + flags + "; Max-Age=28800",
    );
  }
  function redirect(to) {
    res.writeHead(302, { Location: to });
    res.end();
  }
  if (req.method === "GET" && path === "/google") return redirect("/#register");
  if (req.method === "GET" && path === "/oauth" && google) {
    res.setHeader("Set-Cookie", "kpstate=" + flags + "; Max-Age=0");
    try {
      if (cookies.kpstate?.startsWith("delete.")) {
        const actor = (
          await get(
            "SELECT email FROM sessions WHERE id=? AND expires>?",
            sid,
            now,
          )
        )?.email;
        need(actor);
        requireTester(actor);
        await eraser(actor).callback(cookies.kpstate, url.searchParams);
        return redirect("/#account");
      }
      need(
        cookies.kpstate &&
          (
            await run(
              "DELETE FROM oauth_state WHERE id=? AND expires>?",
              hash(betaVersion + ":" + cookies.kpstate),
              now,
            )
          ).changes === 1,
      );
      const data = await google.complete(cookies.kpstate, url.searchParams);
      const e = emailOf(data.email);
      requireTester(e);
      const u = await get("SELECT * FROM users WHERE email=?", e);
      await transaction(async () => {
        if (!u)
          await run("INSERT INTO users(email,google) VALUES(?,?)", e, data.sub);
        else need(u.google === data.sub);
        await login(e);
      });
      return redirect("/#account");
    } catch {
      return redirect("/#google-error");
    }
  }
  if (req.method === "GET" || req.method === "HEAD") {
    const file = path === "/" ? "index.html" : path.slice(1);
    need(
      /^(index\.html|credits\.txt|assets\/[\w.-]+\.(js|css|svg|woff2|txt))$/.test(
        file,
      ),
      404,
    );
    let bytes;
    try {
      bytes = readFileSync(resolve("dist", file));
    } catch {
      need(false, 404);
    }
    res.setHeader(
      "Content-Type",
      {
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".html": "text/html; charset=utf-8",
      }[extname(file)] || "text/plain",
    );
    return res.end(bytes);
  }
  need(
    path === "/api" &&
      req.method === "POST" &&
      req.headers.origin === origin &&
      req.headers["content-type"] === "application/json",
    403,
  );
  let bytes = 0,
    parts = [];
  for await (const part of req) {
    bytes += part.length;
    need(bytes <= 16000000, 413);
    parts.push(part);
  }
  const a = JSON.parse(Buffer.concat(parts).toString());
  need(a && typeof a.op === "string");
  const op = a.op;
  function reply(o = {}) {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(o));
  }
  if (
    op === "google" ||
    (publicSignup && !googleOnly && (op === "register" || op === "verify"))
  )
    need(
      a.terms === betaVersion,
      400,
      "Review the current beta terms and confirm fictional use.",
    );
  if (op === "google" && google) {
    await limit("oauth", 120);
    const { url: target, cookie } = google.start();
    await run("DELETE FROM oauth_state WHERE expires<=?", now);
    await run(
      "INSERT INTO oauth_state VALUES(?,?)",
      hash(betaVersion + ":" + cookie),
      now + 300000,
    );
    res.setHeader("Set-Cookie", "kpstate=" + cookie + flags + "; Max-Age=300");
    return reply({ url: target });
  }
  if (["register", "reset", "verify", "recover", "login"].includes(op)) {
    need(!googleOnly, 403, "Use Google to continue.");
    await limit("global", 100);
    await run("DELETE FROM codes WHERE expires<=?", now);
    const email = emailOf(a.email);
    requireTester(email);
    const u = await get("SELECT * FROM users WHERE email=?", email);
    if (op === "register" || op === "reset") {
      await limit("send" + email, 5);
      await limit("resend:" + op + ":" + email, 1, 60000);
      if ((op === "register" && !u) || (op === "reset" && u?.secret)) {
        const code = String(randomInt(10000000, 100000000));
        await run(
          "INSERT INTO codes VALUES(?,?,?,?,0) ON CONFLICT(email,kind) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,tries=0",
          email,
          op,
          mac("code:" + email + ":" + op + ":" + code),
          now + 600000,
        );
        try {
          await send(
            email,
            "KobaPair " + op,
            "Your " +
              op +
              " code is " +
              code +
              ". It expires in 10 minutes. Do not share it.",
          );
        } catch {
          await run(
            "DELETE FROM codes WHERE email=? AND kind=? AND hash=?",
            email,
            op,
            mac("code:" + email + ":" + op + ":" + code),
          );
          need(false, 503, "Verification mail unavailable. Try again later.");
        }
      }
      return reply();
    }
    need(
      typeof a.password === "string" &&
        a.password.length >= 12 &&
        a.password.length <= 128,
      400,
      "Use 12–128 characters.",
    );
    await limit("auth" + email, 12);
    if (op === "login") {
      const [salt, digest] = (
        u?.secret || token() + ":" + token() + token()
      ).split(":");
      const match = timingSafeEqual(
        await password(a.password, salt),
        Buffer.from(digest, "hex"),
      );
      await transaction(async () => {
        need(
          match &&
            u?.secret &&
            (
              await get(
                "SELECT secret FROM users WHERE email=?" +
                  (postgres ? " FOR UPDATE" : ""),
                email,
              )
            )?.secret === u.secret,
          401,
          "Email or password is incorrect.",
        );
        await login(email);
      });
    } else {
      const kind = op === "verify" ? "register" : "reset",
        row = await get(
          "UPDATE codes SET tries=tries+1 WHERE email=? AND kind=? AND tries<5 RETURNING *",
          email,
          kind,
        );
      need(
        row &&
          row.tries <= 5 &&
          row.expires > now &&
          row.hash === mac("code:" + email + ":" + kind + ":" + String(a.code)),
        400,
        "Invalid or expired code. Request a new code.",
      );
      const salt = token(),
        secret =
          salt + ":" + (await password(a.password, salt)).toString("hex");
      await transaction(async () => {
        need(
          (
            await run(
              "DELETE FROM codes WHERE email=? AND kind=? AND hash=? AND expires>?",
              email,
              kind,
              row.hash,
              Date.now(),
            )
          ).changes === 1,
        );
        if (op === "verify")
          await run(
            "INSERT INTO users(email,secret) VALUES(?,?)",
            email,
            secret,
          );
        else {
          await run("UPDATE users SET secret=? WHERE email=?", secret, email);
          await run("DELETE FROM sessions WHERE email=?", email);
        }
        await login(email);
      });
    }
    return reply();
  }
  const user = (
    await get("SELECT email FROM sessions WHERE id=? AND expires>?", sid, now)
  )?.email;
  if (user && op !== "logout") requireTester(user);
  if (op === "session")
    return reply({
      user,
      pendingDeletion: user ? await eraser(user).pending() : null,
      googleIdentity: user
        ? !!(await get("SELECT google FROM users WHERE email=?", user))?.google
        : false,
      google: !!google,
      googleOnly,
      restricted: testers.size > 0,
      local: !googleOnly && !smtp && !env.BREVO_API_KEY,
      spaces: user
        ? await all(
            "SELECT id,name,role,accepted,rev FROM members JOIN spaces ON space=id WHERE email=?",
            user,
          )
        : [],
    });
  need(user, 401, "Sign in again.");
  need(a.user === user, 403, "Account changed. Reload this page.");
  if (op === "beginDeletion") return reply(await eraser(user).begin(a));
  if (op === "cancelDeletion") {
    await eraser(user).revoke();
    return reply();
  }
  if (op === "finishDeletion") {
    const result = await eraser(user).finish(a);
    if (result.deleted === "account")
      res.setHeader("Set-Cookie", cookieName + "=" + flags + "; Max-Age=0");
    return reply(result);
  }
  if (op === "logout") {
    await run("DELETE FROM sessions WHERE id=?", sid);
    res.setHeader("Set-Cookie", cookieName + "=" + flags + "; Max-Age=0");
    return reply();
  }
  if (publicSignup) {
    try {
      if (op === "create") checkSample(a.name, a.contact, a.category);
      if (op === "draft") checkSample(a.order, a.customer, a.ref);
      if (op === "decision") checkSample(a.reason);
    } catch (err) {
      need(
        false,
        400,
        err.message === betaError ? betaError : "Invalid business records.",
      );
    }
  }
  let invitation;
  const output = await transaction(async () => {
    need(
      await get(
        "SELECT id FROM sessions WHERE id=? AND email=? AND expires>?",
        sid,
        user,
        Date.now(),
      ),
      401,
      "Sign in again.",
    );
    const reply = (o = {}) => o;
    if (op === "create") {
      // Serialize workspace creation per owner, including concurrent function instances.
      if (postgres)
        await get("SELECT email FROM users WHERE email=? FOR UPDATE", user);
      const owned = await get(
        "SELECT COUNT(*) AS total FROM spaces WHERE owner=?",
        user,
      );
      need(
        Number(owned.total) < 5,
        409,
        "You can own up to five workspaces. Open an existing business.",
      );
      const id = token(),
        name = clean(a.name, 60),
        category = clean(a.category, 50);
      await run(
        "INSERT INTO spaces(id,name,category,owner,contact) VALUES(?,?,?,?,?)",
        id,
        name,
        category,
        user,
        clean(a.contact, 70),
      );
      await run("INSERT INTO members VALUES(?,?,?,1)", id, user, "Owner");
      return reply({ id });
    }
    const id = clean(a.id);
    if (postgres) await get("SELECT id FROM spaces WHERE id=? FOR UPDATE", id);
    const m = await get(
      "SELECT * FROM members WHERE space=? AND email=?",
      id,
      user,
    );
    need(m, 403, "Workspace unavailable.");
    if (op === "accept") {
      await run(
        "UPDATE members SET accepted=1 WHERE space=? AND email=?",
        id,
        user,
      );
      return reply();
    }
    need(m.accepted, 403);
    const space = await get("SELECT * FROM spaces WHERE id=?", id),
      role = m.role,
      owner = role === "Owner";
    if (op === "read") return reply(await shape(space, role));
    if (op === "ping") return reply({ rev: space.rev, role });
    need(
      a.rev === space.rev,
      409,
      "Workspace changed. Reload before continuing.",
    );
    if (op === "invite" || op === "remove") {
      need(owner, 403);
      const email = emailOf(a.email);
      if (op === "invite") {
        need(!googleOnly, 403, "Invitations require email delivery.");
        requireTester(email);
      }
      need(email !== user);
      if (op === "remove")
        await run("DELETE FROM members WHERE space=? AND email=?", id, email);
      else {
        need(["Accountant", "Dispatch", "Sales"].includes(a.role));
        await limit("invite" + user, 15);
        need(
          !(await get(
            "SELECT email FROM members WHERE space=? AND email=?",
            id,
            email,
          )),
          400,
          "This person already has access or a pending invitation.",
        );
        await run("INSERT INTO members VALUES(?,?,?,0)", id, email, a.role);
      }
      await run("UPDATE spaces SET rev=rev+1 WHERE id=?", id);
      if (op === "invite") invitation = { email, role: a.role };
      return reply();
    }
    let book = JSON.parse(space.book ? open("book:" + id, space.book) : null);
    if (op === "draft" || op === "discard") {
      need(owner || role === "Sales", 403);
      const order = clean(a.order, 64);
      need(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(order));
      if (op === "discard")
        await run("DELETE FROM drafts WHERE space=? AND id=?", id, order);
      else {
        need(
          !/^[=+@-]/.test(clean(a.customer)) &&
            !/^[=+@-]/.test(clean(a.ref)) &&
            Number.isSafeInteger(a.amount) &&
            a.amount > 0 &&
            !book?.batches.some((b) => b.orders.some((o) => o.id === order)),
        );
        await run(
          "INSERT INTO drafts VALUES(?,?,?,?,?) ON CONFLICT(space,id) DO UPDATE SET customer=excluded.customer,ref=excluded.ref,amount=excluded.amount",
          id,
          order,
          seal(
            "draft:" + id + ":" + order,
            JSON.stringify([clean(a.customer), clean(a.ref), a.amount]),
          ),
          "",
          0,
        );
      }
    } else if (op === "replace") {
      need(owner, 403);
      const old = book;
      book = a.book;
      need(book);
      validate(book);
      if (publicSignup) {
        need(
          a.fictional === true,
          400,
          "Confirm fictional records before saving.",
        );
        try {
          checkBook(book);
        } catch {
          need(false, 400, betaError);
        }
      }
      need(
        !old || old.account === book.account,
        400,
        "The receiving account must stay the same.",
      );
    } else if (op === "decision") {
      need(owner || role === "Accountant", 403);
      need(
        ["approve", "undo"].includes(a.action) && book && book.batches[a.index],
      );
      const result = decide(
        view(book, a.index),
        a.order,
        a.action,
        clean(a.reason, 500),
        a.checked === true,
      );
      book.batches[a.index].events = result.events;
    } else if (op === "ship") {
      need(owner || role === "Dispatch", 403);
      need(book);
      const i = book.batches.findIndex((b) =>
        b.orders.some((o) => o.id === a.order),
      );
      need(
        i >= 0 &&
          review(view(book, i)).some(
            (r) => r.id === a.order && r.status === "Approved",
          ),
      );
      const batch = book.batches[i];
      batch.shipped = [...(batch.shipped || []), a.order];
    } else need(false, 403);
    if (book) validate(book);
    const plain = JSON.stringify(book);
    const value = seal("book:" + id, plain);
    need(plain.length <= 4000000, 413, "Workspace size limit reached.");
    need(
      (
        await run(
          "UPDATE spaces SET book=?,rev=rev+1 WHERE id=? AND rev=?",
          value,
          id,
          space.rev,
        )
      ).changes,
      409,
    );
    return reply(
      await shape({ ...space, book: value, rev: space.rev + 1 }, role),
    );
  });
  if (invitation) {
    try {
      await send(
        invitation.email,
        "KobaPair invitation",
        "You have a " +
          invitation.role +
          " invitation. Sign in at " +
          origin +
          "/#account to review it.",
      );
    } catch {
      return reply({ warning: "Invitation saved. Email delivery failed." });
    }
  }
  return reply(output);
};
export const handleRequest = (req, res) =>
  api(req, res).catch((err) => {
    if (res.headersSent) return res.end();
    res.writeHead(err.status || 400, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: err.status
          ? err.message
          : "Request failed. Check the data and try again.",
      }),
    );
  });
if (env.KOBA_FUNCTION !== "1")
  createServer(handleRequest).listen(port, "127.0.0.1", () =>
    console.log(
      origin,
      googleOnly
        ? "Google sign-in"
        : smtp || env.BREVO_API_KEY
          ? "Mail configured"
          : "Local test inbox in " + dir,
    ),
  );
