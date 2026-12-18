// node bar.mjs : the page's scroll ends where the bottom bar starts (so the browser keeps its address bar and the bar
// can't move), and the last row scrolls fully above the bar
import { start } from "./ed.mjs";
const s = await start({}); await s.page.setViewportSize({ width: 393, height: 852 });
for (const r of ["stamps", "anvil", "changes", ""]) {
  await s.page.evaluate((x) => (location.hash = "#/" + x), r); await s.wait(1500);
  await s.page.evaluate(() => document.body.scrollTo(0, 1e9)); await s.wait(300);
  const m = await s.page.evaluate(() => {
    const b = document.body.getBoundingClientRect(), d = document.querySelector(".dock").getBoundingClientRect();
    const rows = [...document.querySelectorAll("#main .row, #main .entry")].filter((e) => e.offsetParent); const last = rows.pop()?.getBoundingClientRect();
    return { bodyBottom: Math.round(b.bottom), dockTop: Math.round(d.top), lastBottom: last && Math.round(last.bottom), scrolls: document.body.scrollHeight > document.body.clientHeight, docScroll: document.documentElement.scrollHeight > innerHeight };
  });
  s.ok(`${r || "home"}: scroll ends at the bar, last row above it`, m.bodyBottom === m.dockTop && !m.docScroll && (m.lastBottom ?? 0) <= m.dockTop, JSON.stringify(m));
}
await s.end();
