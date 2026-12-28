// Launch safety: the shadowban line, bought and unreleased packs, the first backup kept, the first save's copy, and the
// saves refused for a newer game or a broken value.
import { start } from "./ed.mjs";
const s = await start();
const { page, wait, ok, shot, tile, one, press, unpress, text } = s;
// The test save owns the Robot Pack (bought with the injector): here it doesn't.
const received = JSON.parse(s.g.fields.BundlesReceived.stringValue);
delete received.bon_q;
s.g.fields.BundlesReceived = { stringValue: JSON.stringify(received) };
await page.reload(); await wait(2500);

// Packs: a server-marked one says Bought and still switches; one the game doesn't sell yet can't be bought.
await page.evaluate(() => (location.hash = "#/bundles")); await wait(2000);
const opens = async (name) => { await press(name); const is = !(await one.locator("input").isDisabled()); await unpress(); return is; };
ok("bought pack tagged", (await tile("Auto Loot Pack").innerText()).includes("Bought"));
ok("owned without the server's mark isn't", (await tile("Starter Pack").innerText()).includes("Owned"));
ok("bought pack can switch", await opens("Auto Loot Pack"));
ok("unreleased pack can't be bought", !(await opens("Robot Pack")) && (await tile("Robot Pack").innerText()).includes("Not out yet"));
ok("released packs can", await opens("Lava Supporter Pack"));
await shot("safety-packs");

// Main level over 2,999: allowed, with one line under it, here and on the list of changes.
await page.evaluate(() => (location.hash = "#/player-levels")); await wait(2000);
await press("Main level");
const main = one;
const level = (to) => page.evaluate(async (to) => {
    const st = await import("/store.js");
    const line = st.openLines().find((l) => l.title() === "Main level");
    return st.set([line], to);
}, to);
await level(3000); await wait(400);
ok("over 2,999 says so", (await main.locator(".row__warn").innerText()) === "Over 2,999 the game shadowbans the account.");
await shot("safety-level");
await level(2999); await wait(400);
ok("and no other sign or words", !(await page.locator(".press-tile__warning, .is-warning").count()) && !/shadowban/i.test(await page.locator("#pages").innerText()));
ok("2,999 says nothing", (await main.locator(".row__warn").innerText()) === "");
await level(5000); await wait(400);
await page.evaluate(() => (location.hash = "#/changes")); await wait(900);
ok("the list of changes says it too", (await text("#screen")).includes("Over 2,999 the game shadowbans the account."));
await shot("safety-changes");

// The first save on this phone offers a copy; Download gives one.
const big = page.locator(".btn--main:visible");
await big.tap(); await wait(900);
ok("first save offers a copy", (await text("#screen")).includes("First save here."));
await shot("safety-first");
const download = page.waitForEvent("download", { timeout: 3000 }).catch(() => null);
await page.locator("#screen button", { hasText: "Download a copy first" }).tap();
ok("copy downloads", Boolean(await download));
ok("says it's done", (await text("#screen")).includes("Copy downloaded."));

// A save from a newer game is refused, and nothing goes out.
const version = await page.evaluate(async () => (await import("/game/version.js")).default);
await page.evaluate(async (v) => {
    const st = await import("/store.js");
    st.save.fields.OptLacc.arrayValue.values[241] = { integerValue: String(v + 1) };
}, version);
const sent = s.g.patches.length;
await big.tap(); await wait(2000);
ok("newer game refused", (await text("#screen")).includes("Idleon updated. The editor needs an update first."), await text("#screen"));
ok("nothing sent", s.g.patches.length === sent);
await shot("safety-version");
await page.evaluate(async (v) => {
    const st = await import("/store.js");
    st.save.fields.OptLacc.arrayValue.values[241] = { integerValue: String(v) };
}, version);

// It saves once the version is one the editor knows; the next save offers no copy (a backup is here now).
await page.locator(".btn--main:visible", { hasText: "Try again" }).tap(); await wait(2500);
ok("saves", (await text("#screen")).includes("Saved") && s.g.patches.length === sent + 1);
await page.evaluate(() => (location.hash = "#/player-levels")); await wait(1500);
await level(2999); await wait(300);
await page.evaluate(() => (location.hash = "#/save")); await wait(900);
ok("no offer once a backup is here", !(await text("#screen")).includes("First save here."));

// A broken value is refused with what it is.
await page.evaluate(async () => {
    const d = await import("/draft.js");
    d.writeValue("ChestQuantity[0]", 2.5);
});
await page.locator(".btn--main:visible").tap(); await wait(2000);
ok("broken value refused", (await text("#screen")).includes("An item amount has a fraction. Nothing was saved."), await text("#screen"));

// The first backup stays when newer ones go.
const kept = await page.evaluate(async () => {
    const st = await import("/store.js"); const b = await import("/backups.js");
    const all = await b.readBackups(st.save.uid);
    const first = all.at(-1).at;
    for (let i = 0; i < 7; i++) {
        const next = structuredClone(st.save);
        next.savedAt = `2027-01-0${i + 1}T00:00:00.000001Z`;
        await b.keepBackup(next);
        await new Promise((r) => setTimeout(r, 5));
    }
    const after = await b.readBackups(st.save.uid);
    return { count: after.length, first: after.at(-1).at === first };
});
ok("first and last five kept", kept.count === 6 && kept.first, JSON.stringify(kept));
await page.evaluate(() => (location.hash = "#/backups")); await wait(900);
const rows = page.locator("#screen .row", { hasText: "Restore" });
ok("the first one says it stays", (await rows.last().innerText()).includes("The first one stays"));
await shot("safety-backups");
await s.end();
