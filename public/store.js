// What the screens read and change. The injector's pages run inside the editor: each of their rows, switches and picks
// joins here as a "line", with the value it shows now and the value the save holds, and a change goes through the page's
// own writing code into the draft (draft.js).
import {
    asCharacter,
    banNote,
    draftChanges,
    fieldsToWrite,
    gotSince,
    isShared,
    openDraft,
    pathsOf,
    putBackPaths,
    readGap,
    restore,
    withoutChanges,
} from "./draft.js";
import packGifts from "./game/packs.js";
import { neverWritten } from "./idleon.js";
import { pages } from "./pages.js";

/** @typedef {{kind: "number"|"switch"|"pick", title: () => string, sub: () => string, now: () => *,
 *   write: (value: *) => Promise, cap: () => number|null, words?: string[], steps?: () => {value: *, label: string}[],
 *   big?: boolean, float?: boolean, min?: () => number, extras?: Node[], setAll?: string|true, base?: *, key?: string,
 *   page?: string}} Line */

/* ---------- What is kept on the phone ---------- */
const read = (key, otherwise) => {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? otherwise;
    } catch {
        return otherwise;
    }
};
const keepAs = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* private mode: the visit still works, it just isn't kept */
    }
};
/* `who` is the character a page shows; `everyone` gives a number to all of them. */
export const state = { world: pages[0].where, who: 0, ...read("view", {}), everyone: false };
export const keep = () => keepAs("view", { world: state.world, who: state.who });

/* ---------- Telling the screens ---------- */
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
/** Every page tells its own parts to redraw; only the page on screen has to. */
export const changed = () => {
    updatePage(open);
    listeners.forEach((fn) => fn());
};
const updatePage = (page) => page?.updates.forEach((update) => update());

/* ---------- The account ---------- */
export let save;
let marks = {}; // line key -> { page, paths, bulk }: what a changed line wrote, and the one press that changed many
let others = {}; // what a page's button changed that no line shows: id -> { page, title, sub, paths }
const draftKey = () => `draft-${save.uid}`;
const keepDraft = () => keepAs(draftKey(), { changes: draftChanges(), marks, others });

/** What the last save read made of a waiting change, for the list of changes to say: "" for nothing. */
export let notice = "";
/** Takes a save just read and puts the player's waiting changes on top of it. Resolves once their pages are ready. */
export async function openSave(next) {
    const kept = save?.uid === next.uid ? { changes: draftChanges(), marks, others } : read(draftKeyOf(next), {});
    save = next;
    const left = openDraft(next, kept.changes);
    marks = kept.marks ?? {};
    others = kept.others ?? {};
    const high = left.filter((path) => path !== "GemsOwned").length;
    notice = [
        high < left.length && "Your waiting gem number was left out, so no bought gems get lost.",
        high && `${high} number${high === 1 ? "" : "s"} left out: too high for your save.`,
    ].filter(Boolean).join(" ");
    if (!(state.who < next.names.length)) state.who = 0;
    mounted.forEach((page) => page.el.remove());
    mounted.clear();
    open = undefined;
    for (const id of new Set(Object.values(marks).map((mark) => mark.page))) await mount(id);
    if (!Object.keys(draftChanges()).length) [marks, others] = [{}, {}];
    tidyMarks();
    keepDraft();
    changed();
}
const draftKeyOf = (next) => `draft-${next.uid}`;
/** The changes are in the save now. */
export async function openSaved(next) {
    openDraft(save);
    [marks, others] = [{}, {}];
    await openSave(next);
}
export { fieldsToWrite };
export const hasChanges = () => Object.keys(draftChanges()).length > 0;

/* ---------- The pages ---------- */
/* A page with a character's own values runs once per character, as "w1.statues#3". */
const mounted = new Map(); // id -> { id, entry, who, el, loads, updates, lines, buttons, error, stale }
let mounting;
let open;
const lineOfNode = new WeakMap();
const entryOf = (id) => pages.find((page) => page.id === id.split("#")[0]);
export const pageId = (entry, who = state.who) => (entry.who ? `${entry.id}#${who}` : entry.id);

