// The every-page save test. On each page, for two characters, every line goes +1, to its max, then to 0, and each of
// the page's buttons is pressed once. After each of those the changes are saved through the real save screen to the fake
// server, and what it got is checked (save-checks.mjs). Then the saved save is opened again and every page with it.
// Failures listed in pages-known.json are expected (a refusal by design, or a gap already known); only new ones fail.
// Run: node pages.mjs [part of a page id]. Writes pages.json (every failure, known or not) where it runs.
import fs from "node:fs";
import { start } from "./ed.mjs";
import { checkLengths, checkSave, checkWrite, decode } from "./save-checks.mjs";

const want = process.argv[2] ?? "";
const known = JSON.parse(fs.readFileSync(new URL("./pages-known.json", import.meta.url), "utf8")).known;
const began = Date.now();
const s = await start({ names: Array.from({ length: 10 }, (_, i) => "SchiKrom" + (i + 1)) });
const { page, g } = s;
await page.waitForSelector(".worlds, .home, nav", { timeout: 20000 }).catch(() => {});
await s.wait(1500);
const original = g.fields;
const entries = await page.evaluate(async (w) => (await import("/pages.js")).pages.filter((p) => p.id.includes(w)), want);

const failures = []; // { page, step, line?, what }
const noted = [];
let saves = 0;
const fail = (where, what, line) => failures.push({ ...where, ...(line && { line }), what });

/* Runs a step in the page; a step stuck past three minutes reloads the editor and drops what it left. */
async function inPage(where, fn, arg) {
    const before = s.errors.length;
    const result = await Promise.race([
        page.evaluate(fn, arg).catch((error) => ({ error: error.message.slice(0, 300) })),
        new Promise((done) => setTimeout(() => done({ hang: true }), 180000)),
    ]);
    for (const error of new Set(s.errors.slice(before))) fail(where, "console: " + error.slice(0, 200));
    if (result?.hang || result?.error) {
        fail(where, result.hang ? "stuck for three minutes" : "threw: " + result.error);
        await page.reload();
        await s.wait(2000);
        await page.evaluate(async () => {
            const st = await import("/store.js");
            await st.dropPaths(Object.keys((await import("/draft.js")).draftChanges()));
        });
        return undefined;
    }
    return result;
}

/* One pass over a page's lines, for each character: every line to its target, then why any didn't get there. */
const linePass = async ({ id, whos, pass }) => {
    const st = await import("/store.js");
    const entry = (await import("/pages.js")).pages.find((p) => p.id === id);
    const out = { fails: [], lines: 0, set: 0 };
    let moved = new Map();
    const was = new Map(); // what the save holds: a switch for the whole account is back there with the second character
    // A switch or row the page shows greyed out or hidden can't be changed by a player, so the test leaves it too.
    const locked = (node) => !node || node.hidden || node.disabled || node.matches(".is-closed") || Boolean(node.closest(".press-side__one [hidden]")) || Boolean(node.querySelector?.("input:disabled, button.row__main:disabled"));
    const targetOf = (line) => {
        if (locked(line.node)) return undefined;
        const now = line.now();
        if (line.kind === "switch") return pass === "+1" ? !now : pass === "max";
        if (line.kind === "pick") {
            const steps = line.steps().filter((step) => !step.hidden).map((step) => step.value);
            return pass === "+1" ? steps[(steps.indexOf(now) + 1) % steps.length] : pass === "max" ? steps.at(-1) : steps[0];
        }
        if (typeof now !== "number") return out.fails.push({ line: line.key, what: `shows ${JSON.stringify(now)}, not a number` }) && undefined;
        // The bar under the thumb lets no number past the max or under the lowest (dock.js mostOf, least), so neither is
        // tried here.
        const cap = line.cap?.() ?? Infinity;
        const low = line.min?.() ?? 0;
        const up = line.float || line.big ? now + 1 : Math.floor(now) + 1;
        // As the bar's + does: a number the save holds under the lowest (a cavern's -50 Goldust) comes up to it.
        if (pass === "+1") return up <= cap ? Math.max(up, low) : undefined;
        if (pass === "max") return Number.isFinite(cap) ? cap : undefined;
        return Number.isFinite(low) ? Math.max(0, low) : 0;
    };
    for (const who of whos) {
        st.state.who = who;
        const page = await st.showPage(entry);
        if (!page) {
            out.fails.push({ what: `no page for character ${who}` });
            continue;
        }
        if (page.error) out.fails.push({ what: `load (character ${who}): ${page.error.message ?? page.error}` });
        const targets = new Map();
        moved = targets;
        for (const line of page.lines) {
            out.lines++;
            let to;
            try {
                to = targetOf(line);
            } catch (error) {
                out.fails.push({ line: line.key, what: "reading it threw: " + error.message });
            }
            if (to !== undefined && to !== line.now()) targets.set(line, to), was.set(line, line.base);
        }
        out.set += targets.size;
        await st.set([...targets.keys()], (line) => targets.get(line));
        // Asked alone, to hear why: a line another one wrote over gets there now.
        for (const [line, to] of targets) {
            if (line.now() === to) continue;
            const why = await st.set([line], to).catch((error) => "threw " + error.message);
            if (line.now() !== to) out.fails.push({ line: line.key, what: why || `set ${JSON.stringify(to)}, shows ${JSON.stringify(line.now())}` });
        }
    }
    out.sent = Object.keys(st.fieldsToWrite());
    // A line that shows its new value while the save keeps the old one: the page never wrote it.
    if (pass === "+1")
        for (const line of st.openPage()?.lines ?? []) if (moved.has(line) && line.now() === moved.get(line) && moved.get(line) !== was.get(line) && !st.isChanged(line)) out.fails.push({ line: line.key, what: "shows the new value, but the save didn't change" });
    out.paths = Object.keys((await import("/draft.js")).draftChanges());
    return out;
};

