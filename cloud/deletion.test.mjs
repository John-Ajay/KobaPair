import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storage } from "./storage.mjs";
import { deletion } from "./deletion.mjs";

for (const pg of [false, true])
  test(
    (pg ? "Restricted PostgreSQL" : "SQLite") +
      " deletion boundaries, rollback and session revocation",
    async () => {
      const db = await storage(
        {
          KOBA_KEY: "c".repeat(64),
          KOBA_PG_TEST: pg ? "1" : "",
          NODE_ENV: "test",
        },
        mkdtempSync(join(tmpdir(), "koba-erase-")),
      );
      const { get, run } = db;
      for (const email of ["a", "b"]) {
        await run("INSERT INTO users(email,secret) VALUES(?,'fixture')", email);
        await run(
          "INSERT INTO sessions VALUES(?,?,?)",
          email,
          email,
          Date.now() + 600000,
        );
        await run(
          "INSERT INTO spaces(id,name,owner,category) VALUES(?,'Store',?,'Shop')",
          email,
          email,
        );
        await run("INSERT INTO members VALUES(?,?,'Owner',1)", email, email);
      }
      await run(
        "INSERT INTO sessions VALUES('other','a',?)",
        Date.now() + 600000,
      );
      await run(
        "INSERT INTO codes VALUES('a','reset','hash',?,0)",
        Date.now() + 600000,
      );
      await run("INSERT INTO drafts VALUES('a','1','fixture','',0)");
      await run(
        "INSERT INTO members VALUES('a','b','Sales',1),('b','a','Sales',0)",
      );
      if (pg) {
        for (const sql of readFileSync(
          new URL("./privileges.sql", import.meta.url),
          "utf8",
        ).split(";"))
          if (sql.trim()) await run(sql);
        await run("SET ROLE kobapair_app");
        for (const table of ["spaces", "users"])
          await assert.rejects(
            run("DELETE FROM " + table),
            /permission denied/,
          );
      }
      let proof;
      const service = (sid = "a", user = "a", token = proof) =>
        deletion({
          ...db,
          sid,
          user,
          proof: token,
          need: (ok, status) => {
            if (!ok) throw Error(String(status));
          },
          verifyPassword: async (p) => p === "correct-test",
          limit: async () => {},
          setProof: (value) => (proof = value),
        });
      const item = {
        id: "a",
        rev: 0,
        password: "correct-test",
        confirmation: "DELETE Store",
        understood: true,
      };
      const account = {
        ...item,
        id: null,
        rev: null,
        confirmation: "DELETE a",
      };
      await assert.rejects(service("b", "b").begin(item), /403/);
      await assert.rejects(service().begin(account), /409/);
      await assert.rejects(
        service().begin({ ...item, password: "bad-password" }),
        /400/,
      );
      await service().begin(item);
      const canceled = proof;
      await service().revoke();
      await assert.rejects(service("a", "a", canceled).finish(item), /409/);
      await service().begin(item);
      await assert.rejects(service("other").finish(item), /409/);
      await assert.rejects(
        service().finish({ ...item, confirmation: "DELETE" }),
        /400/,
      );
      await assert.rejects(
        service().finish({ ...item, understood: false }),
        /400/,
      );
      await assert.rejects(service().finish(account), /409/);
      await run("UPDATE spaces SET rev=1 WHERE id='a'");
      await assert.rejects(service().finish(item), /409/);
      item.rev = 1;
      if (!pg) {
        await run("UPDATE oauth_state SET expires=0");
        await assert.rejects(service().finish(item), /409/);
        await service().begin(item);
        await run(
          "CREATE TRIGGER stop BEFORE DELETE ON spaces BEGIN SELECT RAISE(ABORT,'test fault'); END",
        );
        await assert.rejects(service().finish(item), /test fault/);
        assert.ok(await get("SELECT id FROM drafts WHERE space='a'"));
        assert.ok(await get("SELECT email FROM members WHERE space='a'"));
        await run("DROP TRIGGER stop");
      }
      await service().begin(item);
      const done = service();
      if (pg) {
        await assert.rejects(
          db.transaction(async () => {
            const record = await get(
              "SELECT id FROM oauth_state WHERE id LIKE 'erase:%'",
            );
            const erase = (sid, who, id, rev, proof) =>
              get(
                "SELECT public.koba_erase(?,?,?,?,?) AS erased",
                sid,
                who,
                id,
                rev,
                proof,
              );
            for (const args of [
              ["other", "b", "b", 0, record.id],
              ["a", "a", "b", 0, record.id],
              ["a", "a", "a", 0, record.id],
              ["a", "a", null, null, record.id],
              ["a", "a", "a", 1, "login"],
            ]) {
              assert.equal((await erase(...args)).erased, false);
            }
            assert.equal(
              (await erase("a", "a", "a", 1, record.id)).erased,
              true,
            );
            throw Error("rollback fixture");
          }),
          /rollback fixture/,
        );
        assert.ok(await get("SELECT id FROM drafts WHERE space='a'"));
        assert.ok(await get("SELECT email FROM members WHERE space='a'"));
      }
      assert.equal((await done.finish(item)).deleted, "workspace");
      await assert.rejects(done.finish(item), /409/);
      for (const table of ["members", "drafts"])
        assert.equal(
          await get("SELECT * FROM " + table + " WHERE space='a'"),
          undefined,
        );
      assert.ok(await get("SELECT * FROM users WHERE email='a'"));
      await service().begin(account);
      assert.equal((await service().finish(account)).deleted, "account");
      for (const table of ["members", "codes", "sessions", "users"])
        assert.equal(
          await get("SELECT * FROM " + table + " WHERE email='a'"),
          undefined,
        );
      assert.equal((await get("SELECT rev FROM spaces WHERE id='b'")).rev, 1);
      assert.ok(await get("SELECT * FROM sessions WHERE email='b'"));
    },
  );
