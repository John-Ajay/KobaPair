import { defineConfig } from "vite";
const headers = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
};
export default defineConfig({
  preview: { headers },
  server: {
    headers,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/.git/**",
        "**/.private/**",
        "**/*.sqlite*",
        "**/*.mail",
        "**/*.{crt,pem}",
      ],
    },
  },
});
