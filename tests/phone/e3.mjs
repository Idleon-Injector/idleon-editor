import { start } from "./ed.mjs";
const s = await start({ loggedIn: false }); const { page, g, shot, wait, row, text, ok, end } = s;
const go = async (r) => { await page.evaluate((x) => (location.hash = "#/" + x), r); await wait(600); };
const field = page.locator(".field__input"); const big = page.locator(".btn--main:visible"); const google = page.getByRole("button", { name: "Google", exact: true });
g.login = "wait"; await wait(600); await shot("login");
await google.tap(); await wait(500); await shot("code"); ok("code shown", (await text("#screen")).includes("ABC-DEF-GHI"));
await page.reload(); await wait(600); ok("code survives a reload", (await text("#screen")).includes("ABC-DEF-GHI"));
g.names = ["Somebody"]; g.login = "ok"; await wait(2500);
ok("any account opens", (await text("#screen")).includes("Somebody"), await text("#screen"));
await page.locator("text=Log out").tap(); await wait(600);
g.names = ["SchiKrom1"]; await google.tap(); await wait(2500); ok("login opens home", (await text("#screen")).includes("SchiKrom1"), await text("#screen"));
await page.setViewportSize({ width: 340, height: 600 });
await go("stamps");
// search on this page
await page.locator(".dock__go", { hasText: "Search" }).tap(); await page.keyboard.type("mining", { delay: 20 }); await wait(300); await shot("search");
console.log("tabs:", (await text(".tabs")).replace(/\n/g, " "), "| tray:", (await text(".tray__say")));
ok("only matches show", (await page.locator("#pages .rows:visible .row:visible").count()) < 10);
await page.locator(".tab", { hasText: "Skills" }).tap(); await wait(200);
const n = await page.locator("#pages .row:visible").count();
await page.locator(".tool", { hasText: "Set all" }).tap(); await field.fill("77"); await wait(400);
ok("Set all acts on matches only", (await page.locator("#pages .row.is-changed").count()) === n && n === 4, n); await shot("search-set");
await page.locator(".editor__undo").tap(); await wait(400);
await page.locator(".round[aria-label=Close]").tap();
// everywhere
await page.setViewportSize({ width: 340, height: 600 }); await page.locator(".steps button", { hasText: "Everywhere" }).tap(); await page.locator(".search__field").fill("crystallin"); await wait(500); await shot("everywhere");
console.log("found:", (await text(".finds")).replace(/\n/g, " "));
await page.locator(".finds .entry").filter({ hasNotText: "Pack" }).first().tap(); await wait(700); await shot("found");
ok("found row opens in its tab", (await page.locator(".editor").isVisible()) && (await page.locator(".row.is-open:visible").count()) === 1);
await page.locator(".search__field").isVisible().then((v) => ok("search closed", !v));
await field.fill("99"); await wait(200); await page.locator(".editor .switch").tap(); await wait(300);
// the game exalted another stamp and raised one meanwhile
const c = JSON.parse(g.fields.Compass.stringValue); c[4] = ["_1"]; g.fields.Compass = { stringValue: JSON.stringify(c) };
g.fields.StampLv = structuredClone(g.fields.StampLv); g.fields.StampLv.arrayValue.values[0].mapValue.fields["1"] = { integerValue: "31" }; g.bump();
await go("save"); g.login = "dead"; await page.evaluate(() => 0);
await big.tap(); await wait(1200); ok("stops on the newer save", (await text("#screen")).includes("saved in between"), await text("#screen"));
await big.dblclick(); await wait(1500);
ok("saved once on a double press", g.patches.length === 1 && (await text("#screen")).startsWith("Saved"), g.patches.length + (await text("#screen")));
const p = g.patches[0].fields; const ex = JSON.parse(p.Compass.stringValue)[4];
ok("the game's own exalt and level stay", ex.includes("_1") && ex.length === 2 && p.StampLv.arrayValue.values[0].mapValue.fields["1"].integerValue === "31", JSON.stringify(ex));
// login runs out
await go("stamps"); 
await page.locator(".tab", { hasText: "Combat" }).tap(); await row("Sword Stamp").locator("button.row__main").tap(); await field.fill("201"); await wait(200);
await page.reload(); await wait(900); ok("run-out login asks again", (await text("#screen")).includes("Log in"), await text("#screen"));
g.login = "ok"; await google.tap(); await wait(2500); ok("changes still there after login", (await text("#screen")).includes("201"), await text("#screen"));
await go("changes"); ok("the change is listed", (await text("#screen")).includes("201"), await text("#screen")); await shot("small-receipt");
// take all off the list
await page.locator(".row__act--remove").first().tap(); await wait(400); ok("empty list can't be saved", await big.isDisabled()); await shot("gone");
await go("save"); await wait(300); ok("no way into saving with nothing", !(await page.evaluate(() => location.hash)).includes("save"));
// save without Compass (older account)
delete g.fields.Compass; g.bump(); await page.reload(); await wait(1500); await go("stamps");
await page.locator("#pages .row__main:visible").nth(1).tap(); await wait(200); await page.locator(".editor .switch").tap(); await wait(500);
console.log("no Compass:", (await text("#pages")).slice(0, 120).replace(/\n/g, " | "), "| note:", await text(".editor__note")); await shot("nocompass");
ok("nothing counted", (await text("#dock .btn:visible")).includes("No changes"), await text("#dock .btn:visible"));
ok("switch is back off", !(await page.locator(".editor .switch").isChecked()));
// damaged save
delete g.fields.StampLv; g.bump(); await page.reload(); await wait(1500); await go("stamps"); await shot("broken");
console.log("no stamps:", (await text("#main")).replace(/\n/g, " | ").slice(0, 200));
g.mode = "offline"; await page.reload(); await wait(1000); await shot("openoffline"); ok("offline start says so", (await text("#screen")).includes("No connection"), await text("#screen"));
g.mode = "ok"; await big.tap(); await wait(1200); ok("try again works", (await page.locator("#pages, #screen").allInnerTexts()).join("").length > 20);
await page.evaluate(() => (location.hash = "#/")); await wait(500); await page.locator(".plain", { hasText: "Log out" }).tap(); await wait(500); ok("log out", (await text("#screen")).includes("Log in"));
await end();
