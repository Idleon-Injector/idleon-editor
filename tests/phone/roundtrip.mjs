// A real round trip on a test account. The editor (its own pages and save screen) writes a mix of edits to the real
// save; the game opens with the injector on that account and enters a character; the injector's checkSave runs; the
// game's own cloud save must keep every edit; then the editor puts its backup from before back, and that is checked too.
// Local only: it needs the maintainer's injector test rigs and test browser profiles (settings below). Never her own
// account: it stops on any character name in NOT_MINE, and only ever uses the rigs' own ports.
// Run: node roundtrip.mjs [1|2]  (no number: the first rig that's free). The game opens and closes by itself, in a window unless
// the rig starts it headless.
// Writes roundtrip-<rig>.json where it runs.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { start } from "./ed.mjs";
import { neverWritten } from "../../public/idleon.js";
import { checkLengths, checkWrite, decode } from "./save-checks.mjs";

const IDLEON = "C:/Users/Lumi/VibeCode/Idleon/";
const RIGS = {
    1: { dir: IDLEON + ".scratch/ingame-test", profile: IDLEON + "browser-test/test-profile", web: 8081, cdp: 32124 },
    2: { dir: IDLEON + ".scratch/ingame-test-2", profile: IDLEON + "browser-test/test-profile-2", web: 8082, cdp: 32125 },
};
const NOT_MINE = /luumii/i;
// Where the character and PLAY are on the character screen, as parts of the game's picture, whatever the window's size
// (see a screenshot if entering fails: roundtrip-select.png).
const CHARACTER = [0.07, 0.707];
const PLAY = [0.947, 0.718];
// What the editor changes: on each page, this many lines a player can change (+1, a switch flipped, the next pick).
const MIX = { "w1.stamps": 3, "w2.bubbles": 2, "account.cards": 2, "w2.postoffice": 2, "w4.cooking.meals": 2, "w1.statues": 2, "account.storage-tabs": 2, "w5.gaming": 1, "w2.islands": 1, "w5.divinity": 1 };
const GAME_SAVE_MINUTES = 15;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
// Ctrl+C stops the run at its next wait, so the clean-up at the end still runs (rig.lock, the config, the game).
// A second Ctrl+C stops at once.
let stop;
const stopped = new Promise((_, no) => (stop = no));
stopped.catch(() => {});
process.once("SIGINT", () => (log("Ctrl+C: stopping and cleaning up, Ctrl+C again stops at once"), stop(new Error("stopped with Ctrl+C"))));
const wait = (ms) => Promise.race([pause(ms), stopped]);
const log = (...words) => console.log(new Date().toISOString().slice(11, 19), ...words);
const report = { steps: [], problems: [] };
const problem = (text) => (report.problems.push(text), log("PROBLEM", text));

/* ---------- A rig, claimed with its lock ---------- */
async function claim() {
    const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(RIGS);
    for (let tries = 0; ; tries++) {
        for (const id of wanted) {
            try {
                fs.closeSync(fs.openSync(RIGS[id].dir + "/rig.lock", "wx"));
                fs.writeFileSync(RIGS[id].dir + "/rig.lock", `idleon-editor roundtrip ${new Date().toISOString()}\n`);
                return id;
            } catch (error) {
                if (error.code !== "EEXIST") throw error;
            }
        }
        if (tries % 10 === 0) log("rig locked by another test, waiting:", wanted.join(", "));
        await wait(30000);
    }
}

