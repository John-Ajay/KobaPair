import { betaVersion } from "../src/beta";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Verified deletion, cancellation, export and clean re-registration", async ({
  page,
  context,
}) => {
  const port = process.env.WEBKIT ? "4321" : "4320",
    base = "http://127.0.0.1:" + port;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
 import {OAuth2Client} from 'google-auth-library';
 let nonce;
 const build=OAuth2Client.prototype.generateAuthUrl;
 OAuth2Client.prototype.generateAuthUrl=function(o){nonce=o.nonce;return build.call(this,o)};
 OAuth2Client.prototype.getToken=async(o)=>({tokens:{id_token:o.code}});
 OAuth2Client.prototype.verifyIdToken=async(o)=>({getPayload:()=>({email:"fictional@example.org",email_verified:true,nonce,sub:o.idToken==="wrong"?"another":"sample-subject"})});
 await import("./server.mjs");
 `,
    ],
    {
      env: {
        ...process.env,
        PORT: port,
        APP_ORIGIN: base,
        KOBA_DATA: mkdtempSync(join(tmpdir(), "kp-google-")),
        KOBA_KEY: "b".repeat(64),
        KOBA_PILOT_EMAILS: "",
        KOBA_REGISTRATION: "public-google",
        KOBA_GOOGLE_ONLY: "",
        GOOGLE_CLIENT_ID: "example",
        GOOGLE_CLIENT_SECRET: "example",
        SMTP_URL: "",
        BREVO_API_KEY: "",
        DATABASE_URL: "",
        NODE_ENV: "test",
      },
    },
  );
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout.once("data", () => resolve());
      child.once("exit", () => reject(Error("startup failed")));
    });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(base + "/#register");
    await expect(
      page.getByText("Continue with Google", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Email address")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    const post = async (op: string) =>
      context.request.post(base + "/api", {
        headers: { Origin: base },
        data: { op, email: "fake@example.org" },
      });
    expect((await post("register")).status()).toBe(403);
    async function google() {
      const start = await context.request.post(base + "/api", {
        headers: { Origin: base },
        data: { op: "google", terms: betaVersion },
      });
      expect(start.status()).toBe(200);
      const state = new URL((await start.json()).url).searchParams.get("state");
      const callback = base + "/oauth?code=fixture&state=" + state;
      const done = await context.request.get(callback, { maxRedirects: 0 });
      expect(done.headers().location).toBe("/#account");
      expect(
        (await context.request.get(callback, { maxRedirects: 0 })).headers()
          .location,
      ).toBe("/#google-error");
      await page.goto(base + "/#account");
      await page.reload();
    }
    expect((await post("google")).status()).toBe(400);
    expect(
      (
        await context.request.post(base + "/api", {
          headers: { Origin: base },
          data: { op: "google", terms: "old" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await context.request.get(base + "/google", { maxRedirects: 0 })
      ).headers().location,
    ).toBe("/#register");
    const signIn = page.getByRole("button", { name: "Continue with Google" });
    await signIn.click();
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await expect(page).toHaveURL(base + "/#register");
    await page.getByRole("checkbox").check();
    await page.route("https://accounts.google.com/**", (r) =>
      r.fulfill({ body: "Mock identity provider", contentType: "text/plain" }),
    );
    await signIn.click();
    await expect(page).toHaveURL(/^https:\/\/accounts.google.com\//);
    await google();
    await page.getByLabel("Owner name").fill("Sample Owner");
    await page.getByLabel("Business name").fill("Fictional Studio");
    await page.getByLabel("Business category").fill("Retail");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page.locator(".emptyBusiness")).toBeVisible();
    await page.goto(base + "/#account");
    const manage = page.getByText("Manage deletion", { exact: true });
    const account = page.getByRole("button", { name: "Delete my account" });
    const workspace = page.getByRole("button", {
      name: /Delete workspace · Fictional Studio/,
    });
    const verify = async (code = "fixture") => {
      await page.getByRole("button", { name: "Verify with Google" }).click();
      await page.waitForURL(/^https:\/\/accounts.google.com\//);
      const state = new URL(page.url()).searchParams.get("state");
      await page.goto(base + "/oauth?code=" + code + "&state=" + state);
    };
    await manage.click();
    await expect(account).toBeDisabled();
    await workspace.click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText("Download workspace data").click(),
    ]);
    expect(
      JSON.parse(
        (await import("node:fs")).readFileSync(await file.path(), "utf8"),
      ).name,
    ).toBe("Fictional Studio");
    await verify("wrong");
    await expect(page.getByText(/Google verification failed/)).toBeVisible();
    await manage.click();
    await workspace.click();
    await verify();
    await page.getByText("Cancel deletion").click();
    await expect(manage).toBeVisible();
    await page.reload();
    await manage.click();
    await workspace.click();
    await verify();
    const confirm = page.getByRole("button", { name: /Permanently delete/ });
    const field = page.getByLabel(/^Type DELETE/);
    await field.fill("DELETE Fictional");
    await page.getByLabel("I understand this is permanent.").check();
    await expect(confirm).toBeDisabled();
    await field.fill("DELETE Fictional Studio");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await confirm.click();
    await expect(page.getByText(/Workspace deleted/)).toBeVisible();
    await page.reload();
    await manage.click();
    await expect(workspace).toHaveCount(0);
    const peer = await context.newPage();
    await peer.goto(base + "/#account");
    await expect(
      peer.getByText("My businesses", { exact: true }),
    ).toBeVisible();
    await page.bringToFront();
    await account.click();
    await verify();
    await field.fill("DELETE fictional@example.org");
    const [exported] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText("Download account data").click(),
    ]);
    expect(
      JSON.parse(
        (await import("node:fs")).readFileSync(await exported.path(), "utf8"),
      ),
    ).toEqual({ user: "fictional@example.org", spaces: [] });
    await expect(confirm).toBeDisabled();
    await page.getByLabel("I understand this is permanent.").check();
    await confirm.click();
    await expect(page.getByText(/Account deleted/)).toBeVisible();
    expect((await (await post("session")).json()).user).toBeFalsy();
    await peer.bringToFront();
    await expect(
      peer.getByText("Continue with Google", { exact: true }),
    ).toBeVisible();
    await peer.close();
    await google();
    await expect(page.getByLabel("Owner name")).toBeVisible();
    expect((await (await post("session")).json()).spaces).toEqual([]);
  } finally {
    child.kill();
  }
});
