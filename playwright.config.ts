import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  use: {
    baseURL: process.env.WEBKIT
      ? "http://127.0.0.1:4188"
      : "http://127.0.0.1:4187",
    ...(process.env.WEBKIT
      ? { browserName: "webkit" as const }
      : { channel: process.env.BROWSER_CHANNEL || "msedge" }),
  },
  outputDir: process.env.WEBKIT ? "test-results/webkit" : "test-results/edge",
  timeout: 60000,
  workers: 1,
});
