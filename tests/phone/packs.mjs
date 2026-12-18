// Owned packs switch off: the mark goes in the draft and the receipt lists it; slots the pack gave move their items.
import { start } from "./ed.mjs";
const s = await start(); const { page, wait, ok, end } = s;
await page.evaluate(() => (location.hash = "#/bundles")); await wait(2000);
for (const code of ["bun_c", "bun_i"]) {
    const row = page.locator(`#pages .row[data-code=${code}]`);
    const sw = row.locator("input.switch");
    ok(code + " starts on", await sw.isChecked());
    await row.locator("label.toggle").tap(); await wait(1200);
    const after = await row.innerText();
    ok(code + " now off and changed", !(await sw.isChecked()) && (await row.evaluate((r) => r.classList.contains("is-changed"))), after);
    ok(code + " no error", !/fail|Needs|refus/i.test(after), after);
}
await page.screenshot({ path: "packs-off.png" });
await page.locator(".dock__save, .dock button").last().tap(); await wait(800);
const receipt = await page.locator("#screen").innerText();
console.log("receipt:", receipt.replace(/\n+/g, " | ").slice(0, 600));
await page.screenshot({ path: "packs-receipt.png" });
ok("receipt names both", /Starter Pack/.test(receipt) && /Auto Loot/.test(receipt), receipt);
await page.locator("button", { hasText: "Continue" }).tap(); await wait(800);
await page.screenshot({ path: "packs-confirm.png" });
const btn = page.locator("button:visible", { hasText: /save/i }).last(); if (await btn.count()) { await btn.tap(); await wait(2500); }
const p = s.g.patches.at(-1);
console.log("saved keys:", p?.mask.join(" "));
const got = p && JSON.parse(p.fields.BundlesReceived.stringValue);
ok("saved marks off", got?.bun_c === 0 && got?.bun_i === 0, JSON.stringify(got));
await end();