/** A part of a page says how it redraws. Called by the parts while their page is built. */
export const whenChanged = (update) => mounting?.updates.push(update);
/** Runs `make` while its parts say how they redraw; gives what it made, those, and the lines' nodes it made. What it reads
 *  and its buttons are the page's, also when it is made after the page. */
export function capture(make) {
    const outer = mounting;
    const own = { updates: [], loads: [], buttons: [], nodes: [] };
    mounting = own;
    try {
        return [make(), own.updates, own.nodes];
    } finally {
        mounting = outer;
        const page = outer ?? open;
        page?.loads.push(...own.loads);
        page?.buttons.push(...own.buttons);
    }
}
export const joinLoad = (load) => mounting?.loads.push(load);
export const joinButton = (button) => mounting?.buttons.push(button);
export const addLine = (node, line) => {
    lineOfNode.set(node, line);
    mounting?.nodes?.push(node);
    return Object.assign(line, { node });
};
export const lineOf = (node) => lineOfNode.get(node);
/** The lines inside a row: its values, switches and picks. */
export const linesIn = (node) =>
    node.itsLines ? node.itsLines() : [node, ...node.querySelectorAll("*")].map(lineOf).flatMap((line) => (line ? [line, ...(line.extras ?? []).map(lineOf).filter(Boolean)] : []));

// VanJS passes a change on to what depends on it a moment later, twice removed at most.
const settled = async () => {
    for (let i = 0; i < 3; i++) await new Promise((done) => setTimeout(done));
};

/** After a press that may only have changed what the page looks at. */
export const redrawSoon = () => settled().then(changed);

/* One thing at a time: a page reads and writes the draft in many small steps, and two at once would mix. */
let last = Promise.resolve();
const inTurn = (task) => {
    const next = last.then(task, task);
    last = next.catch(() => {});
    return next;
};

const loadPage = async (page) => {
    mounting = page;
    page.stale = false;
    readGap();
    try {
        await asCharacter(page.who, async () => {
            for (const load of page.loads) await load.again();
            await settled();
            // Parts that draw from what was read (a list's rows) draw now, so their lines get names.
            updatePage(page);
        });
        page.error = page.loads.map((load) => load.error()).find(Boolean);
    } finally {
        mounting = undefined;
    }
    // Rows a list only shows now (a first card) have no name yet.
    nameLines(page);
};
/* Every line gets a key that stays the same from visit to visit: its page and its words. */
function nameLines(page) {
    page.lines = [];
    const seen = new Map();
    const add = (line, name) => {
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        Object.assign(line, { page: page.id, key: `${page.id}|${name}${count > 1 ? `|${count}` : ""}` });
        // Rows a page makes again (another item in the slot) keep what the save holds.
        if (!("base" in line)) line.base = page.bases.has(line.key) ? page.bases.get(line.key) : line.now();
        page.bases.set(line.key, line.base);
        page.lines.push(line);
    };
    for (const node of page.el.querySelectorAll("*")) {
        const line = lineOf(node);
        if (!line) continue;
        const name = `${line.title()}|${line.sub()}`;
        add(line, line.kind === "switch" ? `${name}|${line.words[0]}` : name);
        for (const extra of line.extras ?? []) {
            const own = lineOf(extra);
            if (own) add(Object.assign(own, { row: line }), `${name}|${own.words?.[0] ?? own.sub()}`);
        }
    }
}
const mount = (id) =>
    inTurn(async () => {
        if (mounted.has(id)) return mounted.get(id);
        const entry = entryOf(id);
        const who = Number(id.split("#")[1] ?? state.who);
        if (!entry || who >= save.names.length) return undefined;
        const { component } = (await import(entry.file)).default;
        const page = { id, entry, who, bases: new Map(), loads: [], updates: [], lines: [], buttons: [], error: undefined };
        // First as the save has it, so every line knows what it was; then with the changes on top.
        page.asksWho = await asCharacter(who, () =>
            withoutChanges(async () => {
                mounting = page;
                try {
                    page.el = component();
                    page.el.hidden = true;
                    document.getElementById("pages").append(page.el);
                    for (const load of page.loads) await load.first();
                    await settled();
                    updatePage(page);
                } finally {
                    mounting = undefined;
                }
            }),
        );
        nameLines(page);
        // With nothing changed yet, the save as it is is what it shows: no second read.
        if (Object.keys(draftChanges()).length) await loadPage(page);
        mounted.set(id, page);
        return page;
    });
