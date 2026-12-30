import { homedir } from "node:os";
import { resolve } from "node:path";
import { existsSync, readdirSync, readFileSync } from "node:fs";
const dir = resolve(process.env.KOBA_DATA || resolve(homedir(), ".kobapair"));
if (process.env.SMTP_URL || process.env.NODE_ENV === "production")
  throw Error("Test inbox disabled");
const names = existsSync(dir)
  ? readdirSync(dir)
      .filter(
        (s) =>
          /^\d+-[a-f0-9]{8}\.mail$/.test(s) &&
          Number(s.split("-")[0]) > Date.now() - 600000,
      )
      .sort()
      .reverse()
  : [];
if (!names.length) console.log("No local mail in the last ten minutes.");
for (const file of names.slice(0, 5))
  console.log(readFileSync(resolve(dir, file), "utf8") + "\n");
