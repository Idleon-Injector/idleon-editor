// What the player changed but hasn't saved yet: values by their place in the save ("StampLv[0][3]"), over the save as it
// was read. The pages ask by the game's own path ("StampLevel[0][3]"); save-map.js says where that lives. Nothing here
// talks to a server; `fieldsToWrite` gives what to send.
import { BOUGHT, GROWS, LETTERS, NEVER, OTHER_CHARACTER, PLACES } from "./save-map.js";

const steps = (path) =>
    String(path)
        .split(/[.[\]]+/)
        .filter(Boolean);
const place = (key, way) => key + way.map((step) => `[${step}]`).join("");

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
/** The other way round. A list inside something becomes the game's numbered map, as the server takes no list in a list. */
function rawOf(value, inside = true) {
    if (typeof value === "number")
        return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    if (typeof value === "string") return { stringValue: value };
    if (typeof value === "boolean") return { booleanValue: value };
    if (Array.isArray(value) && !inside) return { arrayValue: { values: value.map((entry) => rawOf(entry)) } };
    if (Array.isArray(value))
        return { mapValue: { fields: { ...value.map((entry) => rawOf(entry)), length: rawOf(value.length) } } };
    if (value && typeof value === "object")
        return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, rawOf(entry)])) } };
    throw new Error("The editor can't save this kind of value yet.");
}
/** `raw` with `value` at `way`; everything beside it stays exactly as the game wrote it. */
function patched(raw, [step, ...rest], value) {
    if (step === undefined) return rawOf(value, !raw?.arrayValue);
    if (raw.arrayValue) {
        const values = [...raw.arrayValue.values];
        values[step] = patched(values[step], rest, value);
        return { arrayValue: { values } };
    }
    const { fields } = raw.mapValue;
    return { mapValue: { fields: { ...fields, [step]: patched(fields[step], rest, value) } } };
}
const isJson = (raw) => /^\s*[[{]/.test(raw?.stringValue ?? "");
const at = (data, way) => way.reduce((value, step) => value?.[step], data);
function put(data, way, value) {
    if (!way.length) return value;
    way.slice(0, -1).reduce((holder, step) => holder[step], data)[way.at(-1)] = value;
    return data;
}

/* ---------- Same or not ---------- */
/* A list of names (which stamps are exalted) is a set to the game, and so is a text of letters: order says nothing. */
const isNames = (value) => Array.isArray(value) && value.every((entry) => typeof entry === "string");
const sorted = (value, sets) => {
    if (sets && isNames(value)) return [...value].sort();
    if (Array.isArray(value)) return value.map((entry) => sorted(entry, sets));
    if (value && typeof value === "object")
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key], sets)]));
    return value;
};
/** The game reads "3" and 3 as one number, so the two are the same value. */
export const same = (a, b, sets = true) =>
    a !== null && typeof a === "object" ? JSON.stringify(sorted(a, sets)) === JSON.stringify(sorted(b, sets)) : String(a) === String(b);
const sameAt = (path, a, b) => (LETTERS.has(path) ? same([...String(a)], [...String(b)]) : same(a, b));

/* ---------- The draft ---------- */
let save;
let originals = {}; // key -> the value as it was read
let current = {}; // key -> the value with the changes in it
let changes = {}; // place -> { from, to }
let touched;
let asSaved = false;
let who = 0;
let sawCharacter = false;

function original(key) {
    if (!(key in originals)) {
        const raw = save.fields[key];
        originals[key] = isJson(raw) ? JSON.parse(raw.stringValue) : plain(raw);
    }
    return originals[key];
}
function withChanges(key) {
    if (!(key in current)) {
        current[key] = structuredClone(original(key));
        for (const [path, { to }] of Object.entries(changes)) {
            const [other, ...way] = steps(path);
            if (other === key) current[key] = put(current[key], way, structuredClone(to));
        }
    }
    return current[key];
}
const valueOf = (key) => (asSaved ? original(key) : withChanges(key));