/** Shows a page, or none. With `everyone`, the same page of each character is ready beside it. */
export async function showPage(entry) {
    let page;
    if (entry) {
        const id = pageId(entry);
        if (entry.who && state.everyone) for (let who = 0; who < save.names.length; who++) await mount(pageId(entry, who));
        page = await mount(id);
        if (page?.stale) await inTurn(() => loadPage(page));
    }
    mounted.forEach((other) => (other.el.hidden = other !== page));
    open = page;
    updatePage(page);
    return page;
}
export const openPage = () => open;
export const openLines = () => open?.lines ?? [];
export const mountedPages = () => [...mounted.values()];
export const allLines = () => mountedPages().flatMap((page) => page.lines);
export const mountOne = (entry) => mount(pageId(entry));
/** What another page changed is read again before the list of changes shows. */
export const readAgain = () =>
    inTurn(async () => {
        for (const page of mounted.values()) if (page.stale && hasMark(page)) await loadPage(page);
    });
const hasMark = (page) => Object.values(marks).some((mark) => mark.page === page.id);

/** The same line for each character, while a number goes to everyone; else just the line. */
export function everyoneOf(line) {
    const page = mounted.get(line.page);
    if (!state.everyone || !page?.entry.who || page !== open) return [line];
    const name = line.key.slice(page.id.length);
    return save.names.map((_, who) => {
        const other = mounted.get(pageId(page.entry, who));
        return other?.lines.find((each) => each.key === other.id + name);
    }).filter(Boolean);
}

/* ---------- Reading and changing lines ---------- */
export const now = (line) => line.now();
export const base = (line) => line.base;
export const isChanged = (line) => line.now() !== line.base;
/* A value two pages show counts once, on the page it was changed on. */
export const changedLines = () => allLines().filter((line) => marks[line.key] && isChanged(line));
export const countOn = (entry) =>
    changedLines().filter((line) => line.page.split("#")[0] === entry.id).length +
    changedOthers().filter((other) => other.page.split("#")[0] === entry.id).length;
export const countFor = (entry, who) => changedLines().filter((line) => line.page === pageId(entry, who)).length;
export const bulkOf = (line) => marks[line.key]?.bulk;
/** The game's shadowban line while a value the line wrote is over the game's limit (draft.js banNote). */
export const banNoteOf = (line) =>
    (marks[line.key]?.paths ?? []).map((path) => banNote(path, draftChanges()[path]?.to)).find(Boolean);
const inDraft = (paths) => paths.some((path) => path in draftChanges());
export const changedOthers = () => Object.entries(others).filter(([, other]) => inDraft(other.paths)).map(([id, other]) => ({ id, ...other, note: other.page === "backups" ? backupNote(other) : undefined }));
/** Changes nothing above shows, so the list of changes can still name them. */
export const loosePaths = () => {
    const shown = new Set([...changedLines().flatMap((line) => marks[line.key].paths), ...changedOthers().flatMap((other) => other.paths)]);
    return Object.keys(draftChanges()).filter((path) => !shown.has(path));
};
export const dropPaths = (paths) =>
    inTurn(async () => {
        putBackPaths(paths);
        await finish();
    });

/* After something went back to what the save holds: the pages that show changes read again, the rest when they open. */
async function finish() {
    for (const page of mounted.values()) {
        if (page === open || hasMark(page)) await loadPage(page);
        else page.stale = true;
    }
    tidyMarks();
    keepDraft();
    changed();
}
function tidyMarks() {
    const lines = new Map(allLines().map((line) => [line.key, line]));
    for (const key of Object.keys(marks)) if (!lines.has(key) || !isChanged(lines.get(key))) delete marks[key];
    for (const [id, other] of Object.entries(others)) if (!inDraft(other.paths)) delete others[id];
}
/* A line holds what it wrote. What another line wrote before it, at the same place, is this line's now. */
function markLine(line, paths, bulk) {
    const own = new Set([...(marks[line.key]?.paths ?? []), ...paths]);
    for (const [key, mark] of Object.entries(marks)) {
        if (key === line.key || mark.page === line.page) continue;
        mark.paths = mark.paths.filter((path) => isShared(path) || !paths.includes(path));
        if (!mark.paths.length) delete marks[key];
    }
    marks[line.key] = { page: line.page, paths: [...own], bulk };
}
const staleOthers = (but) => mounted.forEach((page) => (page.stale ||= !but.has(page.id)));
const whoOf = (line) => mounted.get(line.page)?.who ?? state.who;

