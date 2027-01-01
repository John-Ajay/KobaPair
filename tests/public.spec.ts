import { betaVersion } from "../src/beta";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("public Google signup and return login with a simulated identity provider", async ({
  page,
  context,
}) => {
  const port = process.env.WEBKIT ? "4291" : "4290",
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
 OAuth2Client.prototype.getToken=async()=>({tokens:{id_token:"example"}});
 OAuth2Client.prototype.verifyIdToken=async()=>({getPayload:()=>({email:"fictional@example.org",email_verified:true,nonce,sub:"sample-subject"})});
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
    await page.getByRole("button", { name: "New batch" }).click();
    await page.getByText("Fill example").click();
    const orders = page.getByLabel("Orders CSV");
    const examples = await orders.inputValue();
    await orders.fill(examples.replace("Ada", "sample@example.org"));
    await page.getByText("Preview batch").click();
    await expect(page.getByRole("alert")).toContainText("fictional data only");
    await orders.fill(examples);
    await page.getByText("Preview batch").click();
    const save = page.getByRole("button", { name: "Save batch" });
    await expect(save).toBeDisabled();
    await page.getByLabel("I confirm these are fictional records.").check();
    await orders.fill(examples + "\n");
    await page.getByText("Preview batch").click();
    await expect(save).toBeDisabled();
    await page.getByLabel("I confirm these are fictional records.").check();
    await save.click();
    await expect(page.locator("button.record")).toHaveCount(3);
    const id = page.url().split("business/")[1];
    const bad = await context.request.post(base + "/api", {
      headers: { Origin: base },
      data: {
        op: "draft",
        id,
        user: "fictional@example.org",
        customer: "sample@example.org",
        order: "A9",
        ref: "R9",
        amount: 200,
        rev: 1,
      },
    });
    expect(bad.status()).toBe(400);
    expect((await bad.json()).error).toContain("fictional data only");
    const call = async (data: Record<string, unknown>) =>
      context.request.post(base + "/api", {
        headers: { Origin: base },
        data: { user: "fictional@example.org", id, ...data },
      });
    const space = await (await call({ op: "read" })).json();
    const replace = { op: "replace", rev: space.rev, book: space.book };
    expect((await call(replace)).status()).toBe(400);
    const risky = JSON.parse(
      JSON.stringify(space.book).replace("Ada", "sample@example.org"),
    );
    const blocked = await call({ ...replace, book: risky, fictional: true });
    expect(blocked.status()).toBe(400);
    expect((await blocked.json()).error).toContain("fictional data only");
    expect((await (await call({ op: "read" })).json()).rev).toBe(space.rev);
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("button", { name: "Backups", exact: true }).click();
    await page.getByLabel("Restore backup").setInputFiles({
      name: "sample.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(risky)),
    });
    await expect(page.getByRole("alert")).toContainText("fictional data only");
    await page.goto(base + "/#account");
    await page.getByText("Sign out").click();
    await expect(page).toHaveURL(base + "/");
    expect((await (await post("session")).json()).user).toBeUndefined();
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByText("Continue with Google", { exact: true }),
    ).toBeVisible();
    await google();
    await expect(
      page.getByRole("button", { name: /Fictional Studio/ }),
    ).toHaveCount(1);
  } finally {
    child.kill();
  }
});

test("public email registration handles delivery failure, cooldown, code replay and workspace caps", async ({
  page,
  context,
}) => {
  const port = process.env.WEBKIT ? "4293" : "4292",
    base = "http://127.0.0.1:" + port;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
 globalThis.fetch=async(url,init)=>{
 if(url!=="https://api.brevo.com/v3/smtp/email") throw Error("unexpected destination");
 const body=JSON.parse(init.body);
 if(body.to[0].email==="fail@example.org")return new Response("",{status:503});
 process.send(body.textContent.match(/[0-9]{8}/)[0]);
 return Response.json({messageId:"fixture"},{status:201});
 };
 await import("./server.mjs");
 `,
    ],
    {
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: {
        ...process.env,
        PORT: port,
        APP_ORIGIN: base,
        KOBA_DATA: mkdtempSync(join(tmpdir(), "kp-email-")),
        KOBA_KEY: "b".repeat(64),
        KOBA_PILOT_EMAILS: "",
        KOBA_REGISTRATION: "public-email-google",
        KOBA_GOOGLE_ONLY: "",
        GOOGLE_CLIENT_ID: "example",
        GOOGLE_CLIENT_SECRET: "example",
        SMTP_URL: "",
        BREVO_API_KEY: "fixture",
        MAIL_FROM: "sender@example.org",
        DATABASE_URL: "",
        NODE_ENV: "test",
      },
    },
  );
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout!.once("data", () => resolve());
      child.once("exit", () => reject(Error("startup failed")));
    });
    const email = "owner@example.org",
      password = "Example-Only-Password-846";
    const post = async (op: string, data = {}) =>
      context.request.post(base + "/api", {
        headers: { Origin: base },
        data: { op, email, terms: betaVersion, ...data },
      });
    expect(
      (await post("register", { email: "fail@example.org" })).status(),
    ).toBe(503);
    await page.goto(base + "/#register");
    await page.getByLabel("Email address").fill(email);
    const delivered = new Promise<string>((resolve) =>
      child.once("message", (value) => resolve(String(value))),
    );
    await page
      .getByLabel(/I agree to the beta terms/)
      .first()
      .check();
    await page.getByText("Send code").click();
    await expect(page.getByLabel("Verification code")).toBeVisible();
    const code = await delivered;
    expect((await post("register")).status()).toBe(429);
    expect(
      (await post("verify", { code: "00000000", password })).status(),
    ).toBe(400);
    await page.getByLabel("Verification code").fill(code);
    await page.getByLabel("New password").fill(password);
    await page.getByLabel(/I agree to the beta terms/).check();
    await page.getByText("Save password").click();
    await expect(page.getByLabel("Owner name")).toBeVisible();
    expect((await post("verify", { code, password })).status()).toBe(400);
    const create = () =>
      post("create", {
        user: email,
        contact: "Sample",
        category: "Retail",
        name: "Test shop",
      });
    for (let i = 0; i < 5; i++) expect((await create()).status()).toBe(200);
    expect((await create()).status()).toBe(409);
    await page.reload();
    await page.getByText("Manage deletion", { exact: true }).click();
    await page
      .getByRole("button", { name: /Delete workspace · Test shop/ })
      .first()
      .click();
    await page.getByLabel("Current password").fill("Incorrect-Password-42");
    await page.getByText("Verify password").click();
    await expect(page.getByRole("alert")).toContainText(
      "Check your current password",
    );
    await page.getByLabel("Current password").fill(password);
    await page.getByText("Verify password").click();
    await page.getByLabel("Type DELETE Test shop").fill("DELETE Test shop");
    await page.getByLabel("I understand this is permanent.").check();
    await page.getByText("Permanently delete workspace").click();
    await expect(page.getByText(/Workspace deleted/)).toBeVisible();
    await page.reload();
    await page.getByText("Manage deletion", { exact: true }).click();
    await expect(
      page.getByRole("button", { name: /Delete workspace · Test shop/ }),
    ).toHaveCount(4);
  } finally {
    child.kill();
  }
});
