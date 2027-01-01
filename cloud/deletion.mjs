import { randomBytes } from "node:crypto";

// These short-lived opaque cookies never contain a browser-readable credential.
export function deletion({
  sid,
  user,
  proof,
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
  verifyPassword,
  setProof,
  setState,
}) {
  const lock = postgres ? " FOR UPDATE" : "";
  const denied =
    "Verification expired or records changed. Start again. Nothing was deleted.";
  const pack = (kind, value) =>
    Buffer.from(seal(kind + ":" + sid, JSON.stringify(value))).toString(
      "base64url",
    );
  const unpack = (kind, text) => {
    if (!text) return;
    try {
      return JSON.parse(
        open(kind + ":" + sid, Buffer.from(text, "base64url").toString()),
      );
    } catch {
      return;
    }
  };
  const key = (kind, text) => kind + ":" + mac(kind + ":" + sid + ":" + text);
  async function inspect(id, rev) {
    const u = await get(
      "SELECT google,secret FROM users WHERE email=?" + lock,
      user,
    );
    need(
      u &&
        (await get(
          "SELECT id FROM sessions WHERE id=? AND email=? AND expires>?",
          sid,
          user,
          Date.now(),
        )),
      401,
      "Sign in again.",
    );
    if (id === null) {
      need(
        !(await get("SELECT id FROM spaces WHERE owner=?", user)),
        409,
        "Delete each business you own separately first.",
      );
      return { u, target: { id: null, rev: null, name: user } };
    }
    need(
      typeof id === "string" &&
        id.length > 0 &&
        id.length <= 80 &&
        Number.isSafeInteger(rev),
    );
    const s = await get(
      "SELECT owner,name,rev FROM spaces WHERE id=?" + lock,
      id,
    );
    need(
      s?.owner === user &&
        (await get(
          "SELECT space FROM members WHERE email=? AND space=? AND role='Owner' AND accepted=1",
          user,
          id,
        )),
      403,
      "Only the business owner can delete this workspace.",
    );
    need(s.rev === rev, 409, denied);
    return { u, target: { id, rev, name: s.name } };
  }
  async function revoke() {
    if (proof)
      await run("DELETE FROM oauth_state WHERE id=?", key("erase", proof));
    setProof("", 0);
  }
  async function grant(target) {
    const expires = Date.now() + 180000;
    const text = pack("erase", {
      ...target,
      user,
      expires,
      nonce: randomBytes(24).toString("hex"),
    });
    await run(
      "INSERT INTO oauth_state VALUES(?,?)",
      key("erase", text),
      expires,
    );
    setProof(text, 180);
    return expires;
  }
  async function pending() {
    const p = unpack("erase", proof);
    if (
      !user ||
      !p ||
      p.user !== user ||
      p.expires <= Date.now() ||
      !(await get(
        "SELECT id FROM oauth_state WHERE id=? AND expires>?",
        key("erase", proof),
        Date.now(),
      ))
    )
      return null;
    return { id: p.id, rev: p.rev, name: p.name, expires: p.expires };
  }
  async function begin(a) {
    await limit("erase-check:" + user, 6);
    await revoke();
    await run("DELETE FROM oauth_state WHERE expires<=?", Date.now());
    const { u, target } = await transaction(() => inspect(a.id, a.rev));
    if (u.google) {
      need(google, 503, "Google verification is unavailable.");
      await limit("oauth", 120);
      const { cookie, url } = google.start();
      const state = "delete." + pack("check", { cookie, target, user });
      await run(
        "INSERT INTO oauth_state VALUES(?,?)",
        key("check", state),
        Date.now() + 300000,
      );
      setState(state);
      return { url };
    }
    need(
      u.secret &&
        typeof a.password === "string" &&
        a.password.length >= 12 &&
        a.password.length <= 128 &&
        (await verifyPassword(a.password, u.secret)),
      400,
      "Check your current password and try again.",
    );
    const expires = await transaction(async () => {
      const current = await inspect(target.id, target.rev);
      need(current.u.secret === u.secret, 409, denied);
      return grant(target);
    });
    return { verified: true, expires };
  }
  async function callback(state, params) {
    const v = unpack("check", state.slice(7));
    need(
      user &&
        v?.user === user &&
        (
          await run(
            "DELETE FROM oauth_state WHERE id=? AND expires>?",
            key("check", state),
            Date.now(),
          )
        ).changes === 1,
    );
    const data = await google.complete(v.cookie, params);
    await transaction(async () => {
      const { u, target } = await inspect(v.target.id, v.target.rev);
      need(data.email.trim().toLowerCase() === user && data.sub === u.google);
      await grant(target);
    });
  }
  async function finish(a) {
    const p = await pending();
    need(p && p.id === a.id && p.rev === a.rev, 409, denied);
    need(
      a.confirmation === "DELETE " + p.name && a.understood === true,
      400,
      "Type the full confirmation exactly.",
    );
    await transaction(async () => {
      const { target } = await inspect(p.id, p.rev);
      need(target.name === p.name && Date.now() < p.expires, 409, denied);
      const k = key("erase", proof);
      if (postgres) {
        need(
          (
            await get(
              "SELECT public.koba_erase(?,?,?,?,?) AS erased",
              sid,
              user,
              p.id,
              p.rev,
              k,
            )
          )?.erased,
          409,
          denied,
        );
      } else {
        need(
          (
            await run(
              "DELETE FROM oauth_state WHERE id=? AND expires>?",
              k,
              Date.now(),
            )
          ).changes === 1,
          409,
          denied,
        );
        if (p.id === null) {
          await run(
            "UPDATE spaces SET rev=rev+1 WHERE id IN (SELECT space FROM members WHERE email=?)",
            user,
          );
          await run("DELETE FROM members WHERE email=?", user);
          await run("DELETE FROM codes WHERE email=?", user);
          await run("DELETE FROM sessions WHERE email=?", user);
          need(
            (await run("DELETE FROM users WHERE email=?", user)).changes === 1,
            409,
            denied,
          );
        } else {
          await run("DELETE FROM drafts WHERE space=?", p.id);
          await run("DELETE FROM members WHERE space=?", p.id);
          need(
            (
              await run(
                "DELETE FROM spaces WHERE id=? AND owner=? AND rev=?",
                p.id,
                user,
                p.rev,
              )
            ).changes === 1,
            409,
            denied,
          );
        }
      }
    });
    setProof("", 0);
    return { deleted: p.id === null ? "account" : "workspace" };
  }
  return { begin, callback, pending, finish, revoke };
}