/* ---------- Waiting for a page's own writing code ---------- */
const running = new Set();
let failure;
/** The pages' writing code hands its work here, so a press knows when all of it is done, and why it failed. */
export const track = (work) => {
    const done = Promise.resolve(work)
        .catch((error) => (failure ??= error))
        .finally(() => running.delete(done));
    running.add(done);
    return done;
};
/** Why the page's code refused a change, said by a part that has no one to throw it to. */
export const fail = (error) => (failure ??= error);
/** Runs something of a page that gives no promise, until all it started is done. Throws what went wrong in it. */
export async function untilDone(start) {
    failure = undefined;
    start();
    do {
        await settled();
        await Promise.all(running);
    } while (running.size);
    await settled();
    const wrong = failure;
    failure = undefined;
    if (wrong) throw wrong;
}

// "Built here now. Refresh.": another change moved it under the page. There is no Refresh here, so the page reads again.
const REFRESH = / Refresh\.$/;

/**
 * Gives each line a value (`to`, or a function of the line). `bulk` ({ id, one, many }) names the one press that set
 * many. Back at what the save holds, everything the line wrote goes back with it (a stamp's max level).
 * Resolves to why the page refused, or undefined.
 */
export const set = (lines, to, bulk) =>
    inTurn(async () => {
        let refused;
        let wentBack = false;
        const wrote = [];
        for (const line of lines) {
            const value = typeof to === "function" ? to(line) : to;
            if (value === line.now()) continue;
            // Back to what the save holds: what the line wrote goes back as it was, without the page's code (which may
            // refuse the old value, like a spice's -1 for not found). Not where another line wrote the same place too.
            const own = marks[line.key]?.paths;
            const others = new Set(Object.entries(marks).flatMap(([key, mark]) => (key === line.key ? [] : mark.paths)));
            if (value === line.base && own?.length && own.every((path) => !others.has(path))) {
                putBackPaths(own);
                delete marks[line.key];
                wentBack = true;
                continue;
            }
            try {
                let paths;
                await asCharacter(whoOf(line), async () => (paths = await pathsOf(() => line.write(value))));
                wrote.push([line, paths]);
            } catch (error) {
                refused ??= error.message;
            }
        }
        if (wrote.some(([line]) => line.kind !== "number")) await settled();
        for (const [line, paths] of wrote) {
            const all = [...new Set([...(marks[line.key]?.paths ?? []), ...paths])];
            const back = (typeof to === "function" ? to(line) : to) === line.base;
            // It only changed what the page shows (a pick of which slot to look at), not the save.
            if (!all.length) line.base = line.now();
            // Back to what the save holds goes back exactly, even where the page rounds what it writes (85.4 fish).
            else if (isChanged(line) && !back) markLine(line, paths, bulk);
            else {
                // What another line wrote there too stays its change (a level's EXP, set by itself).
                delete marks[line.key];
                const theirs = new Set(Object.values(marks).flatMap((mark) => mark.paths));
                putBackPaths(all.filter((path) => !isShared(path) && !theirs.has(path)));
                wentBack = true;
            }
        }
        staleOthers(new Set(wrote.map(([line]) => line.page)));
        if (wentBack || REFRESH.test(refused)) return finish().then(() => refused?.replace(REFRESH, ""));
        keepDraft();
        changed();
        return refused;
    });
export const takeBack = (lines) => set(lines, base);
/**
 * Puts a backup (from this phone or a file) in as changes: one entry on the list of changes, saved like any other.
 * Resolves to how many of the save's keys it changes, and the player's line on what it left out ("" for nothing).
 */
