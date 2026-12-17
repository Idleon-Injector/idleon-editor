// What the screens read and change. The injector's pages run inside the editor: each of their rows and switches joins
// here as a "line", with the value it shows now and the value the save holds, and a change goes through the page's own
// writing code into the draft (draft.js).
import {
    draftChanges,
    fieldsToWrite,
    isShared,
    openDraft,
    pathsOf,
    putBackPaths,
    withoutChanges,
} from "./draft.js";
import { pages } from "./pages.js";

/** @typedef {{kind: "number"|"switch", title: () => string, sub: () => string, now: () => *, write: (value: *) => Promise,
 *   cap: () => number|null, words?: string[], extras?: Node[], base?: *, key?: string, page?: string}} Line */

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
export const state = { world: pages[0].where, ...read("view", {}) };
export const keep = () => keepAs("view", state);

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
const draftKey = () => `draft-${save.uid}`;
const keepDraft = () => keepAs(draftKey(), { changes: draftChanges(), marks });

/** Takes a save just read and puts the player's waiting changes on top of it. Resolves once their pages are ready. */
export async function openSave(next) {
    const kept = save?.uid === next.uid ? { changes: draftChanges(), marks } : undefined;
    save = next;
    const { changes, marks: oldMarks } = kept ?? read(draftKey(), { changes: {}, marks: {} });
    openDraft(next, changes);
    marks = oldMarks;
    mounted.forEach((page) => page.el.remove());
    mounted.clear();
    open = undefined;
    for (const id of new Set(Object.values(marks).map((mark) => mark.page))) await mount(id);
    if (!Object.keys(draftChanges()).length) marks = {};
    keepDraft();
    changed();
}
/** The changes are in the save now. */
export async function openSaved(next) {
    openDraft(save);
    marks = {};
    await openSave(next);
}
export { fieldsToWrite };
export const hasChanges = () => Object.keys(draftChanges()).length > 0;

/* ---------- The pages ---------- */
const mounted = new Map(); // id -> { id, el, loads, updates, lines, error }
let mounting;
let open;
const lineOfNode = new WeakMap();

/** A part of a page says how it redraws. Called by the parts while their page is built. */
export const whenChanged = (update) => mounting?.updates.push(update);
export const joinLoad = (load) => mounting?.loads.push(load);
export const addLine = (node, line) => {
    lineOfNode.set(node, line);
    return Object.assign(line, { node });
};
export const lineOf = (node) => lineOfNode.get(node);

// VanJS passes a change on to what depends on it a moment later, twice removed at most.
const settled = async () => {
    for (let i = 0; i < 3; i++) await new Promise((done) => setTimeout(done));
};

/* One thing at a time: a page reads and writes the draft in many small steps, and two at once would mix. */
let last = Promise.resolve();
const inTurn = (task) => {
    const next = last.then(task, task);
    last = next.catch(() => {});
    return next;
};

const loadPage = async (page) => {
    mounting = page;
    try {
        for (const load of page.loads) await load.again();
        await settled();
        page.error = page.loads.map((load) => load.error()).find(Boolean);
    } finally {
        mounting = undefined;
    }
};
/* Every line gets a key that stays the same from visit to visit: its page and its words. */
function nameLines(page) {
    page.lines = [];
    const seen = new Map();
    const add = (line, name) => {
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        Object.assign(line, { page: page.id, key: `${page.id}|${name}${count > 1 ? `|${count}` : ""}` });
        page.lines.push(line);
    };
    for (const node of page.el.querySelectorAll("*")) {
        const line = lineOf(node);
        if (!line) continue;
        const name = `${line.title()}|${line.sub()}`;
        add(line, name);
        for (const extra of line.extras ?? []) {
            const own = lineOf(extra);
            if (own) add(Object.assign(own, { row: line }), `${name}|${own.words[0]}`);
        }
    }
}
const mount = (id) =>
    inTurn(async () => {
        if (mounted.has(id)) return mounted.get(id);
        const entry = pages.find((page) => page.id === id);
        if (!entry) return undefined;
        const { component } = (await import(entry.file)).default;
        const page = { id, loads: [], updates: [], lines: [], error: undefined };
        // First as the save has it, so every line knows what it was; then with the changes on top.
        await withoutChanges(async () => {
            mounting = page;
            page.el = component();
            page.el.hidden = true;
            document.getElementById("pages").append(page.el);
            for (const load of page.loads) await load.first();
            await settled();
        });
        page.error = page.loads.map((load) => load.error()).find(Boolean);
        nameLines(page);
        for (const line of page.lines) line.base = line.now();
        await loadPage(page);
        mounted.set(id, page);
        return page;
    });