/** The game's path as its steps, and whose values it means. */
function resolve(path) {
    let [root, ...way] = steps(path).filter((step) => step !== "h" && step !== "gga");
    let character = who;
    if (root === "PlayerDATABASE") {
        const [name, field, ...rest] = way;
        character = save.names.indexOf(name);
        if (character < 0) throw new Error(`There is no character named ${name}.`);
        [root, ...way] = [...(OTHER_CHARACTER[field] ?? field ?? "").split("."), ...rest];
    }
    return { all: [root, ...way], character };
}
const keyOf = (key, character) => {
    if (!key.endsWith("#")) return key;
    sawCharacter = true;
    return key.replace("#", `_${character}`);
};
/** Where a path lives in the save: the key and the steps in it. Undefined for one the save splits over several keys. */
function find({ all, character }) {
    for (let length = all.length; length; length--) {
        const entry = PLACES.get(all.slice(0, length).join("."));
        if (entry) return { key: keyOf(entry[0], character), way: [...entry.slice(1), ...all.slice(length)] };
    }
    return undefined;
}

// The most the save can take where the game has no max: more ends as Infinity in it. The pages refuse it as it is typed
// (accountShared.js GODS_LIMIT and ORION_LIMIT, 1-orion.js, 2-meals.js); a draft kept from before they did may hold it.
const MOST = [
    [/^Divinity\[25\]$/, 1000],
    [/^OptLacc\[258\]$/, 300],
    [/^OptLacc\[(25[4-7]|259|26[0-24])\]$/, 1e15],
    [/^Meals\[0\]\[\d+\]$/, 300],
];
/**
 * Starts over on a save just read. Changes kept from before go on top of it; the ones it already holds drop out. Gives
 * the places of the ones it had to leave out: they could cost gems the player paid for, or are over what the save can take.
 */
