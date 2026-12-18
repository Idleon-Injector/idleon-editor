import { start } from "./ed.mjs";
const s = await start(); const { page, g, shot, wait, row, text, ok, end } = s;
const go = async (r) => { await page.evaluate((x) => (location.hash = "#/" + x), r); await wait(600); };
const field = page.locator(".field__input");
const val = async (t) => (await row(t).locator(".row__value").innerText()).replace(/\s+/g, " ");
const save = () => text("#dock .dock__line:visible >> nth=-1");
const lv = (f, p, o) => Number(f.arrayValue.values[p].mapValue.fields[o].integerValue);
const orig = structuredClone(g.fields);
await wait(1200); await go("stamps");
// one stamp typed
await row("Sword Stamp").locator("button.row__main").tap(); await field.fill("203"); await field.blur(); await wait(300);
ok("typed level shows was and now", /200.*203/.test(await val("Sword Stamp")), await val("Sword Stamp"));
ok("save button counts 1", /Save 1 change\b/.test(await save()), await save());
// keyboard typing per key
await field.focus(); await field.press("Control+a"); await page.keyboard.type("12345", { delay: 5 }); await wait(400);
ok("fast typing keeps the field", (await field.inputValue()) === "12345", await field.inputValue());
await page.keyboard.press("Enter"); await wait(200);
ok("Enter goes to the next stamp", (await text(".editor__note")) === "Heart Stamp", await text(".editor__note"));
for (let i = 0; i < 8; i++) page.locator(".field__step").nth(1).dispatchEvent("click"); await wait(500);
ok("8 quick + presses add 8", /30.*38/.test(await val("Heart Stamp")), await val("Heart Stamp"));
// back to original by hand removes change (and its max)
await field.fill("30"); await wait(400);
ok("typing the old number is no change", (await save()).includes("1 change"), await save());
await field.fill(""); await wait(100); await field.blur(); ok("emptied field puts the number back", (await field.inputValue()) === "30", await field.inputValue());
// exalted
await page.locator(".editor .switch").tap(); await wait(500);
ok("exalted shows on the row", (await row("Heart Stamp").innerText()).includes("Exalted"), await row("Heart Stamp").innerText());
ok("2 changes", (await save()).includes("2 changes"), await save()); await shot("exalted");
await row("Heart Stamp").locator(".row__act--undo").tap(); await wait(500);
ok("row undo takes the exalt back", (await save()).includes("1 change") && !(await row("Heart Stamp").innerText()).includes("Exalted"), await save());
// relock
await row("Mana Stamp").locator("button.row__main").tap(); await page.locator(".editor__extras .tool").tap(); await wait(400);
ok("relock sets 0", /25.*0/.test(await val("Mana Stamp")), await val("Mana Stamp"));
await page.locator(".editor__undo").tap(); await wait(400);
// Set all
await page.locator(".tabs .tab", { hasText: "Skills" }).tap(); await wait(300);
await page.locator(".tool", { hasText: "Set all" }).tap(); await wait(200); await shot("setall");
await field.fill("150"); await wait(700); await shot("setall2");
ok("Set all on 57 skill stamps", /58 changes|5\d changes/.test(await save()), await save());
const n1 = Number((await save()).match(/\d+/)[0]);
// Exalt all
await page.locator(".round[aria-label=Close]").tap();
await page.locator(".tool", { hasText: "Exalt all" }).first().tap(); await wait(700);
ok("Exalt all adds 57", Number((await save()).match(/\d+/)[0]) === n1 + 57, await save()); await shot("exaltall");
// receipt
await page.locator("#dock .btn:visible").tap(); await wait(700); await shot("receipt");
console.log("receipt:", (await text("#screen")).replace(/\n/g, " | ").slice(0, 400));
// open bulk, take one out, change one
await page.locator(".row--bulk button.row__main").first().tap(); await wait(400); await shot("receipt-open");
await page.locator(".rows--in .row__act--remove").first().tap(); await wait(500);
ok("one taken out of the bulk", /56 skill stamps|55 skill stamps/.test(await text("#screen")), (await text("#screen")).slice(0, 200));
await page.locator(".rows--in .row__act--back").first().tap(); await wait(500);
ok("and put back", /57 skill stamps/.test(await text("#screen")), (await text("#screen")).slice(0, 200));
// remove exalt bulk whole, put back
const ex = page.locator(".row--bulk").nth(1); await ex.locator(".row__act").tap(); await wait(250);
ok("bulk removed whole", (await page.locator("#screen h1").innerText()).startsWith(String(n1) + " "), await page.locator("#screen h1").innerText());
await ex.locator(".row__act").tap(); await wait(900);
ok("bulk put back whole", (await page.locator("#screen h1").innerText()).startsWith(String(n1 + 57) + " "), await page.locator("#screen h1").innerText());
// reload keeps it
await page.reload(); await wait(2000); await shot("after-reload");
ok("changes survive a reload", (await page.locator("#screen h1").innerText()).startsWith(String(n1 + 57) + " "), await page.locator("#screen h1").innerText());
ok("still grouped", (await page.locator(".row--bulk").count()) === 2);
// game saved in between
g.bump();
await page.locator(".btn--main:visible").tap(); await wait(400); await shot("close");
await page.locator(".btn--main:visible").tap(); await wait(1500); await shot("between");
ok("stopped when the game saved in between", (await text("#screen")).includes("Idleon saved in between") && g.patches.length === 0, await text("#screen"));
g.mode = "offline"; await page.locator(".btn--main:visible").tap(); await wait(800);
ok("offline said", (await text("#screen")).includes("No connection")); await shot("offline");
g.mode = "refuse"; await page.locator(".btn--main:visible").tap(); await wait(1200);
ok("refusal said", (await text("#screen")).includes("refused the save") && g.patches.length === 0, await text("#screen")); await shot("refused");
g.mode = "lost"; await page.locator(".btn--main:visible").tap(); await wait(1200);
ok("lost answer says not sure", (await text("#screen")).includes("Not sure"), await text("#screen"));
g.mode = "ok"; await page.locator(".btn--main:visible").tap(); await wait(1500); await shot("done");
ok("second try finds it saved", (await text("#screen")).startsWith("Saved") && g.patches.length === 1, (await text("#screen")) + g.patches.length);
const p = g.patches[0];
ok("only the changed keys sent", p.mask.sort().join() === "CloudsaveTimer,Compass,StampLv,StampLvM", p.mask.join());
ok("sword 12345, max on its step", lv(p.fields.StampLv, 0, 0) === 12345 && lv(p.fields.StampLvM, 0, 0) === 12345, lv(p.fields.StampLvM, 0, 0));
ok("skills all 150", Array.from({ length: 57 }, (_, i) => lv(p.fields.StampLv, 1, i)).every((x) => x === 150));
ok("others untouched", [1, 2, 3].every((i) => lv(p.fields.StampLv, 0, i) === lv(orig.StampLv, 0, i) && lv(p.fields.StampLvM, 0, i) === lv(orig.StampLvM, 0, i)) && JSON.stringify(p.fields.StampLv.arrayValue.values[2]) === JSON.stringify(orig.StampLv.arrayValue.values[2]));
const c = JSON.parse(p.fields.Compass.stringValue), o = JSON.parse(orig.Compass.stringValue);
ok("57 exalts, rest of Compass same", c[4].length === 57 && c.every((x, i) => i === 4 || JSON.stringify(x) === JSON.stringify(o[i])), c[4].length);
ok("number raised a week", Number(p.fields.CloudsaveTimer.integerValue ?? p.fields.CloudsaveTimer.doubleValue) - Math.round(Number(orig.CloudsaveTimer.integerValue ?? orig.CloudsaveTimer.doubleValue)) === 604800);
await page.locator(".btn--main:visible").tap(); await wait(600); ok("no changes left", (await save()).includes("No changes"), await save());
await go("backups"); await shot("backups"); console.log("backups:", (await text("#screen")).replace(/\n/g, " | "));
const [d] = await Promise.all([page.waitForEvent("download"), page.locator("#screen button", { hasText: "Download" }).first().tap()]); ok("backup downloads", /idleon-backup-.*json/.test(d.suggestedFilename()));
await end();
