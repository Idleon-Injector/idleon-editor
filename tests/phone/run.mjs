// The editor's phone tests: a fake game server with a copy of a real save, the editor in a phone-sized browser.
// Setup once: npm ci here. Run: node run.mjs (SAVES = folder of saves, BROWSER = a Chromium to use; see ed.mjs).
// They run in desktop Chromium: a check of the address bar or of how a phone browser layers things still needs a phone.
import { spawnSync } from "node:child_process"; import fs from "node:fs";
const out = new URL("./out/", import.meta.url); fs.mkdirSync(out, { recursive: true });
const failed = ["e2", "e3", "e4", "e5", "sheet", "bar", "packs", "packs2", "login", "logins", "safety", "news", "held", "limits", "pages"].filter((name) => {
    const run = spawnSync(process.execPath, [new URL(`./${name}.mjs`, import.meta.url).pathname.replace(/^\/(\w:)/, "$1")], { cwd: out, encoding: "utf8" });
    const last = (run.stdout.trim().split("\n").pop() ?? "") + (run.stderr.match(/^\w*Error.*$/m)?.[0] ? " " + run.stderr.match(/^\w*Error.*$/m)[0] : "");
    console.log(`${name}: ${last}`);
    return run.status !== 0;
});
console.log(failed.length ? `failed: ${failed.join(", ")}` : "all passed");
process.exitCode = failed.length ? 1 : 0;
