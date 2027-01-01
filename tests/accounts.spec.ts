import { test, expect, type APIRequestContext } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const port = process.env.WEBKIT ? "4231" : "4230",
  url = "http://127.0.0.1:" + port;
const dir = mkdtempSync(join(tmpdir(), "kobapair-test-"));
let child: ChildProcess;
const pass = "Local-example-only-823";
function code(email: string, kind = "register") {
  const file = readdirSync(dir)
    .reverse()
    .find(
      (f) =>
        f.endsWith(".mail") &&
        readFileSync(join(dir, f), "utf8").startsWith(
          email + "\nKobaPair " + kind,
        ),
    );
  return readFileSync(join(dir, file!), "utf8").match(/\d{8}/)![0];
}
function post(r: APIRequestContext, op: string, data: object = {}) {
  return r.post(url + "/api", {
    headers: { Origin: url },
    data: { op, ...data },
  });
}
async function ok(r: APIRequestContext, op: string, data: object = {}) {
  const res = await post(r, op, data);
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}
test.beforeAll(async () => {
  child = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      PORT: port,
      KOBA_DATA: dir,
      APP_ORIGIN: url,
      SMTP_URL: "",
      BREVO_API_KEY: "",
      GOOGLE_CLIENT_SECRET: "",
      DATABASE_URL: "",
      RENDER: "",
      KOBA_KEY: "a".repeat(64),
      GOOGLE_CLIENT_ID: "",
      NODE_ENV: "test",
    },
  });
  await new Promise<void>((resolve, reject) => {
    child.stderr!.on("data", (d) => console.error(String(d)));
    child.stdout!.once("data", () => resolve());
    child.once("exit", () => reject(Error("Server stopped")));
  });
});
test.afterAll(() => child?.kill());
for (const width of [390, 1440])
  test("private account journey " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.setViewportSize({ width, height: 850 });
    const email = "shop" + width + "@example.com";
    const click = async (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.goto(url);
    await page.getByText("Try the demo").click();
    await expect(page.locator("button.record")).toHaveCount(8);
    await expect(page.getByLabel("New batch")).toHaveCount(0);
    await page.goto(url);
    await page
      .getByRole("link", { name: "Create account", exact: true })
      .click();
    await expect(page.getByText("Create your account")).toBeVisible();
    await expect(page.getByText("How we use your data")).toBeVisible();
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel(/I agree to the beta terms/).check();
    await click("Send code");
    await page.getByLabel("Verification code").waitFor();
    await page.getByLabel("Verification code").fill(code(email));
    await page.getByLabel("New password").fill(pass);
    await page.getByLabel(/I agree to the beta terms/).check();
    await click("Save password");
    await page.getByLabel("Owner name").fill("Sample Owner");
    await page.getByLabel("Business name").fill("Juniper Studio");
    await page.getByLabel("Business category").fill("Retail");
    await click("Create workspace");
    await expect(page.locator(".emptyBusiness")).toBeVisible();
    const privateURL = page.url();
    await click("New batch");
    await click("Fill example");
    await click("Preview batch");
    await page.getByLabel(/I confirm these are fictional/).check();
    await click("Save batch");
    await expect(page.locator("button.record")).toHaveCount(3);
    await page.locator("button.record").first().click();
    await page.getByRole("checkbox").check();
    await page
      .getByLabel("Decision reason")
      .fill("Confirmed in fictional records");
    await click("Approve order");
    await expect(page.locator(".record .Approved")).toHaveCount(1);
    await page.reload();
    await expect(page.locator(".record .Approved")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await click("Business settings");
    await page.getByLabel("Staff email").fill("staff" + width + "@example.com");
    await click("Invite staff");
    await expect(page.getByText(/Pending/)).toBeVisible();
    await click("Sign out");
    await page.waitForURL(url + "/");
    await page.goto(privateURL);
    await expect(page.locator("button.record")).toHaveCount(0);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(pass);
    await click("Sign in");
    await page
      .getByRole("button", { name: "Juniper Studio Owner", exact: true })
      .click();
    await expect(page.locator(".record .Approved")).toHaveCount(1);
    await click("Business settings");
    await page.getByText("My businesses", { exact: false }).click();
    await page.getByLabel("Owner name").fill("Sample Owner");
    await page.getByLabel("Business name").fill("Separate business");
    await page.getByLabel("Business category").fill("Other");
    await click("Create workspace");
    await expect(page.locator(".emptyBusiness")).toContainText(
      "Separate business",
    );
    await expect(page.locator("button.record")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
test("tenant boundaries, invitations, permissions, concurrency and recovery", async ({
  playwright,
}) => {
  const owner = await playwright.request.newContext(),
    other = await playwright.request.newContext();
  const user = "owner@example.com",
    staff = "staff@example.com";
  for (const [r, email] of [
    [owner, user],
    [other, staff],
  ] as const) {
    await ok(r, "register", { email });
    const auth = { email, code: code(email), password: pass };
    expect(
      (await post(r, "verify", { ...auth, code: "00000000" })).status(),
    ).toBe(400);
    await ok(r, "verify", auth);
    expect((await post(r, "verify", auth)).status()).toBe(400);
  }
  const { id } = await ok(owner, "create", {
    user,
    name: "A",
    category: "Shop",
    contact: "Demo",
  });
  const base = { id, user },
    member = { id, user: staff };
  const b = {
    version: 1,
    active: 0,
    account: "NGN",
    batches: [
      {
        orders: [{ id: "A1", ref: "TX", name: "Ada", due: 100 }],
        credits: [{ id: "C", ref: "TX", amount: 100 }],
        events: [],
      },
    ],
  };
  expect((await post(other, "read", member)).status()).toBe(403);
  expect((await post(other, "read", base)).status()).toBe(403);
  expect(
    (await post(owner, "replace", { ...base, book: {}, rev: 0 })).status(),
  ).toBe(400);
  await ok(owner, "replace", { ...base, book: b, rev: 0 });
  expect(
    (await post(owner, "replace", { ...base, book: b, rev: 0 })).status(),
  ).toBe(409);
  let rev = 1;
  for (const role of ["Sales", "Accountant", "Dispatch"]) {
    await ok(owner, "invite", { ...base, rev: rev++, email: staff, role });
    expect((await post(other, "read", member)).status()).toBe(403);
    await ok(other, "accept", member);
    const s = await ok(other, "read", member);
    expect(
      (await post(other, "replace", { ...member, rev, book: b })).status(),
    ).toBe(403);
    expect(
      (
        await post(other, "invite", {
          ...member,
          rev,
          email: user,
          role: "Owner",
        })
      ).status(),
    ).toBe(403);
    if (role !== "Accountant") expect(s.book).toBeUndefined();
    if (role === "Sales") {
      await ok(other, "draft", {
        ...member,
        rev: rev++,
        order: "A2",
        ref: "X",
        customer: "Emeka",
        amount: 123,
      });
      expect((await ok(owner, "read", base)).drafts).toHaveLength(1);
    } else if (role === "Accountant") {
      const decision = {
        ...member,
        rev,
        index: 0,
        order: "A1",
        action: "approve",
        reason: "Reviewed",
      };
      expect((await post(other, "decision", decision)).status()).toBe(400);
      await ok(other, "decision", { ...decision, checked: true });
      rev++;
    } else {
      expect(s.ready).toEqual(["A1"]);
      expect(JSON.stringify(s)).not.toContain("Ada");
      await ok(other, "ship", { ...member, rev: rev++, order: "A1" });
      expect(
        (await post(other, "ship", { ...member, rev, order: "A1" })).status(),
      ).toBe(400);
    }
    await ok(owner, "remove", { ...base, rev: rev++, email: staff });
    expect((await post(other, "read", member)).status()).toBe(403);
  }
  expect(
    (
      await owner.post(url + "/api", {
        data: { op: "session" },
        headers: { Origin: "https://example.org" },
      })
    ).status(),
  ).toBe(403);
  expect((await owner.get(url + "/.private/store.sqlite")).status()).toBe(404);
  await ok(other, "reset", { email: user });
  await ok(other, "recover", {
    email: user,
    code: code(user, "reset"),
    password: pass + "2",
  });
  expect((await post(owner, "read", base)).status()).toBe(401);
  expect(
    (await post(owner, "login", { email: user, password: pass })).status(),
  ).toBe(401);
  await ok(owner, "login", { email: user, password: pass + "2" });
  expect((await ok(owner, "read", base)).book.batches[0].shipped).toEqual([
    "A1",
  ]);
  await owner.dispose();
  await other.dispose();
});
test("independent browsers sync and revoke dispatch access", async ({
  browser,
  page,
}) => {
  const second = await browser.newContext({
    viewport: { width: 360, height: 810 },
  });
  const user = "two@example.com",
    staff = "packer@example.com";
  for (const [r, email] of [
    [page.request, user],
    [second.request, staff],
  ] as const) {
    await ok(r, "register", { email });
    await ok(r, "verify", { email, code: code(email), password: pass });
  }
  const { id } = await ok(page.request, "create", {
    user,
    name: "Two devices",
    category: "Fashion",
    contact: "Owner",
  });
  await page.goto(url + "/#business/" + id);
  await expect(page.locator(".emptyBusiness")).toBeVisible();
  await ok(page.request, "invite", {
    user,
    id,
    rev: 0,
    email: staff,
    role: "Dispatch",
  });
  const packer = await second.newPage();
  await packer.goto(url + "/#account");
  await packer.getByRole("button", { name: /Accept invitation/ }).click();
  await expect(packer.getByText("No approved parcels yet.")).toBeVisible();
  const book = {
    version: 1,
    active: 0,
    account: "NGN",
    batches: [
      {
        orders: [{ id: "P1", ref: "PAY", name: "Sensitive name", due: 150 }],
        credits: [{ id: "C", ref: "PAY", amount: 150 }],
        events: [],
      },
    ],
  };
  await ok(page.request, "replace", { user, id, rev: 1, book });
  await ok(page.request, "decision", {
    user,
    id,
    rev: 2,
    index: 0,
    order: "P1",
    checked: true,
    action: "approve",
    reason: "Verified",
  });
  await packer.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(packer.getByText("P1", { exact: false })).toBeVisible();
  await expect(packer.locator("body")).not.toContainText("Sensitive name");
  packer.once("dialog", (d) => d.accept());
  await packer.getByText("Mark dispatched").click();
  await expect(packer.getByText("No approved parcels yet.")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".record .Dispatched")).toHaveCount(1);
  await ok(page.request, "remove", { user, id, rev: 4, email: staff });
  await packer.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(packer.getByRole("alert")).toBeVisible();
  await expect(packer.getByText("Ready to pack")).toHaveCount(0);
  await second.close();
});
