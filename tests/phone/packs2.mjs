// A pack switched off, then taken out of the receipt with its ×: nothing is left to save.
import { start } from "./ed.mjs";
const s = await start(); const { page, wait, one, press, ok, end } = s;
await page.evaluate(() => (location.hash = "#/bundles")); await wait(2000);
await press("Auto Loot Pack"); await one.locator(".switch").tap(); await wait(1200);
await page.locator(".dock button").last().tap(); await wait(800);
await page.locator("#screen button[aria-label]", { hasText: "" }).filter({ has: page.locator("*") }).first().tap().catch(() => {});
await wait(800);
const t = await page.locator("#screen").innerText();
console.log(t.replace(/\n+/g, " | ").slice(0, 300));
const left = await page.evaluate(async () => Object.keys((await import("/draft.js")).draftChanges()));
console.log("draft paths left:", left.length, left.slice(0, 6).join(" "));
ok("nothing left after ×", left.length === 0, left.join(" "));
await end();
