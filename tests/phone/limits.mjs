// What the save can take ("Max is 300"): a number over it is refused whole, on one thing and on Set all, with Undo and
// strange input. Then a wide screen: the circle that turns a thing on or off from the list.
import { start } from "./ed.mjs";
const names = ["SchiKrom1", "SchiKrom2"];
const draft = (page) => page.evaluate(async () => Object.fromEntries(Object.entries((await import("/draft.js")).draftChanges()).map(([path, { to }]) => [path, to])));
const go = async ({ page, wait }, r) => { await page.evaluate((r) => (location.hash = "#/" + r), r); await wait(1400); };

const s = await start({ names });
const { page, wait, press, unpress, field, one, side, ok } = s;
await wait(2500);
const said = async () => (await one.innerText()).match(/Max is .*|Lowest is .*|Whole numbers only\.|That isn't a number\./)?.[0] ?? "";
const type = async (text) => { const input = one.locator(".field__input").first(); await input.tap(); await wait(200); await input.fill(""); await input.pressSequentially(text, { delay: 60 }); await wait(500); };
const undo = async () => { await side.getByRole("button", { name: "Undo", exact: true }).tap(); await wait(400); };
const clean = async (what) => { const left = await draft(page); ok(`${what}: nothing left changed`, !Object.keys(left).length, JSON.stringify(left)); };
const has = async (what, path, to) => { const left = await draft(page); ok(what, String(left[path]) === String(to) && Object.keys(left).length === 1, JSON.stringify(left)); };

for (const [route, name, path, over, limit, most] of [
  ["clickers-orion", "Feather Restart", "OptLacc[258]", "301", "300", 300],
  ["clickers-orion", "Bonuses of Orion", "OptLacc[255]", "1.1Q", "1Q", 1e15],
  ["clickers-orion", "Shiny Feathers", null, "2Q", "1Q", 1e15],
  ["divinity", "Gods", "Divinity[25]", "1001", "1000", 1000],
]) {
  await go(s, route); await press(name);
  await type(over);
  ok(`${name}: ${over} is refused`, /^Max is /.test(await said()), await one.innerText());
  await clean(`${name} at ${over}`);
  await type(limit);
  ok(`${name}: ${limit} is taken`, !(await said()), await said());
  if (path) await has(`${name}: ${limit} is in the draft`, path, most);
  await undo(); await clean(`${name} after Undo`); await unpress();
}
// Left in the same moment, before the page has answered: nothing of a refused number stays, nor of what was typed before it.
const leave = async (sel, ...texts) => { await page.evaluate(([sel, texts]) => { const input = [...document.querySelectorAll(sel)].find((node) => node.offsetParent); input.focus(); for (const text of texts) { input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); } input.blur(); }, [sel, texts]); await wait(900); };
const pressed = ".press-side__one:not([hidden]) .field__input";
await go(s, "clickers-orion"); await press("Feather Restart");
await leave(pressed, "3", "30", "301"); await clean("30, then 301 and away");
await unpress(); await press("Feathers");
for (const texts of [["1e99", "1e999"], ["5", "K"], ["5", "-5"]]) { await leave(pressed, ...texts); await clean(`"${texts.join('", "')}" and away`); }
await one.locator(".field__input").first().tap(); await one.locator(".field__input").first().pressSequentially("5"); await wait(400); await page.keyboard.press("Backspace"); await wait(400);
ok("an emptied field stays empty to type in", (await one.locator(".field__input").first().inputValue()) === "", await one.locator(".field__input").first().inputValue());
await one.locator(".field__input").first().blur(); await wait(300); await has("and it keeps the number it had last", "OptLacc[253]", 5); await undo();
await unpress();
await go(s, "storage"); await page.locator("#pages .press-tile:visible").first().tap(); await wait(300);
await leave(pressed, "12", "12.5"); await clean("half an item"); await unpress();
await go(s, "player-levels"); await press("Smithing level");
await type("99999999999999999999"); ok("a level past what counts exactly is refused", (await said()) === "That isn't a number.", await said()); await clean("a level of 20 digits"); await unpress();
await go(s, "cooking-meals"); await page.locator("#pages .press-tile:visible").first().tap(); await wait(300);
await type("999"); ok("a meal: 999 is refused", (await said()) === "Max is 300", await said()); await clean("a meal at 999");
await type("300"); await has("a meal: 300 is taken", "Meals[0][0]", 300); await undo();
// A level is a big number, so a half is rounded as the page rounds it.
for (const [odd, line, now] of [["", ""], ["-5", "Lowest is 0"], ["1.5", "", 2], ["abc", "That isn't a number."], ["1e999", "That isn't a number."], ["...", ""], ["--", ""]]) {
  await type(odd);
  if (line) ok(`a meal: "${odd}" says why`, (await said()) === line, await said());
  await one.locator(".field__input").first().blur(); await wait(300);
  const left = (await draft(page))["Meals[0][0]"];
  ok(`a meal: "${odd}" ${now ? `is ${now}` : "changes nothing"}`, left === now, String(left));
  if (left !== undefined) await undo();
}
await unpress(); await clean("the odd ones");
await go(s, "alchemy-vials"); await page.locator("#pages .press-tile:visible").first().tap(); await wait(300);
await type("14"); ok("a vial: 14 is refused", (await said()) === "Max is 13", await said()); await clean("a vial at 14"); await unpress();

