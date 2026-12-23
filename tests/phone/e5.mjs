// Backups: Restore from this phone, import a file, the refusals, Remove from the list of changes, saving it.
import { start } from "./ed.mjs";
const s = await start({ names: ["SchiKrom1", "SchiKrom2", "SchiKrom3"] });
const { page, wait, ok, shot, text } = s;
await wait(2500);
// Two backups on the phone: one with other values, one the same as the save now.
const uid = await page.evaluate(async () => {
    const st = await import("/store.js"); const b = await import("/backups.js");
    const same = structuredClone(st.save);
    const other = structuredClone(st.save);
    other.savedAt = "2026-01-01T00:00:00.000001Z";
    other.fields.Money_0 = { integerValue: "1234" };
    other.fields.OptLacc.arrayValue.values[26] = { integerValue: "424242" };
    await b.keepBackup(other); await new Promise((r) => setTimeout(r, 5)); await b.keepBackup(same);
    return st.save.uid;
});
await page.evaluate(() => (location.hash = "#/backups")); await wait(900); await shot("bk-list");
const rows = page.locator("#screen .row", { hasText: "Restore" });
ok("two backups listed", (await rows.count()) === 2);
await rows.nth(0).locator("button", { hasText: "Restore" }).tap(); await wait(600);
ok("same backup says so", (await text("#screen")).includes("Same as your save now."));
await rows.nth(1).locator("button", { hasText: "Restore" }).tap(); await wait(1200); await shot("bk-changes");
ok("restore opens the list of changes", (await page.evaluate(() => location.hash)) === "#/changes");
ok("one line for the backup", (await text("#screen")).includes("Backup from"));
const f = await page.evaluate(async () => (await import("/store.js")).fieldsToWrite());
ok("money comes back", f.Money_0?.integerValue === "1234");
ok("the game's mark stays", f.OptLacc === undefined || f.OptLacc.arrayValue.values[26].integerValue !== "424242");
// Remove it from the list of changes.
await page.locator("#screen .row", { hasText: "Backup from" }).locator(".row__act--remove").tap(); await wait(800);
ok("removed: nothing to save", !(await page.evaluate(async () => (await import("/store.js")).hasChanges())));
// A backup from before a pack and 500 paid gems: both stay, and the line says so.
await page.evaluate(async () => {
    const st = await import("/store.js"); const b = await import("/backups.js");
    const old = structuredClone(st.save);
    old.savedAt = "2025-12-01T00:00:00.000001Z";
    const had = JSON.parse(old.fields.BundlesReceived.stringValue);
    delete had.bon_c;
    old.fields.BundlesReceived = { stringValue: JSON.stringify(had) };
    old.fields.ServerGemsReceived = { integerValue: String(Number(Object.values(old.fields.ServerGemsReceived)[0]) - 500) };
    old.fields.GemsOwned = { integerValue: "100" };
    old.fields.GoneSince = { integerValue: "1" };
    old.fields.OptLacc.arrayValue.values[3] = { integerValue: "7" }; // bon_c has its one-time gift in this list
    await b.keepBackup(old);
});
await page.evaluate(() => (location.hash = "#/")); await wait(500);
await page.evaluate(() => (location.hash = "#/backups")); await wait(900);
await rows.nth(0).locator("button", { hasText: "Restore" }).tap(); await wait(1200); await shot("bk-bought");
ok("says what it left out", (await text("#screen")).includes("Kept: bought gems, packs bought or unlocked since, without their gifts. Left out: 1 part."), await text("#screen"));
const bought = await page.evaluate(async () => (await import("/store.js")).fieldsToWrite());
ok("the pack stays", bought.BundlesReceived === undefined, JSON.stringify(bought.BundlesReceived));
ok("the paid gems stay", bought.GemsOwned?.integerValue === "600", JSON.stringify(bought.GemsOwned));
// 300 more paid gems and a pack bought while it waits: the reopened editor adds them and the line counts them.
const { GemsOwned, ServerGemsReceived, BundlesReceived } = structuredClone(s.g.fields);
const num = (raw) => Number(Object.values(raw)[0]);
await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes("draft-"));
    const kept = JSON.parse(localStorage.getItem(key));
    const [id] = Object.keys(kept.others);
    // As if the backup had held that pack and those gems: nothing newer yet.
    kept.changes.GemsOwned = { ...kept.changes.GemsOwned, to: 1e6, raw: { integerValue: "1000000" } };
    kept.others[id].had = { packs: [...kept.others[id].had.packs, "bon_c"], paid: kept.changes.GemsOwned.paid };
    localStorage.setItem(key, JSON.stringify(kept));
});
const reopen = async () => { await page.reload(); await wait(3000); await page.evaluate(() => (location.hash = "#/changes")); await wait(1000); };
await reopen();
ok("nothing newer yet: only the part that doesn't fit is said", !/Kept:|shadowbans/.test(await text("#screen")) && (await text("#screen")).includes("Left out: 1 part."));
s.g.fields.ServerGemsReceived = { integerValue: String(num(ServerGemsReceived) + 300) };
s.g.fields.GemsOwned = { integerValue: String(num(GemsOwned) + 300) };
s.g.fields.BundlesReceived = { stringValue: JSON.stringify({ ...JSON.parse(BundlesReceived.stringValue), bun_zz: 1 }) };
s.g.bump();
await reopen(); await shot("bk-waited");
ok("bought while it waits: said", (await text("#screen")).includes("Kept: bought gems, packs bought or unlocked since. Left out: 1 part. Over 1,000,000 gems the game shadowbans the account."), await text("#screen"));
const waited = await page.evaluate(async () => (await import("/store.js")).fieldsToWrite());
ok("bought while it waits: kept", waited.GemsOwned?.integerValue === "1000300" && waited.BundlesReceived === undefined, JSON.stringify(waited.GemsOwned));
// The same restore as the editor kept it before it noted paid gems: the balance stays the save's own.
await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes("draft-"));
    const kept = JSON.parse(localStorage.getItem(key));
    delete kept.changes.GemsOwned.paid;
    kept.changes.Money_0 = { from: 1, to: 1234, raw: { integerValue: "1234" } };
    for (const other of Object.values(kept.others)) { delete other.had; delete other.parts; other.paths.push("Money_0"); }
    localStorage.setItem(key, JSON.stringify(kept));
});
await reopen(); await shot("bk-old-draft");
ok("waiting since the old editor: said", (await text("#screen")).includes("left out, so no bought gems get lost") && (await text("#screen")).includes("Kept: all packs, newer ones without their gifts."), await text("#screen"));
const older = await page.evaluate(async () => (await import("/store.js")).fieldsToWrite());
ok("waiting since the old editor: gems untouched, money put back", older.GemsOwned === undefined && older.Money_0?.integerValue === "1234", JSON.stringify([older.GemsOwned, older.Money_0]));
Object.assign(s.g.fields, { GemsOwned, ServerGemsReceived, BundlesReceived }); s.g.bump();
await page.locator("#screen .row", { hasText: "Backup from" }).locator(".row__act--remove").tap(); await wait(800);
await reopen();
// Import: not a backup, another account, then a good one.
await page.evaluate(() => (location.hash = "#/backups")); await wait(900);
const input = page.locator('#screen input[type="file"]');
await input.setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from("hello") }); await wait(500);
ok("not a backup", (await text("#screen")).includes("This file isn't a backup."));
const saveOf = await page.evaluate(async () => structuredClone((await import("/store.js")).save));
await input.setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...saveOf, uid: "someone" })) }); await wait(500);
ok("another account", (await text("#screen")).includes("This backup is from another account."));
saveOf.fields.Money_0 = { integerValue: "777" };
await input.setInputFiles({ name: "mine.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saveOf)) }); await wait(1200);
ok("import lands on the list", (await text("#screen")).includes("Backup file mine.json"));
// Save it like any change.
const big = page.locator(".btn--main:visible");
await big.tap(); await wait(800); await shot("bk-save"); await big.tap(); await wait(2500);
await shot("bk-saved");
const patch = s.g.patches.at(-1);
ok("saved to the account", Boolean(patch) && JSON.stringify(patch).includes('"777"'));
console.log(s.errors.length ? s.errors.slice(0, 3) : "no console errors");
await s.end();