/* ---------- The account's login, from the test profile the game uses ---------- */
const API_KEY = fs.readFileSync(new URL("../../public/idleon.js", import.meta.url), "utf8").match(/API_KEY = "([\w-]+)"/)[1];
async function loginOf(profile) {
    const db = profile + "/Default/IndexedDB/https_www.legendsofidleon.com_0.indexeddb.leveldb/";
    const files = fs.readdirSync(db).filter((f) => /\.(log|ldb)$/.test(f)).sort().reverse();
    const tokens = [...new Set(files.flatMap((f) => (fs.readFileSync(db + f, "latin1").match(/AMf-vB[\w-]{100,}/g) ?? []).reverse()))];
    for (const refresh of tokens) {
        const answer = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
            method: "POST",
            body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
        });
        if (!answer.ok) continue;
        const body = await answer.json();
        const names = Object.values((await (await fetch(`https://idlemmo.firebaseio.com/_uid/${body.user_id}.json?auth=${body.id_token}`)).json()) ?? {});
        if (names.some((name) => NOT_MINE.test(name))) throw new Error("This profile holds her own account. Stopping.");
        return { refresh, token: body.id_token, uid: body.user_id, names };
    }
    throw new Error("No working login in " + profile);
}
const DOC = (uid) => `https://firestore.googleapis.com/v1/projects/idlemmo/databases/(default)/documents/_data/${uid}`;
const readCloud = async (login) => (await fetch(DOC(login.uid), { headers: { authorization: "Bearer " + login.token } })).json();

/* ---------- The editor's side ---------- */
// A line's next value as a player would set it; undefined where the page shows it greyed out, or it can't go up.
const edit = async (s, mix) =>
    s.page.evaluate(async (mix) => {
        const st = await import("/store.js");
        const { pages } = await import("/pages.js");
        const locked = (node) => !node || node.hidden || node.disabled || Boolean(node.querySelector?.("input:disabled, button.row__main:disabled"));
        const next = (line) => {
            const now = line.now();
            if (line.kind === "switch") return !now;
            if (line.kind === "pick") {
                const steps = line.steps().filter((step) => !step.hidden).map((step) => step.value);
                return steps[(steps.indexOf(now) + 1) % steps.length];
            }
            const up = Math.floor(now) + 1;
            return typeof now === "number" && up <= (line.cap?.() ?? Infinity) ? up : undefined;
        };
        const done = [];
        for (const [id, count] of Object.entries(mix)) {
            const entry = pages.find((p) => p.id === id);
            if (!entry) throw new Error(`No page ${id} any more: change MIX.`);
            // A character's own page: the first two characters, a line or more each.
            for (const who of entry.who ? [0, 1] : [0]) {
                st.state.who = who;
                const page = await st.showPage(entry);
                let left = entry.who ? Math.ceil(count / 2) : count;
                for (const line of page?.lines ?? []) {
                    if (!left) break;
                    const to = locked(line.node) ? undefined : next(line);
                    if (to === undefined || to === line.now()) continue;
                    const why = await st.set([line], to);
                    if (line.now() !== to) continue;
                    done.push({ line: line.key, kind: line.kind, from: line.base, to, why });
                    left--;
                }
            }
        }
        const changes = Object.fromEntries(Object.entries((await import("/draft.js")).draftChanges()).map(([path, { to }]) => [path, to]));
        return { done, changes, sent: Object.keys(st.fieldsToWrite()) };
    }, mix);
/*
 * Makes the oldest backup look like one from before every pack and up to 500 of the paid gems, as a new one on top of the
 * list. Restoring it must still end on the save as it was: what was bought stays. Gives how much it took out.
 */
const beforePurchases = (s) =>
    s.page.evaluate(async () => {
        const { readBackups, keepBackup } = await import("/backups.js");
        const { save } = (await readBackups((await import("/store.js")).save.uid)).at(-1);
        const { fields } = save;
        const number = (raw) => Number(Object.values(raw)[0]);
        const received = JSON.parse(fields.BundlesReceived.stringValue);
        const packs = Object.keys(received).filter((code) => Number(received[code]) === 1);
        for (const code of packs) received[code] = 0;
        fields.BundlesReceived.stringValue = JSON.stringify(received);
        const gems = Math.max(0, Math.min(500, Math.floor(number(fields.GemsOwned)), number(fields.ServerGemsReceived))) || 0;
        for (const key of ["GemsOwned", "ServerGemsReceived"]) fields[key] = { doubleValue: number(fields[key]) - gems };
        await keepBackup({ ...save, savedAt: "2026-01-01T00:00:00.000001Z" });
        return { packs: packs.length, gems };
    });
