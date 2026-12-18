// Statues: one character's values, the picker, All N, the list of changes, the save.
import { start } from "./ed.mjs";
const s = await start({ names: ["SchiKrom1", "SchiKrom2", "SchiKrom3"] });
const { page, g, wait, shot, text, ok, end } = s;
const field = page.locator(".field__input"); const big = page.locator(".btn--main:visible");
const go = (r) => page.evaluate((r) => (location.hash = "#/" + r), r).then(() => wait(1200));
const cell = (title, label) => page.locator("#pages .row:visible", { hasText: title }).first().locator(".statue-cell", { hasText: label }).locator("button.cell");
const levelOf = (n, statue) => Number(g.fields[`StatueLevels_${n}`].arrayValue?.values?.[statue] ? 0 : 0);
await wait(2500);
await go("statues");
ok("picker shows the first character", (await text(".who")).includes("SchiKrom1"), await text(".who"));
const before1 = (await cell("Base Damage", "Level").innerText()).trim();
await cell("Base Damage", "Level").tap(); await field.fill("300"); await wait(400); await shot("st-1");
ok("level changed for 1", (await cell("Base Damage", "Level").innerText()).includes("300"));
await page.locator(".round[aria-label=Close]").tap().catch(() => {});
// another character
await page.locator(".who__pick").tap(); await wait(300); await shot("st-sheet");
ok("sheet lists 3 characters, first has 1 change", (await text(".sheet")).includes("SchiKrom3") && (await text(".sheet")).includes("1 changed"), await text(".sheet"));
await page.locator(".sheet .entry", { hasText: "SchiKrom2" }).tap(); await wait(1200);
ok("picker says SchiKrom2", (await text(".who")).includes("SchiKrom2"));
const two = (await cell("Base Damage", "Level").innerText()).trim();
ok("SchiKrom2 shows its own level", !two.includes("300"), two);
// All 3
await page.locator(".who__all").tap(); await wait(1500);
ok("All 3 pressed", (await page.locator(".who__all").getAttribute("aria-pressed")) === "true");
await cell("Move Speed", "Level").tap(); await field.fill("44"); await wait(600); await shot("st-all");
await page.locator(".round[aria-label=Close]").tap().catch(() => {});
await page.locator(".who__all").tap(); await wait(1000);
for (const who of ["SchiKrom1", "SchiKrom3"]) {
  await page.locator(".who__pick").tap(); await wait(300); await page.locator(".sheet .entry", { hasText: who }).tap(); await wait(1000);
  ok(`${who} got 44 too`, (await cell("Move Speed", "Level").innerText()).includes("44"), await cell("Move Speed", "Level").innerText());
}
ok("SchiKrom3 kept its own Base Damage", !(await cell("Base Damage", "Level").innerText()).includes("300"));
// list of changes
await go("changes"); await shot("st-changes");
const list = await text("#screen");
console.log("changes:", list.replace(/\n/g, " | ").slice(0, 600));
ok("list names the characters", list.includes("SchiKrom1") && list.includes("3 characters"));
// save
await big.tap(); await wait(800); await big.tap(); await wait(2500); await shot("st-saved");
const keys = g.patches.flatMap((p) => p.mask);
console.log("wrote:", keys.join(" "));
ok("wrote all three characters' statues", ["StatueLevels_0", "StatueLevels_1", "StatueLevels_2"].every((k) => keys.includes(k)) && !keys.some((k) => /^bun_|^ServerGems/.test(k)));
const lv = (n) => JSON.parse(g.fields[`StatueLevels_${n}`].stringValue ?? "null") ?? g.fields[`StatueLevels_${n}`];
console.log("saved 0:", JSON.stringify(lv(0)).slice(0, 120), "1:", JSON.stringify(lv(1)).slice(0, 120));
await end();