/* Saves through the save screen, as a player does, and checks what the fake server got. */
async function save(where, { sent, paths }, onPurpose) {
    const before = g.fields;
    const count = g.patches.length;
    await page.evaluate(() => (location.hash = "#/save"));
    let said;
    try {
        await page.locator("button:visible", { hasText: "It's closed, save" }).click();
        await page.waitForFunction(() => !["Saving", "Close Idleon first"].includes(document.querySelector("#screen h1")?.textContent), null, { timeout: 30000 });
        said = (await page.locator("#screen").innerText()).replace(/\s+/g, " ");
    } catch (error) {
        said = "save screen: " + error.message.split("\n")[0];
    }
    await page.evaluate(() => (location.hash = "#/"));
    saves++;
    if (!said.startsWith("Saved")) return fail(where, "not saved: " + said.slice(0, 200));
    const patches = g.patches.slice(count);
    if (patches.length !== 1) return fail(where, `${patches.length} writes for one save`);
    const mask = patches[0].mask.map((key) => key.replace(/`/g, ""));
    const result = checkWrite({ before, after: g.fields, mask, sent, paths, onPurpose });
    for (const problem of result.problems) fail(where, problem);
    noted.push(...result.noted.map((note) => `${where.page} ${where.step}: ${note}`));
    const left = await page.evaluate(async () => (await import("/store.js")).hasChanges());
    if (left) fail(where, "changes left after saving");
}

const starts = []; // when each page began, for its time
for (const entry of entries) {
    starts.push([entry.id, Date.now()]);
    const whos = entry.who ? [0, 1] : [0];
    for (const pass of ["+1", "max", "0"]) {
        const where = { page: entry.id, step: pass };
        const out = await inPage(where, linePass, { id: entry.id, whos, pass });
        if (!out) continue;
        for (const { line, what } of out.fails) fail(where, what, line);
        if (out.paths.length) await save(where, out, true);
    }
    // The page's buttons, as a player presses them: a button in a row counts once per label.
    const pageId = entry.who ? `${entry.id}#0` : entry.id;
    const open = async () => {
        await page.evaluate(async (route) => {
            const st = await import("/store.js");
            st.state.who = 0;
            st.keep();
            location.hash = "#/" + route;
        }, entry.route);
        for (let i = 0; i < 50; i++) {
            if (await page.evaluate(async (id) => (await import("/store.js")).openPage()?.id === id, pageId)) return true;
            await s.wait(100);
        }
        return false;
    };
    if (!(await open())) {
        fail({ page: entry.id, step: "buttons" }, "page didn't open from its route");
        continue;
    }
    const tools = await page.evaluate(async () => {
        const all = [...(await import("/store.js")).openPage().el.querySelectorAll("button.tool")];
        const seen = new Set();
        return all.flatMap((tool, i) => {
            const label = tool.textContent.trim();
            const once = tool.closest(".row, .press-side__one") ? `row|${label}` : `tray|${i}`;
            // A field's own Max and its thousands are the lines' business above.
            if (tool.hidden || tool.closest(".number") || seen.has(once)) return [];
            seen.add(once);
            return [{ i, label }];
        });
    });
    for (const { i, label } of tools) {
        const where = { page: entry.id, step: "button " + label };
        if (!(await open())) {
            fail(where, "page didn't open again");
            break;
        }
        const pressed = await inPage(where, async (at) => {
            const st = await import("/store.js");
            const tool = st.openPage().el.querySelectorAll("button.tool")[at];
            if (!tool || tool.disabled) return { skipped: true };
            tool.click();
            await st.set([], 0);
            const editor = document.querySelector('[aria-label="Change the number"]');
            return { asks: editor && !editor.hidden ? (editor.classList.contains("is-pick") ? "pick" : "number") : document.querySelector("dialog.sheet[open]") ? "sheet" : "" };
        }, i);
        if (!pressed || pressed.skipped) continue;
        // Set all and its kin ask for the number in the bar under the thumb: the test types 1, or picks the first step.
        if (pressed.asks === "number") await page.locator(".editor .field__input").fill("1");
        if (pressed.asks === "pick") await page.locator('.editor__steps button[aria-checked="false"]').first().click().catch(() => {});
        if (pressed.asks === "sheet") await page.locator("dialog.sheet[open] .sheet__list button").first().click().catch(() => {});
        if (pressed.asks) {
            await s.wait(300);
            await page.locator('.round[aria-label="Close"]:visible').click().catch(() => {});
            await page.keyboard.press("Escape");
        }
        const out = await inPage(where, async (at) => {
            const st = await import("/store.js");
            await st.set([], 0);
            const tool = st.openPage()?.el.querySelectorAll("button.tool")[at];
            return {
                refused: tool?.closest(".row, .tray")?.querySelector(".row__wrong")?.textContent ?? "",
                sent: Object.keys(st.fieldsToWrite()),
                paths: Object.keys((await import("/draft.js")).draftChanges()),
            };
        }, i);
        if (!out) continue;
        if (out.refused) fail(where, "refused: " + out.refused);
        if (out.paths.length) await save(where, out, Boolean(pressed.asks));
    }
}

/* The saved save, opened again: every page for both characters, with no errors. */
starts.push(["", Date.now()]);
const seconds = Object.fromEntries(starts.slice(0, -1).map(([id, at], i) => [id, Math.round((starts[i + 1][1] - at) / 1000)]));
await page.evaluate(() => (location.hash = "#/"));
await page.reload();
await s.wait(2500);
for (const entry of entries) {
    for (const who of entry.who ? [0, 1] : [0]) {
        const where = { page: entry.id, step: "reopen" };
        const out = await inPage(where, async ({ id, who }) => {
            const st = await import("/store.js");
            st.state.who = who;
            const page = await st.showPage((await import("/pages.js")).pages.find((p) => p.id === id));
            return { error: page ? (page.error ? String(page.error.message ?? page.error) : "") : "no page", lines: page?.lines.length };
        }, { id: entry.id, who });
        if (out?.error) fail(where, `character ${who}: ${out.error}`);
    }
}
/* And the whole saved save, against the one the test started from. */
const values = (fields) => Object.fromEntries(Object.entries(fields).map(([key, raw]) => [key, decode(raw)]));
const had = new Set(checkSave(values(original)));
for (const problem of checkSave(values(g.fields))) if (!had.has(problem)) fail({ page: "whole save", step: "end" }, "checkSave: " + problem);
const lengthsHad = new Set(checkLengths(original, Object.keys(original)));
for (const problem of checkLengths(g.fields, Object.keys(g.fields))) if (!lengthsHad.has(problem)) fail({ page: "whole save", step: "end" }, "item lists: " + problem);
await s.end();

/* Known or new. */
const matches = (entry, failure) =>
    failure.page.split("#")[0].startsWith(entry.page) &&
    (!entry.step || failure.step === entry.step) &&
    (!entry.line || `${failure.line ?? ""}\n`.includes(entry.line)) && // a line that ends in \n is the whole end of it
    failure.what.includes(entry.what);
const used = new Set();
const fresh = failures.filter((failure) => {
    const hit = known.findIndex((entry) => matches(entry, failure));
    if (hit >= 0) used.add(hit);
    return hit < 0;
});
const gone = known.filter((entry, i) => !used.has(i) && (!want || entry.page.includes(want) || want.includes(entry.page)));
const minutes = ((Date.now() - began) / 60000).toFixed(1);
fs.writeFileSync("pages.json", JSON.stringify({ minutes, saves, pages: entries.length, seconds, fresh, gone, noted, failures }, null, 1));
for (const f of fresh) console.log(`NEW ${f.page} [${f.step}] ${f.line ? f.line.split("|").slice(1).join(" ") + ": " : ""}${f.what}`);
for (const entry of gone) console.log(`GONE (take it out of pages-known.json) ${entry.page} ${entry.what}`);
for (const note of noted) console.log("typed past a limit: " + note);
console.log(`${entries.length} pages, ${saves} saves, ${failures.length - fresh.length} known, ${minutes} min: ${fresh.length ? fresh.length + " NEW" : "no new failures"}`);
process.exitCode = fresh.length ? 1 : 0;
