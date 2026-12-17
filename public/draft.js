// What the player changed but hasn't saved yet: values by the game's own path ("StampLevel[0][3]"), over the save as
// it was read. Nothing here talks to a server; `fieldsToWrite` gives what to send.

/* The game's name for a list, and the key it has in the save. `json`: the save keeps it as JSON text. A list joins
   once a page that uses it was checked. */
const ROOTS = {
    StampLevel: { key: "StampLv" },
    StampLevelMAX: { key: "StampLvM" },
    Compass: { key: "Compass", json: true },
    OptionsListAccount: { key: "OptLacc" },
};
/* Account options that mark or lock an account: the game's flag state, and the newest version that loaded the save. */
const NEVER = new Set(["OptionsListAccount.26", "OptionsListAccount.241"]);

const steps = (path) =>
    String(path)
        .replace(/^gga\./, "")
        .split(/[.[\]]+/)
        .filter(Boolean);
const rootOf = (path) => steps(path)[0];

/* ---------- The save's own value format ---------- */
const isList = (fields) => "length" in fields && Object.keys(fields).every((key) => key === "length" || /^\d+$/.test(key));
/** A raw value of the save as plain data. The game keeps a list inside a list as { 0: …, 1: …, length }. */
export function plain(raw) {
    if (!raw) return undefined;
    if ("integerValue" in raw) return Number(raw.integerValue);
    if ("doubleValue" in raw) return Number(raw.doubleValue);
    if ("arrayValue" in raw) return (raw.arrayValue.values ?? []).map(plain);
    if ("mapValue" in raw) {
        const fields = raw.mapValue.fields ?? {};
        if (!isList(fields)) return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, plain(value)]));
        return Array.from({ length: plain(fields.length) }, (_, i) => plain(fields[i]));
    }
    return "nullValue" in raw ? null : Object.values(raw)[0];
}
function rawOf(value) {
    if (typeof value === "number")
        return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    if (typeof value === "string") return { stringValue: value };
    if (typeof value === "boolean") return { booleanValue: value };
    throw new Error("The editor can't save this kind of value yet.");
}
/** `raw` with `value` at `way`; everything beside it stays exactly as the game wrote it. */
function patched(raw, [step, ...rest], value) {
    if (step === undefined) return rawOf(value);
    if (raw.arrayValue) {
        const values = [...raw.arrayValue.values];
        values[step] = patched(values[step], rest, value);
        return { arrayValue: { values } };
    }
    const { fields } = raw.mapValue;
    return { mapValue: { fields: { ...fields, [step]: patched(fields[step], rest, value) } } };
}
function put(data, way, value) {
    const last = way.at(-1);
    const holder = way.slice(0, -1).reduce((at, step) => at[step], data);
    holder[last] = structuredClone(value);
}
const at = (data, way) => way.reduce((value, step) => value?.[step], data);

/* ---------- Same or not ---------- */
/* A list of names (which stamps are exalted) is a set to the game: its order says nothing. */
const isNames = (value) => Array.isArray(value) && value.every((entry) => typeof entry === "string");
const sorted = (value) => {
    if (isNames(value)) return [...value].sort();
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === "object")
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
    return value;
};
/** The game reads "3" and 3 as one number, so the two are the same value. */
export const same = (a, b) =>
    a !== null && typeof a === "object" ? JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)) : String(a) === String(b);

/* ---------- The draft ---------- */
let save;
let originals = {};
let changes = {}; // path -> { from, to }
let touched;
let asSaved = false;

function original(root) {
    const entry = ROOTS[root];
    if (!entry) throw new Error(`The editor doesn't know "${root}" yet.`);
    if (!(root in originals)) {
        const raw = save.fields[entry.key];
        originals[root] = entry.json && raw ? JSON.parse(raw.stringValue) : plain(raw);
    }
    return originals[root];
}
const clean = (path) => {
    const [root, ...way] = steps(path);
    return root + way.map((step) => `[${step}]`).join("");
};

/** Starts over on a save just read. Changes kept from before go on top of it; the ones it already holds drop out. */
export function openDraft(read, kept = {}) {
    save = read;
    originals = {};
    changes = {};
    for (const [path, { from, to }] of Object.entries(kept)) {
        const now = at(original(rootOf(path)), steps(path).slice(1));
        if (now === undefined) continue;
        // What was added to and taken off a list of names, not the whole list: the game may have changed it since.
        const next = isNames(now) && isNames(from) && isNames(to)
            ? [...new Set([...now, ...to.filter((name) => !from.includes(name))])].filter(
                  (name) => to.includes(name) || !from.includes(name),
              )
            : to;
        if (!same(now, next)) changes[path] = { from: now, to: next };
    }
}
export const draftChanges = () => changes;

/** Reads a value as the save holds it, without the changes, while `task` runs. */
export async function withoutChanges(task) {
    asSaved = true;
    try {
        return await task();
    } finally {
        asSaved = false;
    }
}
export function readValue(path) {
    const [root, ...way] = steps(path);
    const data = structuredClone(original(root));
    if (!asSaved)
        for (const [changed, { to }] of Object.entries(changes)) {
            const [other, ...where] = steps(changed);
            if (other === root) put(data, where, to);
        }
    return at(data, way);
}
export function writeValue(path, value) {
    path = clean(path);
    const [root, ...way] = steps(path);
    if (NEVER.has(steps(path).join(".")) || !way.length) throw new Error("The editor never changes this value.");
    const from = at(original(root), way);
    // A key the save doesn't have came with a later game version than the one that saved it.
    if (from === undefined || from === null) throw new Error("Not in your save yet. Open the newest Idleon once, then try again.");
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("That isn't a number.");
    if (typeof from === "string" && typeof value === "number") value = String(value);
    if ((typeof from === "object") !== (typeof value === "object")) throw new Error("This value has another form in your save.");
    if (typeof from === "object" && !(ROOTS[root].json && Array.isArray(value))) throw new Error("The editor can't save this kind of value yet.");
    touched?.add(path);
    if (same(from, value)) delete changes[path];
    else changes[path] = { from, to: structuredClone(value) };
}
/** Notes every path written while `task` runs. */
export async function pathsOf(task) {
    const before = touched;
    touched = new Set();
    try {
        await task();
        return [...touched];
    } finally {
        touched = before;
    }
}
export const putBackPaths = (paths) => paths.forEach((path) => delete changes[path]);
/** A list of names holds many rows' changes, so one row alone can't put it back. */
export const isShared = (path) => isNames(at(original(rootOf(path)), steps(path).slice(1)));

/** The save's keys that change, each whole and in the format the game wrote it. */
export function fieldsToWrite() {
    const fields = {};
    for (const root of new Set(Object.keys(changes).map(rootOf))) {
        const { key, json } = ROOTS[root];
        if (json) {
            fields[key] = { stringValue: JSON.stringify(readValue(root)) };
            continue;
        }
        fields[key] = Object.entries(changes)
            .filter(([path]) => rootOf(path) === root)
            .reduce((raw, [path, { to }]) => patched(raw, steps(path).slice(1), to), save.fields[key]);
    }
    return fields;
}
