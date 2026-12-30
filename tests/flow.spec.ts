import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { preview, type PreviewServer } from "vite";
const port = process.env.WEBKIT ? 4188 : 4187;
let server: PreviewServer | undefined;
test.beforeAll(async () => {
  server = await preview({
    build: { outDir: "dist-offline" },
    preview: { host: "127.0.0.1", port, strictPort: true },
  });
});
test.afterAll(async () => {
  await server?.close();
});
for (const width of [360, 390, 1440])
  test("merchant workflow " + width, async ({ page, context }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (!r.url().startsWith("http://127.0.0.1:" + port + "/"))
        errors.push(r.url());
    });
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/#workspace");
    await page.locator(".record .Conflict").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await context.setOffline(true);
    const row = page.locator("button.record").first();
    await row.click();
    await page.getByText("Approve order").click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await page.getByRole("checkbox").check();
    await page.getByLabel("Decision reason").fill("Demo evidence checked");
    await page.getByText("Approve order").click();
    await expect(page.locator(".record .Unpaid")).toHaveCount(1, {
      timeout: 3000,
    });
    await row.click();
    await page.getByLabel("Decision reason").fill("Review again");
    await page.getByText("Undo approval").click();
    await expect(page.locator(".record .Conflict")).toHaveCount(2);
    if (width < 1030) await page.getByLabel("Open navigation").click();
    await page.getByRole("button", { name: "Dispatch", exact: true }).click();
    page.once("dialog", (d) => d.accept());
    const file = page.waitForEvent("download");
    await page.getByText("Export CSV").click();
    expect(await readFile(await (await file).path(), "utf8")).toBe(
      "Order ID\r\nKP-1044\r\nKP-1043\r\nKP-1041",
    );
    await expect(page.locator(".cards")).toContainText("Ready to pack");
    await row.click();
    page.once("dialog", (d) => d.accept());
    await page.getByText("Mark dispatched").click();
    await expect(page.locator(".record .Dispatched")).toHaveCount(1);
    await page.getByRole("button", { name: "New batch" }).click();
    await page.getByText("Fill example").click();
    await page.getByText("Preview batch").click();
    await page.getByText("Save batch").click();
    await expect(page.locator(".cards")).toContainText("₦65,000");
    await page.locator(".intro button").click();
    await expect(page.locator(".cards")).toContainText("Shared claims");
    await expect(page.locator(".cards")).not.toContainText("Order value");
    expect(errors).toEqual([]);
  });
