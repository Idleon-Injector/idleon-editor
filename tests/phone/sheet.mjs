// node sheet.mjs [outdir] : the character list opens over everything and darkens the page, with the top layer and without it (as Chromite on Android does)
import { start } from "./ed.mjs"; import fs from "node:fs";
const [dir = "sheet"] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
const s = await start({ names: Array.from({ length: 10 }, (_, i) => `SchiKrom${i + 1}`) });
await s.page.setViewportSize({ width: 393, height: 852 });
for (const plain of [true, false]) {
  await s.page.evaluate(() => { window.__sm ??= HTMLDialogElement.prototype.showModal; });
  if (plain) await s.page.evaluate(() => { HTMLDialogElement.prototype.showModal = HTMLDialogElement.prototype.show; });
  else await s.page.evaluate(() => { HTMLDialogElement.prototype.showModal = window.__sm; });
  await s.wait(1500);
  await s.page.evaluate(() => (location.hash = "#/anvil")); await s.wait(1500);
  await s.page.evaluate(() => document.body.scrollTo(0, 0));
  await s.page.locator(".who__pick").click(); await s.wait(500);
  await s.page.screenshot({ path: `${dir}/anvil-${plain ? "plain" : "modal"}.png` });
  const top = await s.page.evaluate(() => { const d = document.querySelector("dialog.sheet"); const r = d.getBoundingClientRect(); const hits = [r.top + 20, r.top + 120, r.bottom - 20].map((y) => d.contains(document.elementFromPoint(200, y))); return { modal: d.matches(":modal"), hits, shade: !!document.querySelector(".sheet__shade") }; });
  s.ok(`${plain ? "no top layer" : "top layer"}: list on top, page darkened`, top.hits.every(Boolean) && top.shade, JSON.stringify(top));
  const last = s.page.locator("dialog.sheet .entry").last(); await last.scrollIntoViewIfNeeded(); await last.tap(); await s.wait(600);
  s.ok("the last character can be picked", (await s.page.locator(".who__names b").innerText()) === "SchiKrom10" && (await s.page.locator("dialog.sheet, .sheet__shade").count()) === 0);
  // a tap on the shade closes it
  await s.page.locator(".who__pick").click(); await s.wait(400); await s.page.mouse.click(200, 60); await s.wait(400);
  s.ok("a tap on the dark page closes it", (await s.page.locator("dialog.sheet, .sheet__shade").count()) === 0);
}
await s.end();
