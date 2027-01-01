import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { preview, type PreviewServer } from "vite";
let server: PreviewServer;
const port = process.env.WEBKIT ? 4398 : 4397,
  base = "http://127.0.0.1:" + port;
test.beforeAll(async () => {
  server = await preview({
    build: { outDir: "dist" },
    preview: { host: "127.0.0.1", port, strictPort: true },
  });
});
test.afterAll(async () => {
  await server?.close();
});
for (const width of [360, 1440])
  test("policy navigation and privacy " + width, async ({ page, context }) => {
    test.setTimeout(100000);
    await page.setViewportSize({ width, height: 850 });
    const requests: string[] = [];
    await context.route("**/api", (r) => {
      requests.push(r.request().url());
      return r.abort();
    });
    await page.goto(base);
    await expect(page.getByText(/Public beta/)).toBeVisible();
    const popup = context.waitForEvent("page");
    await page.getByRole("link", { name: "Privacy policy" }).click();
    const policy = await popup;
    await expect(
      policy.getByRole("heading", { name: "Privacy policy" }),
    ).toBeVisible();
    await policy.close();
    for (const [path, title] of [
      ["privacy", "Privacy policy"],
      ["terms", "Beta terms"],
      ["support", "Privacy & support"],
    ] as const) {
      await page.goto(base + "/#" + path);
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      await expect(page).toHaveTitle(title + " | KobaPair");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
      if (path === "support")
        await expect(
          page.getByRole("link", { name: "@Seldon_thegreat" }),
        ).toHaveAttribute("href", "https://x.com/Seldon_thegreat");
      const issues = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(issues.violations.map((v) => [v.id, v.nodes[0]?.target])).toEqual(
        [],
      );
    }
    expect(requests).toEqual([]);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.getByText("Back to KobaPair").click();
    await expect(page.getByText("Try the demo")).toBeVisible();
  });