for (const width of [360, 1440])
  test("saved workflow " + width, async ({ page }) => {
    test.setTimeout(75000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.getByText("Try the demo").click();
    const click = async (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    async function nav(name: string) {
      if (width < 1030) await click("Open navigation");
      await click(name);
    }
    async function batch(id: string) {
      await click("New batch");
      await page
        .getByLabel("Orders CSV")
        .fill("order_id,customer,reference,amount\n" + id + ",Ada,R17,25000");
      await page
        .getByLabel("Credits CSV")
        .fill("credit_id,reference,amount\nC1,R17,25000");
      await click("Preview batch");
      await click("Save batch");
    }
    await batch("A1");
    await expect(page.getByRole("status")).toContainText("Batch saved");
    await page.locator("button.record").first().click();
    await page.getByRole("checkbox").check();
    await page.getByLabel("Decision reason").fill("Independent check");
    await click("Approve order");
    await page.reload();
    await expect(page.locator(".record .Approved")).toHaveCount(1);
    await batch("B1");
    await expect(page.locator(".record .Reused")).toHaveCount(1);
    await nav("Reports");
    await page.getByLabel("Report scope").selectOption("all");
    await expect(page.locator(".reports")).toContainText("2 orders");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    const report = page.waitForEvent("download");
    await click("Export orders");
    expect(await readFile(await (await report).path(), "utf8")).toContain(
      "B1,R17,25000.00,Reused",
    );
    await nav("Backups");
    const backup = page.waitForEvent("download");
    await click("Download backup");
    const data = await readFile(await (await backup).path());
    const restore = page.getByLabel("Restore backup");
    await restore.setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await expect(page.getByRole("alert")).toContainText("Restore rejected");
    page.once("dialog", (d) => d.accept());
    await click("Clear local data");
    await expect(page.getByText("No saved batches")).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await restore.setInputFiles({
      name: "ok.json",
      mimeType: "application/json",
      buffer: data,
    });
    await expect(page.locator(".record .Reused")).toHaveCount(1);
    await page.getByLabel("Active batch").selectOption("0");
    await expect(page.locator(".record .Approved")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
import AxeBuilder from "@axe-core/playwright";
test("accessibility and security headers", async ({ page }) => {
  test.setTimeout(90000);
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  const issues: string[] = [];
  for (const p of [
    "Landing",
    "Overview",
    "Orders",
    "Review",
    "Dispatch",
    "Reports",
    "Backups",
  ]) {
    if (p === "Overview") await page.getByText("Try the demo").click();
    else if (p !== "Landing")
      await page.locator("nav button").filter({ hasText: p }).click();
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of scan.violations)
      issues.push(
        p +
          " " +
          v.id +
          " " +
          v.nodes[0]?.target +
          " " +
          v.nodes[0]?.failureSummary,
      );
  }
  expect(issues).toEqual([]);
});
test("approval alert, dismiss, auto-hide and reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#workspace");
  const approve = async () => {
    await page.locator("button.record").first().click();
    await page.getByRole("checkbox").check();
    await page.getByLabel("Decision reason").fill("Sample payment checked");
    await page.getByText("Approve order").click();
  };
  await approve();
  const pill = page.locator(".island");
  await expect(pill).toBeVisible();
  await expect(pill).toHaveCSS("animation-name", "none");
  await expect(pill.locator("svg").first()).toBeVisible();
  await pill.click();
  await expect(pill).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await approve();
  await expect(pill).toBeVisible();
  await expect(pill).toHaveCSS("animation-name", "pop");
  await expect(pill).toHaveCount(0, { timeout: 7000 });
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test("other tab changes invalidate stale workspace", async ({
  page,
  context,
}) => {
  await page.goto("/#workspace");
  await page.getByText("Payment overview").waitFor();
  const other = await context.newPage();
  await other.goto("/#workspace");
  await other.getByRole("button", { name: "New batch" }).click();
  await other.getByText("Fill example").click();
  await other.getByText("Preview batch").click();
  await other.getByText("Save batch").click();
  await expect(page.getByText("Reload workspace")).toBeVisible();
  await page.getByText("Reload workspace").click();
  await expect(page.locator("button.record")).toHaveCount(3);
});
test("failed write keeps original batch intact and explains recovery", async ({
  page,
}) => {
  await page.goto("/#workspace");
  await page.getByRole("button", { name: "New batch" }).click();
  await page.getByText("Fill example").click();
  await page.getByText("Preview batch").click();
  await page.getByText("Save batch").click();
  await page.locator("button.record").first().click();
  await page.getByRole("checkbox").check();
  await page.getByLabel("Decision reason").fill("Checked");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await page.getByText("Approve order").click();
  await expect(page.getByRole("alert")).toContainText("No changes saved");
  await page.reload();
  await expect(page.locator(".record .Conflict")).toHaveCount(2);
});
test("large batch loads with bounded UI and remains searchable", async ({
  page,
}) => {
  await page.goto("/#workspace");
  await page.getByRole("button", { name: "New batch" }).click();
  for (const kind of ["Orders", "Credits"]) {
    const order = kind === "Orders";
    const csv = [
      order
        ? "order_id,customer,reference,amount"
        : "credit_id,reference,amount",
      ...Array.from(
        { length: 10000 },
        (_, i) => (order ? "A" + i + ",Buyer" : "C" + i) + ",R" + i + ",10.20",
      ),
    ].join("\n");
    await page.getByLabel(kind + " file").setInputFiles({
      name: "input.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await expect(page.getByLabel(kind + " CSV")).toHaveValue(/R9999/);
  }
  const start = Date.now();
  await page.getByText("Preview batch").click();
  await page.getByText("Save batch").click();
  await expect(page.locator("button.record")).toHaveCount(100);
  console.log("10k preview + save ms", Date.now() - start);
  await page.getByLabel("Search orders").fill("A9999");
  await expect(page.locator("button.record")).toHaveCount(1);
  await expect(page.locator(".cards")).toContainText("₦102,000");
});
test("reports quote spreadsheet formulas and never send financial requests", async ({
  page,
}) => {
  const sent: string[] = [];
  await page.goto("/#workspace");
  await page.getByRole("button", { name: "New batch" }).click();
  page.on("request", (r) => {
    if (r.url().startsWith("http")) sent.push(r.url());
  });
  await page
    .getByLabel("Orders CSV")
    .fill("order_id,customer,reference,amount\n001,Ada,=1+1,10.25");
  await page
    .getByLabel("Credits CSV")
    .fill("credit_id,reference,amount\nC1,=1+1,10.25");
  await page.getByText("Preview batch").click();
  await page.getByText("Save batch").click();
  await page.locator("nav button").filter({ hasText: "Reports" }).click();
  const dl = page.waitForEvent("download");
  await page.getByText("Export orders").click();
  expect(await readFile(await (await dl).path(), "utf8")).toContain("'=1+1");
  expect(sent).toEqual([]);
});