export function openDraft(read, kept = {}) {
    const left = [];
    save = read;
    originals = {};
    current = {};
    changes = {};
    for (let [path, { from, to, raw, paid }] of Object.entries(kept)) {
        const [key, ...way] = steps(path);
        // A restored key, over a save that may have got a pack since it was put in.
        if (key in save.fields && (raw || path === "BundlesReceived")) ({ to, raw } = overNow(key, raw ?? { stringValue: JSON.stringify(to) }));
        const now = at(original(key), way);
        if (path === "GemsOwned") {
            // Kept by an editor that didn't note the paid gems yet: a restored balance, or a typed one the save's has
            // moved away from, may hide a purchase. The save's own stays.
            if (!(paid >= 0) && (raw || !same(now, from))) {
                if (!same(now, to)) left.push(path);
                continue;
            }
            const gems = paidSince(paid);
            if (gems) to = Number(to) + gems;
            if (gems && raw) raw = rawOf(to);
            paid = paidGems(save.fields);
        }
        const holder = at(original(key), way.slice(0, -1));
        // Its place is gone: the game rebuilt that part since.
        if (now === undefined && !(from === undefined && holder && typeof holder === "object")) continue;
        // One the save holds above it already may still come down.
        if (!raw && MOST.some(([place, most]) => place.test(path) && Number(to) > most) && !(Number(to) < Number(now))) {
            left.push(path);
            continue;
        }
        // What was added to and taken off a list of names, not the whole list: the game may have changed it since.
        const merge = (was, wanted, held) =>
            [...new Set([...held, ...wanted.filter((name) => !was.includes(name))])].filter(
                (name) => wanted.includes(name) || !was.includes(name),
            );
        let next = to;
        if (LETTERS.has(path)) next = merge([...String(from)], [...String(to)], [...String(now)]).join("");
        // A restored key (it has its raw value) goes back whole, in its order.
        else if (!raw && isNames(now) && isNames(from) && isNames(to)) next = merge(from, to, now);
        if (!(raw ? same(now, next, false) : sameAt(path, now, next))) changes[path] = { from: now, to: next, ...(raw && { raw }), ...(paid >= 0 && { paid }) };
    }
    return left;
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
/** Runs `task` as the game would with that character in play. Resolves to whether it asked for anything of theirs. */
export async function asCharacter(character, task) {
    const before = [who, sawCharacter];
    [who, sawCharacter] = [character, false];
    try {
        await task();
        return sawCharacter;
    } finally {
        [who, sawCharacter] = before;
    }
}
export const nameInPlay = () => {
    sawCharacter = true;
    return save.names[who];
};
export const names = () => save.names;
/** The account's pets, by number: their level (1 is the second, better bonus). Kept by the server, not the save. */
export const pets = () => save.pets ?? {};

/** Said when a page needs a part the save doesn't have: it is from before that part, or never opened since. */
export const NOT_YET = "Not in your save yet. Open Idleon once, then try again.";
let gap = false;
/** Whether something read since the last time asked wasn't in the save. */
export const readGap = () => [gap, (gap = false)][0];
export function readValue(path) {
    const asked = resolve(path);
    const place = find(asked);
    let value = place && structuredClone(at(valueOf(place.key), place.way));
    // The parts of it the save keeps under other keys.
    const prefix = `${asked.all.join(".")}.`;
    for (const [part, [key, ...way]] of PLACES) {
        if (!part.startsWith(prefix)) continue;
        const inside = steps(part.slice(prefix.length));
        value ??= [];
        let holder = value;
        for (const step of inside.slice(0, -1)) holder = holder[step] ??= /^\d+$/.test(step) ? [] : {};
        const held = structuredClone(at(valueOf(keyOf(key, asked.character)), way));
        if (held !== undefined) holder[inside.at(-1)] = held;
    }
    gap ||= value === undefined;
    if (value === undefined && !place) throw new Error(`The editor doesn't know "${path}" yet.`);
    return value;
}
export function writeValue(path, value) {
    const { key, way } = find(resolve(path)) ?? {};
    if (!key) throw new Error(`The editor doesn't know "${path}" yet.`);
    path = place(key, way);
    if (NEVER.has(path)) throw new Error("The editor never changes this value.");
    const from = at(original(key), way);
    const holder = at(withChanges(key), way.slice(0, -1));
    const isNew = from === undefined || from === null;
    // Nothing where the save has nothing is no change (a bag added here, then taken off again).
    if (isNew && value === undefined) return drop(path);
    // A new name in one of the game's records is fine (a first card of a monster). A longer list isn't: that came with a
    // later game version than the one that saved it. Except the chest, which the game itself makes longer.
    const grows = GROWS.has(key) && way.length === 1 && Array.isArray(holder) && Number(way[0]) === holder.length;
    if (isNew && !grows && (!way.length || !holder || typeof holder !== "object" || Array.isArray(holder)))
        throw new Error(
            /_\d+$/.test(key)
                ? `Not in your save yet. Play ${save.names[Number(key.split("_").pop())]} once, then try again.`
                : NOT_YET,
        );
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("That isn't a number.");
    if (typeof from === "string" && typeof value === "number") value = String(value);
    if (!isNew && (typeof from === "object") !== (typeof value === "object"))
        throw new Error("This value has another form in your save.");
    if (Array.isArray(from) && !isNames(from) && !isJson(save.fields[key]) && value.length !== from.length)
        throw new Error("This list has another length in your save.");
    // A whole list only when it's a list of names (hats on the rack): a name more or less, never a list of values.
    if (!way.length && typeof value === "object" && !(isNames(from) && isNames(value)))
        throw new Error("The editor never replaces a whole list.");
    touched?.add(path);
    if (!isNew && sameAt(path, from, value)) return drop(path);
    // With a balance: how many paid gems the save had by then, so later ones go on top of it (openDraft).
    changes[path] = { from, to: structuredClone(value), ...(path === "GemsOwned" && paidGems(save.fields) >= 0 && { paid: paidGems(save.fields) }) };
    current[key] = put(withChanges(key), way, structuredClone(value));
}
function drop(path) {
    if (!(path in changes)) return;
    delete changes[path];
    delete current[steps(path)[0]];
}
/** Notes every place written while `task` runs. */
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
export const putBackPaths = (paths) => paths.forEach(drop);
/** A raw value with the raw `leaf` put at `way`. */
function withLeaf(raw, [step, ...rest], leaf) {
    if (step === undefined) return leaf;
    if (raw.arrayValue) {
        const values = [...raw.arrayValue.values];
        values[step] = withLeaf(values[step], rest, leaf);
        return { arrayValue: { values } };
    }
    const { fields } = raw.mapValue;
    return { mapValue: { fields: { ...fields, [step]: withLeaf(fields[step], rest, leaf) } } };
}
const rawAt = (raw, way) => way.reduce((at, step) => at?.arrayValue?.values[step] ?? at?.mapValue?.fields[step], raw);
/** How many paid gems a save has been given. */
const paidGems = (fields) => Number(plain(fields.ServerGemsReceived));
const paidSince = (paid) => Math.max(0, paidGems(save.fields) - paid) || 0;
/** What the save got since an older one (`had`, from restore): the packs' codes, bought or only unlocked, and the paid gems. */
export const gotSince = ({ packs, paid }) => ({
    packs: Object.entries(save.fields.BundlesReceived ? original("BundlesReceived") : {}).flatMap(([code, n]) => (Number(n) === 1 && !packs.includes(code) ? [code] : [])),
    gems: paidSince(paid),
});
/**
 * An older save's `raw` value of a whole key, with what never goes back taken from the save as it is now: the game's own
 * marks, the counts of real purchases, and the packs received. The game gives a pack its server marked as bought again
 * when the save doesn't have it as received (N.js, SERVER_ITEM_BUNDLE), so that list only ever adds up. That keeps packs
 * that were only unlocked too: a pack without the server's mark is very likely one, but that every purchase, also an old
 * one, has a mark isn't proven, and taking a bought pack away can't be made good.
 */
function overNow(key, raw) {
    const now = save.fields[key];
    // A list the game made longer since keeps its new places.
    if (key === "OptLacc" && now.arrayValue && raw.arrayValue)
        raw = { arrayValue: { values: [...raw.arrayValue.values, ...now.arrayValue.values.slice(raw.arrayValue.values.length)] } };
    for (const path of [...NEVER, ...BOUGHT]) {
        const [own, ...way] = steps(path);
        const leaf = own === key ? rawAt(now, way) : undefined;
        if (leaf !== undefined && rawAt(raw, way) !== undefined) raw = withLeaf(raw, way, leaf);
    }
    let to = valueIn(raw);
    if (key === "BundlesReceived") {
        const packs = Object.entries(original(key)).filter(([code, n]) => Number(n) > Number(to[code] ?? 0));
        to = { ...to, ...Object.fromEntries(packs) };
        raw = isJson(now) ? { stringValue: JSON.stringify(to) } : rawOf(to);
    }
    return { to, raw: isJson(now) ? undefined : raw };
}
/**
 * A backup's values over the save: each key as the backup has it, except what is never written (`never(key)`) and what
 * only ever goes forward (overNow). The gem balance is the backup's and the gems paid for since. Changes made before to
 * those keys give way to it. Gives the `keys` it changed, the `parts` it left out because they don't fit the save, and
 * what the backup `had` of packs and paid gems, for gotSince.
 */
export function restore(fields, never) {
    const keys = [];
    const parts = [];
    const received = fields.BundlesReceived ? (valueIn(fields.BundlesReceived) ?? {}) : {};
    const had = { packs: Object.entries(received).flatMap(([code, n]) => (Number(n) === 1 ? [code] : [])), paid: paidGems(fields) };
    for (const [key, backup] of Object.entries(fields)) {
        if (never(key)) continue;
        const json = isJson(save.fields[key]);
        const kind = (raw) => Object.keys(raw)[0]?.replace(/^(integer|double)Value$/, "number");
        if (!(key in save.fields) || !backup || typeof backup !== "object" || json !== isJson(backup) || kind(backup) !== kind(save.fields[key]) || (key === "GemsOwned" && !(had.paid >= 0))) {
            parts.push(key);
            continue;
        }
        let { to, raw } = overNow(key, backup);
        if (key === "GemsOwned" && paidSince(had.paid)) raw = rawOf((to += paidSince(had.paid)));
        for (const path of Object.keys(changes)) if (steps(path)[0] === key) delete changes[path];
        delete current[key];
        // By place, also a list of names: the chest's names go back with its amounts, slot by slot.
        if (same(to, original(key), false)) continue;
        changes[key] = { from: original(key), to, ...(raw && { raw }), ...(key === "GemsOwned" && { paid: paidGems(save.fields) }) };
        keys.push(key);
    }
    return { keys, parts, had };
}
/** Gives a way back to the draft as it is now: a change of many values that fails part way puts them all back. */
export function snapshot() {
    const before = { ...changes };
    return () => {
        changes = before;
        current = {};
    };
}
/** One value that holds many rows' changes (a list of names, a text of letters), so one row alone can't put it back. */
export const isShared = (path) => {
    const [key, ...way] = steps(path);
    return LETTERS.has(path) || Array.isArray(at(original(key), way));
};

/* ---------- What the game punishes ---------- */
// One second into a map the game flags an account over these (research/02-save.md): other players stop seeing it and
// it can't join a guild. The editor allows them and says so under the value.
const DEV_ITEMS = new Set(["EquipmentCape1", "Trophy4", "TestObj5", "TestObj16", "EquipmentWeapons2"]);
const LIMITS = [
    [/^Lv0_\d+\[0\]$/, (value) => Number(value) > 2999, "Over 2,999 the game shadowbans the account."],
    [/^GemsOwned$/, (value) => Number(value) > 1e6, "Over 1,000,000 gems the game shadowbans the account."],
    [/^PVStatList_\d+\[[0-3]\]$/, (value) => Number(value) > 1e9, "Over 1,000,000,000 the game shadowbans the account."],
    [/^EquipOrder_\d+\[0\]\[\d+\]$/, (value) => DEV_ITEMS.has(value), "Wearing this, the game shadowbans the account."],
];
/** The game's shadowban line for `value` at a place in the save ("Lv0_0[0]"), or undefined. */
export const banNote = (path, value) => LIMITS.find(([place, over]) => place.test(path) && over(value))?.[2];

/** Whether the game's server marked a pack (bun_a) as really bought: a key of its own beside the save's. */
export const boughtPack = (code) => /^b[aiou]n_\w$/.test(code) && Number(plain(save?.fields[code])) === 1;

/* ---------- Broken values ---------- */
// The injector's save check (saveCopy.js checkSave), on the keys about to be written. Item amounts are whole numbers.
const AMOUNTS = /^(ItemQTY_\d+|ChestQuantity|EquipQTY_\d+)$/;
// Lists the game keeps gaps in: Holes[9] holds its later slots empty until their features open.
const GAPS = new Set(["Holes"]);
// Lists longer than what the game keeps in them, by place, with the length that counts: the 4 liquids.
const USED = new Map([["CauldronInfo[6]", 4]]);
const valueIn = (raw) => (isJson(raw) ? JSON.parse(raw.stringValue) : plain(raw));
/** Each broken place in one key's value, with what a player is told about it. */
function problemsIn(key, value) {
    const found = new Map();
    const add = (path, words) => found.has(path) || found.set(path, words);
    const walk = (node, path) => {
        if (typeof node === "number") {
            if (!Number.isFinite(node)) add(path, "A value isn't a number.");
            else if (AMOUNTS.test(key) && !Number.isInteger(node)) add(path, "An item amount has a fraction.");
            return;
        }
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
            // An empty place in a list of numbers, or an empty row in a list of rows.
            const filled = node.filter((entry) => entry !== null && entry !== undefined);
            const numbers = filled.every((entry) => typeof entry === "number");
            if (filled.length < node.length && filled.length && (Array.isArray(filled[0]) || !GAPS.has(key)) && (numbers || filled.every(Array.isArray)))
                node.slice(0, USED.get(path)).forEach((entry, i) => entry ?? add(`${path}[${i}]`, "A list has an empty place."));
        }
        for (const [step, entry] of Object.entries(node)) walk(entry, `${path}[${step}]`);
    };
    walk(value, key);
    // Shapes that broke saves before.
    if (key === "FarmPlot" && Array.isArray(value) && value.length > 36) add(key, "Farming has more than 36 plots.");
    if (key === "FarmCrop" && Array.isArray(value)) add(key, "Farming's crops are in the wrong form.");
    if (key === "CauldronInfo" && Array.isArray(value?.[4]))
        value[4].forEach((level, i) => level > 13 && add(`${key}[4][${i}]`, "A vial is above level 13."));
    return found;
}
/** What is broken in `changed` ({ key: raw value }) that wasn't in the save's own `fields` already, or undefined. */
export function brokenIn(fields, changed) {
    for (const [key, raw] of Object.entries(changed)) {
        const before = fields[key] ? problemsIn(key, valueIn(fields[key])) : new Map();
        for (const [path, words] of problemsIn(key, valueIn(raw))) if (!before.has(path)) return words;
    }
    return undefined;
}

/** The save's keys that change, each whole and in the format the game wrote it. */
export function fieldsToWrite() {
    const fields = {};
    for (const [path, { to }] of Object.entries(changes)) {
        const [key, ...way] = steps(path);
        if (isJson(save.fields[key])) fields[key] ??= { stringValue: JSON.stringify(withChanges(key)) };
        else fields[key] = changes[path].raw ?? patched(fields[key] ?? save.fields[key], way, to);
    }
    return fields;
}
