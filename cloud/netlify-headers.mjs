import { readFileSync, writeFileSync } from "node:fs";
const headers = readFileSync("public/_headers", "utf8")
  .replace("connect-src 'none'", "connect-src 'self'")
  .replace("form-action 'none'", "form-action 'self'");
if (!headers.includes("connect-src 'self'"))
  throw Error("Missing account policy");
writeFileSync("dist/_headers", headers);