export const restoreBackup = (backup, title) =>
    inTurn(async () => {
        if (backup?.save?.uid !== save.uid || !backup.save.fields || typeof backup.save.fields !== "object")
            throw new Error("This backup is from another account.");
        const { keys: paths, parts, had } = restore(backup.save.fields, neverWritten);
        const kept = { had, parts: parts.length, paths };
        const note = backupNote(kept);
        // What was changed before in those parts gave way to the backup.
        for (const [key, mark] of Object.entries(marks)) if (!mark.paths.some((path) => path in draftChanges())) delete marks[key];
        if (paths.length) others[`backup-${backup.at}`] = { page: "backups", title, sub: plural(paths.length), ...kept };
        staleOthers(new Set());
        await finish();
        return { count: paths.length, note };
    });
/*
 * The player's line on what a restore keeps and leaves out, from the save as it is now: it also counts what was bought
 * while the restore waits. A pack's one-time gifts go when the restore puts back where they are, as the backup is from
 * before them. A restore that waits since before the editor noted what the backup had gets a line that is true in any case.
 */
const backupNote = ({ had, parts, paths }) => {
    const limit = paths.map((path) => banNote(path, draftChanges()[path]?.to)).find(Boolean);
    if (!had) return ["Kept: all packs, newer ones without their gifts.", limit].filter(Boolean).join(" ");
    const touches = (keys) => paths.some((path) => keys.test(path));
    const [items, options] = [touches(/^(Inventory|Item|Equip|Chest)/), touches(/^OptLacc$/)];
    const { packs, gems } = gotSince(had);
    const gifts = packs.some((code) => (items && packGifts[code]?.gives.length) || (options && packGifts[code]?.adds.length));
    const stays = [gems && "bought gems", packs.length && `packs bought or unlocked since${gifts ? ", without their gifts" : ""}`].filter(Boolean);
    return [stays.length && `Kept: ${stays.join(", ")}.`, parts && `Left out: ${parts} part${parts === 1 ? "" : "s"}.`, limit].filter(Boolean).join(" ");
};
const plural = (n) => `${n} part${n === 1 ? "" : "s"} of the save`;
export const copyChanges = (lines) => lines.map((line) => [line, now(line), bulkOf(line)]);
export async function putBack(copies) {
    const bulks = new Map(copies.map(([line, , bulk]) => [bulk?.id, bulk]));
    const values = new Map(copies.map(([line, value]) => [line, value]));
    for (const [id, bulk] of bulks) {
        const lines = copies.filter(([, , other]) => other?.id === id).map(([line]) => line);
        await set(lines, (line) => values.get(line), bulk);
    }
}

/**
 * Runs a page's button. The lines it changed become one entry on the list of changes; what it changed that no line shows
 * goes there by `other`'s words ({ title, sub }). Resolves to why the page refused, or undefined.
 */
export const press = (button, { bulk, other }, task) =>
    inTurn(async () => {
        let refused;
        const at = open.buttons.indexOf(button);
        // With everyone picked, the same button on each character's page.
        const pressed = state.everyone && open.entry.who && at >= 0
            ? mountedPages().filter((page) => page.entry === open.entry).map((page) => [page, page.buttons[at]])
            : [[open, button]];
        for (const [page, its] of pressed) {
            if (!its || (its !== button && its.disabled)) continue;
            const before = new Map(page.lines.map((line) => [line, line.now()]));
            let paths = [];
            await asCharacter(page.who, async () => {
                paths = await pathsOf(() => untilDone(() => (its === button ? task : its.task)()).catch((error) => (refused ??= error.message)));
            });
            nameLines(page);
            const moved = page.lines.filter((line) => before.has(line) && line.now() !== before.get(line));
            for (const line of moved) {
                if (isChanged(line)) markLine(line, paths, bulk);
                else delete marks[line.key];
            }
            if (!moved.length && inDraft(paths)) {
                const id = `${page.id}|${other.title}|${other.sub}`;
                others[id] = { page: page.id, ...other, paths: [...new Set([...(others[id]?.paths ?? []), ...paths])] };
            }
        }
        staleOthers(new Set(pressed.map(([page]) => page.id)));
        if (REFRESH.test(refused)) return finish().then(() => refused.replace(REFRESH, ""));
        tidyMarks();
        keepDraft();
        changed();
        return refused;
    });
