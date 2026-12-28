// What a character and the chest hold, and the farm's plots: put in, take out, count, Undo, the save, and open again.
import { start } from "./ed.mjs";
import { decode } from "./save-checks.mjs";
const s = await start();
const { page, g, wait, shot, tile, side, one, press, unpress, field, text, ok, end } = s;
const go = async (route) => { await page.evaluate((r) => (location.hash = "#/" + r), route); await wait(1500); };
const button = (words) => page.locator("#pages .tool:visible, .press-side:visible .tool:visible", { hasText: words }).first();
const saveWord = () => text("#dock .btn:visible");
const held = (key) => decode(g.fields[key]);
const tab = async (word) => { await page.locator("#pages .tabs button:visible", { hasText: word }).tap(); await wait(400); };
const list = async () => { await go("changes"); return (await text("#screen")).replace(/\n+/g, " | "); };
await wait(1500);
const had = structuredClone(g.fields);

// The chest: an amount, one taken out and put back with Undo, one added.
await go("storage");
const chest = held("ChestOrder").map(String);
await press("Copper Ore"); await field("Amount").fill("1.2M"); await wait(400);
ok("1.2M is read as typed", (await field("Amount").inputValue()) === "1.2M" && /1,200,000/.test(await tile("Copper Ore").innerText()), await tile("Copper Ore").innerText());
await field("Amount").fill("8.44Q"); await wait(400);
ok("too many is refused with the most", /Max is 2B/.test(await side.innerText()), await side.innerText());
await field("Amount").fill("1.2M"); await wait(400); await unpress();
await press("Iron Ore"); await button("Remove").tap(); await wait(900);
ok("a removed item leaves the list", !(await page.locator("#pages .press-tile:visible .press-tile__name").allInnerTexts()).slice(0, 3).includes("Iron Ore"));
let said = await list(); await shot("held-list");
ok("both are on the list of changes", /Copper Ore/.test(said) && /Iron Ore/.test(said), said);
await go("storage");
await button("Add item").tap(); await wait(500); await shot("held-sheet");
await page.locator(".sheet input").fill("frog leg"); await wait(300); await page.locator(".sheet .entry").first().tap(); await wait(1200); await shot("held-added");
ok("an added item opens for its amount", (await side.count()) === 1 && /Frog Leg/.test(await one.innerText()), (await side.count()) && (await one.innerText()));
await field("Amount").fill("55"); await wait(400); await unpress();

// The inventory.
await tab("Inventory"); await shot("held-inventory");
const bag = page.locator("#pages .press-tile:visible").first();
const mine = (await bag.locator(".press-tile__name").innerText()).replace(/\u00ad/g, "");
await bag.tap(); await wait(400); await button("Remove").tap(); await wait(900);
said = await list();
ok("an inventory item can go too", said.includes(mine), said);

// Bags and storage chests: one off and on is no change.
await go("storage"); await tab("Bags"); await shot("held-bags");
const before = await saveWord();
await page.locator("#pages .press-tile:visible").first().tap(); await wait(400);
const uses = one.locator(".switch");
if (await uses.count()) {
    const was = await uses.isChecked();
    if (!(await uses.isDisabled())) { await uses.tap(); await wait(900); ok("a bag switches", (await uses.isChecked()) !== was, await one.innerText()); await uses.tap(); await wait(900); }
    ok("and back is no change", (await uses.isChecked()) === was && (await saveWord()) === before, before + " / " + (await saveWord()));
}
await unpress();

// Undo straight from the field, as a thumb does it: the keys under the field go, and the press still lands.
await go("traps"); await press("Froge"); await one.locator(".field__input").first().fill("5"); await wait(500); await side.locator(".editor__undo").tap(); await wait(800);
ok("Undo works while a number is being typed", (await one.locator(".field__input").first().inputValue()).replace(",", "") === "2000", await one.locator(".field__input").first().inputValue());
await unpress();
await go("3d-printer"); await press("Copper Ore"); await one.locator(".field__input").first().fill("1234"); await wait(500);
ok("a printer amount is a change", (await list()).includes("1,234"));
await page.locator("#screen .row__act--remove:visible").last().tap(); await wait(600);

