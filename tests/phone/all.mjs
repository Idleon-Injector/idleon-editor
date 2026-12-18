// Mounts every page (or those whose id holds argv[2]), changes every line, checks what would be written, takes it back.
import { start } from "./ed.mjs"; import fs from "node:fs";
const want = process.argv[2] ?? ""; const max = Number(process.argv[3] ?? 40);
const s = await start({ names: Array.from({ length: 10 }, (_, i) => "SchiKrom" + (i + 1)) });
await s.page.waitForSelector(".worlds, .home, nav", { timeout: 20000 }).catch(() => {});
await s.wait(1500);
const ids = await s.page.evaluate(async (w) => (await import("/pages.js")).pages.map((p) => p.id).filter((id) => id.includes(w)), want);
const out = [];
for (const id of ids) {
    const before = s.errors.length;
    const r = await Promise.race([s.page.evaluate(async ({ id, max }) => {
        const st = await import("/store.js"); const { pages } = await import("/pages.js");
        const entry = pages.find((p) => p.id === id); const t = performance.now();
        const page = await st.showPage(entry);
        const r = { id, ms: Math.round(performance.now() - t), err: page.error ? String(page.error.message ?? page.error) : "", who: !!entry.who, asks: !!page.asksWho, kinds: {}, rows: page.el.querySelectorAll(".row").length, bad: [], keys: new Set(), noName: 0 };
        for (const l of page.lines) { r.kinds[l.kind] = (r.kinds[l.kind] ?? 0) + 1; if (!l.title()) r.noName++; }
        const per = new Map();
        const lines = page.lines.filter((l, i) => i % Math.ceil(page.lines.length / max) === 0);
        for (const l of lines) {
            const now = l.now(); let to;
            if (l.kind === "number") { if (typeof now !== "number") { r.bad.push([l.key, "now=" + JSON.stringify(now)]); continue; } const cap = l.cap?.() ?? Infinity; to = now + 1 <= cap ? now + 1 : now - 1; if (to < 0) continue; }
            else if (l.kind === "switch") to = !now;
            else { const steps = l.steps(); to = steps.find((x) => x.value !== now)?.value; if (to === undefined) continue; }
            let no; try { no = await st.set([l], to); } catch (e) { no = "THROW " + e.message; }
            const left = l.now();
            let f = {}; try { f = st.fieldsToWrite(); } catch (e) { no = "FIELDS " + e.message; }
            Object.keys(f).forEach((k) => r.keys.add(k));
            if (no || left !== to || !Object.keys(f).length) r.bad.push([l.key, `${JSON.stringify(now)}->${JSON.stringify(to)} is ${JSON.stringify(left)} ${no ?? ""} ${Object.keys(f)}`]);
            await st.takeBack([l]);
            if (st.hasChanges()) { r.bad.push([l.key, "left over " + JSON.stringify(Object.keys((await import("/draft.js")).draftChanges())).slice(0, 200)]); await st.dropPaths(Object.keys((await import("/draft.js")).draftChanges())); }
        }
        r.keys = [...r.keys].slice(0, 12); r.nbad = r.bad.length; r.tested = lines.length; return r;
    }, { id, max }).catch((e) => ({ id, err: "EVAL " + e.message.slice(0, 300) })), new Promise((d) => setTimeout(() => d({ id, err: "HANG" }), 60000))]);
    r.console = [...new Set(s.errors.slice(before))].slice(0, 3);
    out.push(r);
}
fs.writeFileSync("all.json", JSON.stringify(out, null, 1));
for (const r of out) console.log(`${r.id} ${r.ms}ms rows ${r.rows} ${JSON.stringify(r.kinds)} bad ${r.nbad}/${r.tested}${r.who !== r.asks ? " WHO " + r.who + "/" + r.asks : ""}${r.noName ? " noname " + r.noName : ""}${r.err ? " ERR " + r.err.slice(0, 120) : ""}${r.console.length ? " CON " + r.console[0].slice(0, 120) : ""}`);
await s.end();