/** Shows a page, or none. */
export async function showPage(id) {
    const page = id ? await mount(id) : undefined;
    mounted.forEach((other) => (other.el.hidden = other !== page));
    open = page;
    updatePage(page);
    return page;
}
export const openLines = () => open?.lines ?? [];
export const allLines = () => [...mounted.values()].flatMap((page) => page.lines);
export const mountAll = async () => {
    for (const { id } of pages) await mount(id);
};

/* ---------- Reading and changing lines ---------- */
export const now = (line) => line.now();
export const base = (line) => line.base;
export const isChanged = (line) => line.now() !== line.base;
export const changedLines = () => allLines().filter(isChanged);
export const countOn = (id) => changedLines().filter((line) => line.page === id).length;
export const bulkOf = (line) => marks[line.key]?.bulk;
/** Changes no line shows, so the list of changes can still name them. */
export const loosePaths = () => {
    const shown = new Set(changedLines().flatMap((line) => marks[line.key]?.paths ?? []));
    return Object.keys(draftChanges()).filter((path) => !shown.has(path));
};
export const dropPaths = (paths) =>
    inTurn(async () => {
        putBackPaths(paths);
        await finish();
    });

async function finish() {
    for (const page of mounted.values()) await loadPage(page);
    for (const key of Object.keys(marks)) if (!allLines().some((line) => line.key === key && isChanged(line))) delete marks[key];
    keepDraft();
    changed();
}

/**
 * Gives each line a value (`to`, or a function of the line). `bulk` ({ id, title, sub }) names the one press that set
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
            try {
                wrote.push([line, await pathsOf(() => line.write(value))]);
            } catch (error) {
                refused ??= error.message;
            }
        }
        if (wrote.some(([line]) => line.kind === "switch")) await settled();
        for (const [line, paths] of wrote) {
            const all = [...new Set([...(marks[line.key]?.paths ?? []), ...paths])];
            if (isChanged(line)) marks[line.key] = { page: line.page, paths: all, bulk };
            else {
                putBackPaths(all.filter((path) => !isShared(path)));
                delete marks[line.key];
                wentBack = true;
            }
        }
        if (wentBack) return finish().then(() => refused);
        keepDraft();
        changed();
        return refused;
    });
export const takeBack = (lines) => set(lines, base);
export const copyChanges = (lines) => lines.map((line) => [line, now(line), bulkOf(line)]);
export async function putBack(copies) {
    const bulks = new Map(copies.map(([line, , bulk]) => [bulk?.id, bulk]));
    const values = new Map(copies.map(([line, value]) => [line, value]));
    for (const [id, bulk] of bulks) {
        const lines = copies.filter(([, , other]) => other?.id === id).map(([line]) => line);
        await set(lines, (line) => values.get(line), bulk);
    }
}

/* ---------- A page's own buttons ---------- */
const running = new Set();
/** The pages' writing code hands its work here, so a press knows when all of it is done. */
export const track = (work) => {
    const done = Promise.resolve(work)
        .catch(() => {})
        .finally(() => running.delete(done));
    running.add(done);
};
/** Runs a page's button. The lines it changed become one entry on the list of changes. */
export const press = (bulk, task) =>
    inTurn(async () => {
        const page = open;
        const before = new Map(page.lines.map((line) => [line, line.now()]));
        const paths = await pathsOf(async () => {
            task();
            await settled();
            while (running.size) await Promise.all(running);
            await settled();
        });
        for (const line of page.lines) {
            if (line.now() === before.get(line)) continue;
            if (isChanged(line)) marks[line.key] = { page: page.id, paths: [...new Set([...(marks[line.key]?.paths ?? []), ...paths])], bulk };
            else delete marks[line.key];
        }
        keepDraft();
        changed();
    });