// Set all: over one line's limit, nothing is written; then a number all can take, and one Undo for all of it.
await go(s, "clickers-orion");
const all = page.locator("#pages .tool:visible", { hasText: "Set all" }).first(), bar = page.locator(".editor .field__input");
await all.tap(); await wait(300); await bar.tap(); await bar.fill(""); await bar.pressSequentially("5000", { delay: 60 }); await wait(900);
ok("Set all: 5000 says Feather Restart's limit", (await s.text(".editor__note")) === "Max is 300", await s.text(".editor__note")); await clean("Set all at 5000");
await bar.fill("7"); await wait(900);
const set = await draft(page); ok("Set all: 7 reaches the upgrades", Object.keys(set).length >= 7 && Object.values(set).every((to) => Number(to) === 7), JSON.stringify(set));
await page.locator(".editor .editor__undo").tap(); await wait(900); await clean("Set all after Undo");
await leave(".editor .field__input", "5000"); await clean("Set all at 5000 and away");

// A level that goes down writes its EXP along; taking the level back leaves the EXP set by itself.
await go(s, "hole-caverns");
const strings = await page.evaluate(async () => {
  const st = await import("/store.js"), changes = async () => Object.entries((await import("/draft.js")).draftChanges()).map(([path, { to }]) => `${path}=${to}`).join();
  const [level, exp] = ["Level", "EXP"].map((word) => st.openLines().find((line) => line.key.endsWith(`C string|${word}`)));
  await st.set([exp], 500); await st.set([level], 0); await st.takeBack([level]); const left = await changes();
  await st.set([level], 0); await st.takeBack([level, exp]); return [left, await changes()];
});
ok("a level taken back leaves its EXP's own change", /^Holes\[19\]\[1\]=500$/.test(strings[0]), strings[0]); ok("both taken back leave nothing", !strings[1], strings[1]);

// A save that holds more than the limit: it may come down, also to a number still over it, never up.
const old = s.g.fields.Divinity; const values = structuredClone(old);
if (values.arrayValue) values.arrayValue.values[25] = { integerValue: "5000" }; else values.stringValue = JSON.stringify(JSON.parse(values.stringValue).map((v, i) => (i === 25 ? 5000 : v)));
s.g.fields = { ...s.g.fields, Divinity: values }; await page.reload(); await wait(3000);
await go(s, "divinity"); await press("Gods");
await type("6000"); ok("5000 gods: 6000 is refused", /^Max is /.test(await said()), await said()); await clean("5000 gods at 6000");
await type("4000"); await has("5000 gods: down to 4000", "Divinity[25]", 4000); await undo(); await clean("5000 gods after Undo");

// An armory level that places units builds their outposts: the page follows by itself, as there is no Refresh here.
await go(s, "royal-armory");
const kills = () => page.evaluate(async () => (await import("/store.js")).openLines().filter((line) => /\|Kills$/.test(line.key)).length);
const unbuilt = await kills();
const why = await page.evaluate(async () => {
  const st = await import("/store.js"); const all = st.openLines(); const kills = all.find((line) => /\|Jar Bridge\|Kills$/.test(line.key));
  await st.set(all.filter((line) => line.kind === "number" && line.cap() && /\|Level$/.test(line.key)), (line) => line.cap());
  return st.set([kills], 5);
}); await wait(500);
ok("a map that got an outpost says so, without a Refresh", why === "Built here now.", why); ok("and its kills leave the page", (await kills()) < unbuilt, `${unbuilt} ${await kills()}`);
ok("no script errors on a phone", !s.errors.length, s.errors.slice(0, 3).join(" | "));
await s.end();

const w = await start({ names, device: { viewport: { width: 1280, height: 800 } } });
await w.wait(2500); await go(w, "islands");
const tile = w.page.locator("#pages .press-tile:visible:has(.press-tile__tick)").first(), tick = tile.locator(".press-tile__tick");
const shows = () => tick.evaluate((node) => getComputedStyle(node).opacity === "1");
await w.page.mouse.move(5, 5); await w.wait(400); w.ok("the circle is away until pointed at", !(await shows()));
await tile.hover(); await w.wait(400); w.ok("the circle comes under the mouse", await shows()); await w.shot("circle");
const was = await tick.evaluate((node) => node.classList.contains("is-on"));
const isOn = () => tick.evaluate((node) => node.classList.contains("is-on"));
await tick.click(); await w.wait(600);
w.ok("a press on it flips the thing and opens nothing", (await isOn()) !== was && Object.keys(await draft(w.page)).length > 0 && !(await w.one.count()));
w.ok("Save counts it as one change", (await w.text("#dock")).includes("Save 1 change"), await w.text("#dock"));
await tick.click(); await w.wait(600); w.ok("a second press takes it back", (await isOn()) === was && !Object.keys(await draft(w.page)).length, JSON.stringify(await draft(w.page)));
for (let i = 0; i < 5; i++) await tick.click({ delay: 0 });
await w.wait(900); w.ok("five quick presses end flipped", (await isOn()) !== was);
await tile.locator(".press-tile__name").click(); await w.wait(400);
w.ok("elsewhere it opens, and its switch says the same", (await w.one.locator(".switch").first().isChecked()) !== was);
await w.side.getByRole("button", { name: "Undo", exact: true }).click(); await w.wait(500); w.ok("its Undo takes the circle's change back", !Object.keys(await draft(w.page)).length && (await isOn()) === was);
w.ok("no script errors on a wide screen", !w.errors.length, w.errors.slice(0, 3).join(" | "));
await w.end();