// A place with nothing in it says which one it is; one with a mob says the mob. Back takes an open list along.
await go("breeding-fenceyard");
ok("an empty slot has a name", /^Slot 2\s+Empty$/.test(await tile("Slot 2").innerText()), await tile("Slot 2").innerText());
await press("Slot 2"); ok("and at the top of what it opens", /^Slot 2\s+Empty/.test(await one.innerText()), await one.innerText());
if (!(await page.locator(".sheet").count())) await one.locator(".cell.pick:visible").first().tap();
await wait(400); await page.locator(".sheet .entry", { hasText: "Frog" }).first().tap(); await wait(900);
ok("a filled one is its mob", (await page.locator("#pages .press-tile:visible .press-tile__name").nth(1).innerText()).includes("Frog"), await page.locator("#pages .press-tile:visible").nth(1).innerText());
await side.locator(".editor__undo").tap(); await wait(900); await unpress();
ok("and Undo empties it", /^Slot 2\s+Empty$/.test(await tile("Slot 2").innerText()), await tile("Slot 2").innerText());
await go("sushi-station"); await go("3d-printer"); await press("Sample 2"); await wait(400);
ok("an empty sample opens its list", (await page.locator("dialog[open]").count()) === 1);
await page.goBack(); await wait(1200);
ok("Back closes it", (await page.locator("dialog[open]").count()) === 0);

// The farm: a crop planted, grown and cleared.
await go("farming"); await press("Plot 1"); await shot("held-plot");
await side.locator(".cell.pick").first().tap(); await wait(400); await page.locator(".sheet .entry").nth(1).tap(); await wait(900);
const planted = await one.innerText();
await side.getByRole("button", { name: "Ready to harvest" }).tap(); await wait(600); await shot("held-grown");
const crop = planted.split(/\n+/).find((line) => line && line !== "Plot 1");
ok("a crop is planted and grown", /Plot 1, ready/i.test(await tile(crop).innerText()), crop + (await tile(crop).innerText()));
await unpress();
said = await list(); await shot("held-changes"); console.log("changes:", said.slice(0, 700));
ok("the plot is on the list", said.includes("Plot 1 | Crop |") && said.includes("Plot 1 | Growth |"), said);

// Saved, and there when opened again.
await page.locator(".btn--main:visible").tap(); await wait(900); await page.locator(".btn--main:visible").tap(); await wait(2500);
ok("saved", (await text("#screen")).startsWith("Saved") && g.patches.length === 1, await text("#screen"));
const [order, amounts] = [held("ChestOrder"), held("ChestQuantity")];
ok("the chest keeps its length", order.length === decode(had.ChestOrder).length && amounts.length === order.length, `${order.length} ${amounts.length}`);
ok("copper's amount is in", Number(amounts[chest.indexOf("Copper")]) === 1200000, amounts[chest.indexOf("Copper")]);
ok("the frog legs are in", order.some((item, i) => item === "Grasslands2" && Number(amounts[i]) === 55) || amounts.map(Number).includes(55), order.slice(0, 5).join());
const moved = order.map((item, i) => [i, String(item) !== chest[i] || Number(amounts[i]) !== Number(decode(had.ChestQuantity)[i])]).filter(([, is]) => is).length;
ok("nothing else in the chest moved", moved <= 3, moved);
await page.reload(); await wait(2500); await go("storage");
ok("opened again it shows 1,200,000", /1,200,000/.test(await tile("Copper Ore").innerText()), await tile("Copper Ore").innerText());
await go("farming"); ok("and the grown crop", /Plot 1, ready/i.test(await tile(crop).innerText()), await tile(crop).innerText());
await press(crop); await one.locator(".tool", { hasText: "Clear" }).tap(); await wait(800);
ok("Clear empties the plot", /Nothing planted/.test(await tile("Plot 1").innerText()), await tile("Plot 1").innerText());
ok("and Undo grows it back", (await side.locator(".editor__undo").tap(), await wait(800), /Plot 1, ready/i.test(await tile(crop).innerText())));
await end();
