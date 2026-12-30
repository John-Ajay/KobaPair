import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test.skip(
  process.env.KOBAPAIR_LIVE !== "1",
  "Set KOBAPAIR_LIVE=1 to test the public deployment",
);
for (const width of [360, 390, 393, 402, 430, 440, 1440])
  test("isolated public demo " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 870 });
    await page.addInitScript(() => {
      localStorage.setItem("kobapair.book.v1", "invalid_private_data");
    });
    await page.goto("https://kobapair-pilot.netlify.app/");
    await page.getByRole("link",{name:"Create account",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Create your account"})).toBeVisible({timeout:20000});
    await expect(page.getByRole("link",{name:"Continue with Google"})).toHaveAttribute("href","/google");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
    await page.getByText(/Try the demo/).click();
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
    if (width < 740)
      await expect(page.locator(".short-alert")).toHaveText("Approved");
    await expect(page.locator(".record .Unpaid")).toHaveCount(1);
    expect(
      await page.evaluate(() => localStorage.getItem("kobapair.book.v1")),
    ).toBe("invalid_private_data");

    if (width === 390 || width === 1440) {
      const nav = async (name: string) => {
        if (width < 1030) await page.getByLabel("Open navigation").click();
        await page.getByRole("button", { name, exact: true }).click();
      };
      await nav("Dispatch");
      page.on("dialog", (d) => d.accept());
      const download = async (label: string) => {
        const file = page.waitForEvent("download", { timeout: 8000 });
        await page.getByText(label, { exact: true }).click({ timeout: 5000 });
        return readFile(await (await file).path(), "utf8");
      };
      const csv = await download("Export CSV");
      console.log(csv);
      expect(
        csv
          .trim()
          .split(/\r?\n/)
          .slice(1)
          .every((id) => /^KP-\d+$/.test(id)),
      ).toBeTruthy();
      expect(csv).toContain("KP-1048");
      await page.locator("button.record").first().click();
      await page.getByText("Mark dispatched").click();
      await expect(page.locator(".record .Dispatched")).toHaveCount(1);
      await nav("Reports");
      expect(await download("Export orders")).toContain("KP-1048");
      await page.goto("https://kobapair-pilot.netlify.app/#workspace");
    }
    await page.reload();
    await expect(page.locator(".record .Conflict")).toHaveCount(2);
    expect(errors).toEqual([]);
  });

test("cancelled Google flow returns to a clean URL and can restart",async({page})=>{
 await page.goto("https://kobapair-pilot.netlify.app/oauth?error=access_denied");
 await expect(page).toHaveURL("https://kobapair-pilot.netlify.app/#google-error");
 await expect(page.getByText(/Google sign-in failed/)).toBeVisible();
 await expect(page.getByRole("link",{name:"Continue with Google"})).toBeVisible();
});
