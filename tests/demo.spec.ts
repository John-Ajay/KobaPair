import { test, expect } from "@playwright/test";
import { preview, type PreviewServer } from "vite";
const port = process.env.WEBKIT ? 4192 : 4191;
let server: PreviewServer;
test.beforeAll(async () => {
  server = await preview({
    build: { outDir: "dist-demo" },
    preview: { port, host: "127.0.0.1", strictPort: true },
  });
});
test.afterAll(async () => {
  await server?.close();
});
for (const width of [360, 390, 393, 402, 430, 440, 1440])
  test("isolated public demo " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 870 });
    await page.addInitScript(() => {
      localStorage.setItem("kobapair.book.v1", "invalid_private_data");
    });
    await page.goto("http://127.0.0.1:" + port + "/");
    await page.getByText("Try the demo").click();
    await expect(page.locator("button.record")).toHaveCount(8);
    await expect(page.locator("input[type=file], [role=alert]")).toHaveCount(0);
    await expect(page.getByText("New batch")).toHaveCount(0);
    await expect(page.getByText("Backups")).toHaveCount(0);
    await expect(page.getByText("Preview notification")).toHaveCount(0);
    await page.locator("button.record").first().click();
    await page.getByRole("checkbox").check();
    await page
      .getByLabel("Decision reason")
      .fill("Fictional evidence reviewed");
    await page.getByText("Approve order").click();
    const pill = page.locator(".island");
    await expect(pill).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await pill.evaluate(async (e) => {
      await Promise.all(e.getAnimations().map((a) => a.finished));
    });
    const box = await pill.boundingBox();
    console.log(width, box);
    if (width < 740) {
      expect(box!.height).toBe(32);
      expect(box!.width).toBe(126);
    } else expect(box!.height).toBeGreaterThan(45);
    if (!process.env.WEBKIT)
      await page.screenshot({
        path: "../Stage7-" + width + ".png",
        clip: { x: 0, y: 0, width, height: width === 1440 ? 780 : 420 },
      });
    if (width < 740)
      await expect(page.locator(".short-alert")).toHaveText("Approved");
    await expect(page.locator(".record .Unpaid")).toHaveCount(1);
    expect(
      await page.evaluate(() => localStorage.getItem("kobapair.book.v1")),
    ).toBe("invalid_private_data");
    await page.reload();
    await expect(page.locator(".record .Conflict")).toHaveCount(2);
    expect(errors).toEqual([]);
  });