/* The editor has read the account's save. */
const saveRead = (s) => s.page.waitForFunction(async () => Boolean((await import("/store.js")).save), null, { timeout: 60000 });
/* Saves through the save screen, as a player does. Gives what the screen said. */
async function saveScreen(s) {
    await s.page.evaluate(() => (location.hash = "#/save"));
    await s.page.locator("button:visible", { hasText: "It's closed, save" }).click();
    await s.page.waitForFunction(() => !["Saving", "Close Idleon first"].includes(document.querySelector("#screen h1")?.textContent), null, { timeout: 60000 });
    return (await s.page.locator("#screen").innerText()).replace(/\s+/g, " ");
}
const at = (fields, path) => {
    const [key, ...way] = path.split(/[.[\]]+/).filter(Boolean);
    return way.reduce((value, step) => value?.[step], fields[key] && decode(fields[key]));
};
// A number the save keeps as text is the same number; a record or list is only the same record.
const plain = (v) => v !== undefined && typeof v !== "object";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b) || (plain(a) && plain(b) && String(a) === String(b));
// The server gives a map's fields back in its own order.
const inOrder = (value) =>
    JSON.stringify(value, (key, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

/* ---------- The run ---------- */
// It writes a real save with the editor as it is on disk: never with changes to it that aren't committed.
const dirty = spawnSync("git", ["status", "--porcelain", "--", "public"], { cwd: new URL("../..", import.meta.url), encoding: "utf8" });
if (dirty.status !== 0 || dirty.stdout.trim()) throw new Error("public/ has changes that aren't committed (or git failed). Commit or drop them first.");
const id = await claim();
const rig = RIGS[id];
const configFile = rig.dir + "/config.custom.js";
// The rig's own config waits here while the run changes it; a run stopped half way leaves it for the next to put back.
const kept = rig.dir + "/config.custom.roundtrip-kept.js";
let injector;
let game;
let s;
try {
    if (fs.existsSync(kept)) fs.renameSync(kept, configFile);
    const config = fs.readFileSync(configFile, "utf8");
    fs.writeFileSync(kept, config);
    log("rig", id, "claimed");
    const login = await loginOf(rig.profile);
    log("account ok:", login.names.length, "characters");
    report.rig = id;

    // 1. The editor writes the mix.
    s = await start({ realLogin: login.refresh, names: login.names });
    await saveRead(s);
    await s.wait(2000);
    const before = (await readCloud(login)).fields;
    const mix = await edit(s, MIX);
    log("editor changed", mix.done.length, "lines,", Object.keys(mix.changes).length, "places in", mix.sent.join(" "));
    report.steps.push({ step: "edit", lines: mix.done });
    const said = await saveScreen(s);
    log("save screen:", said.slice(0, 80));
    if (!said.startsWith("Saved")) throw new Error("The editor didn't save: " + said);
    const written = (await readCloud(login)).fields;
    const mask = Object.keys(written).filter((key) => JSON.stringify(written[key]) !== JSON.stringify(before[key]));
    const { problems, noted } = checkWrite({ before, after: written, mask, sent: mix.sent, paths: Object.keys(mix.changes), onPurpose: true });
    problems.forEach((text) => problem("editor's save: " + text));
    noted.forEach((text) => log("typed past a limit:", text));
    for (const [path, to] of Object.entries(mix.changes)) if (!same(at(written, path), to)) problem(`editor's save: ${path} is ${JSON.stringify(at(written, path))}, wrote ${JSON.stringify(to)}`);

    // 2. The game, with the injector, on that account. No startup cheats: nothing else may change the save.
    fs.writeFileSync(configFile, config.replace(/exports\.startupCheats = \[[^\]]*\];/, "exports.startupCheats = [];").replace(/exports\.cheatConfig = \{[\s\S]*?\n\};/, "exports.cheatConfig = {};"));
    const out = fs.openSync(rig.dir + "/run-editor-roundtrip.log", "w");
    injector = spawn(process.execPath, ["src/main.js"], { cwd: rig.dir, stdio: ["pipe", out, out] });
    for (let i = 0; i < 90 && !/^(Ready|.*Cheats ready!)/m.test(fs.readFileSync(rig.dir + "/run-editor-roundtrip.log", "utf8")); i++) await wait(2000);
    log("injector ready");
    game = await chromium.connectOverCDP(`http://127.0.0.1:${rig.cdp}`);
    const play = game.contexts().flatMap((context) => context.pages()).find((p) => p.url().includes("legendsofidleon.com"));
    const scene = () => play.evaluate(() => { try { return window.__idleon_cheats__["com.stencyl.Engine"].engine.scene.name; } catch { return null; } });
    for (let i = 0; i < 90 && (await scene()) !== "PlayerSelect"; i++) await wait(2000);
    await wait(6000);
    const press = async ([across, down]) => {
        const box = await play.evaluate(() => {
            const [canvas] = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height);
            const { x, y, width, height } = canvas.getBoundingClientRect();
            return { x, y, width, height };
        });
        await play.mouse.click(box.x + across * box.width, box.y + down * box.height);
    };
    for (let tries = 0; tries < 3 && (await scene()) === "PlayerSelect"; tries++) {
        await press(CHARACTER);
        await wait(2000);
        await press(PLAY);
        for (let i = 0; i < 15 && (await scene()) === "PlayerSelect"; i++) await wait(2000);
    }
    if ((await scene()) === "PlayerSelect") {
        await play.screenshot({ path: "roundtrip-select.png" });
        throw new Error("Couldn't enter a character; see roundtrip-select.png");
    }
    log("in game:", await scene());
    await wait(5000);
    // What the game holds now, for the places the editor wrote, before it saves.
    const check = await play.evaluate(() => window.checkSave());
    report.steps.push({ step: "checkSave", total: check.total, problems: check.problems, gameVersion: check.gameVersion });
    // A character in the cauldron levels its bubble for as long as the game runs: what the game loaded with.
    const bubbles = await play.evaluate(() => JSON.parse(JSON.stringify(window.__idleon_cheats__["com.stencyl.Engine"].engine.gameAttributes.h.CauldronInfo.slice(0, 4))));
    log("checkSave:", check.total, "problems", check.problems.slice(0, 5).map((p) => p.path + " " + p.what).join("; "));

    // 3. The game's own save keeps every edit.
    const savedAt = (await readCloud(login)).updateTime;
    let cloud;
    for (let i = 0; i < GAME_SAVE_MINUTES * 4; i++) {
        await wait(15000);
        cloud = await readCloud(login);
        if (cloud.updateTime !== savedAt) break;
    }
    if (cloud.updateTime === savedAt) throw new Error(`The game didn't save within ${GAME_SAVE_MINUTES} minutes.`);
    log("the game saved");
    const stayed = [];
    for (const [path, to] of Object.entries(mix.changes)) {
        const now = at(cloud.fields, path);
        if (same(now, to)) stayed.push(path);
        // Playing uses items (the Refinery takes Pocket Sand from the chest): an amount lower, but not gone, is play.
        else if (/^(ChestQuantity|ItemQTY_\d+)\[\d+\]$/.test(path) && now > 0 && now < to) {
            stayed.push(path);
            log(`the game used some: ${path} is ${now}, the editor wrote ${to}`);
        } else if (/^CauldronInfo\[[0-3]\]/.test(path) && at({ CauldronInfo: { stringValue: JSON.stringify(bubbles) } }, path) >= to && now > to) {
            stayed.push(path);
            log(`the game went on from it: ${path} was ${at({ CauldronInfo: { stringValue: JSON.stringify(bubbles) } }, path)} in the game, is ${now}, the editor wrote ${to}`);
        } else problem(`after the game's save: ${path} is ${JSON.stringify(now)?.slice(0, 80)}, the editor wrote ${JSON.stringify(to)?.slice(0, 80)}`);
    }
    report.steps.push({ step: "game save", kept: stayed.length, of: Object.keys(mix.changes).length });
    checkLengths(cloud.fields, Object.keys(cloud.fields)).forEach((text) => problem("after the game's save, item lists: " + text));
    for (const i of [26, 68]) if (decode(cloud.fields.OptLacc)[i] !== decode(before.OptLacc)[i]) problem(`OptLacc[${i}] is ${decode(cloud.fields.OptLacc)[i]} after playing`);

    // 4. The game closes; the editor puts the backup from before back, made to look older than the account's purchases.
    const cdp = await game.newBrowserCDPSession();
    await cdp.send("Browser.close").catch(() => {});
    game = undefined;
    await wait(5000);
    await s.page.reload();
    await saveRead(s);
    await s.wait(2000);
    const bought = await beforePurchases(s);
    log("backup without", bought.packs, "packs and", bought.gems, "paid gems");
    await s.page.evaluate(() => (location.hash = "#/backups"));
    await s.wait(1500);
    await s.page.locator("#screen button", { hasText: "Restore" }).first().click();
    await s.wait(1500);
    const line = (await s.page.locator("#screen").innerText()).match(/Kept: [^.]*\./)?.[0] ?? "";
    log("list of changes:", line || "no line on what was kept");
    if ((bought.packs || bought.gems) && !line) problem("the list of changes doesn't say what was kept");
    const restored = await saveScreen(s);
    log("restore save screen:", restored.slice(0, 80));
    if (!restored.startsWith("Saved")) throw new Error("The restore didn't save: " + restored);
    const back = (await readCloud(login)).fields;
    let same_ = 0;
    for (const path of Object.keys(mix.changes)) {
        if (same(at(back, path), at(before, path))) same_++;
        else problem(`after restoring: ${path} is ${JSON.stringify(at(back, path))?.slice(0, 80)}, was ${JSON.stringify(at(before, path))?.slice(0, 80)}`);
    }
    // The whole save, not only the places edited: every key the editor writes is the backup's again.
    const ola = (fields) => decode(fields.OptLacc).map((value, i) => ([26, 241].includes(i) ? null : value));
    const differ = Object.keys(before).filter((key) =>
        key === "OptLacc" ? !same(ola(back), ola(before)) : !neverWritten(key) && inOrder(back[key] && decode(back[key])) !== inOrder(decode(before[key])),
    );
    if (differ.length) problem(`after restoring, ${differ.length} keys differ from the backup: ${differ.slice(0, 12).join(" ")}`);
    checkLengths(back, Object.keys(back)).forEach((text) => problem("after restoring, item lists: " + text));
    report.steps.push({ step: "restore", bought, line, back: same_, of: Object.keys(mix.changes).length, keysDiffer: differ });
    log("restore put back", same_, "of", Object.keys(mix.changes).length, "places");
} catch (error) {
    problem("stopped: " + error.message);
} finally {
    // Each step may fail after a Ctrl+C (it reaches the browsers too); the lock and the config are put back regardless.
    if (game) await game.newBrowserCDPSession().then((cdp) => cdp.send("Browser.close")).catch(() => {});
    if (injector) {
        injector.stdin.on("error", () => {});
        injector.stdin.end();
        await pause(3000);
        injector.kill();
    }
    if (s) await s.end().catch(() => {});
    if (fs.existsSync(kept)) fs.renameSync(kept, configFile);
    fs.rmSync(rig.dir + "/rig.lock", { force: true });
    fs.writeFileSync(`roundtrip-${id}.json`, JSON.stringify(report, null, 1));
    log(report.problems.length ? `${report.problems.length} problems` : "round trip ok");
    process.exitCode = report.problems.length ? 1 : 0;
}
