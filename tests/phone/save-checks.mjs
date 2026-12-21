// Checks on what one save wrote: the injector's save check (checkSave in its src/cheats/core/saveCopy.js), the game's
// cheat-flag limits, the keys and places written, item lists that go together, and value types. All on the save's own
// raw fields (Firestore's form), so they run in Node on what the fake server got.
import { plain } from "../../public/draft.js";
import { neverWritten } from "../../public/idleon.js";

const isJson = (raw) => /^\s*[[{]/.test(raw?.stringValue ?? "");
/** A raw field as plain data: a text that holds JSON is read as that JSON. */
export const decode = (raw) => (isJson(raw) ? JSON.parse(raw.stringValue) : plain(raw));
const kindOf = (raw) => (isJson(raw) ? "json" : Object.keys(raw ?? {})[0]?.replace(/^(integer|double)Value$/, "number"));
const place = (key, way) => key + way.map((step) => `[${step}]`).join("");

/* ---------- The injector's checkSave, on save keys instead of the game's names ---------- */
// Item amounts are whole numbers (its AMOUNT_KEYS: ItemQuantity, ChestQuantity, EquipmentQuantity).
const AMOUNTS = /^(ItemQTY_\d+|ChestQuantity|EquipQTY_\d+)$/;
// Lists the game keeps gaps in (its GAPS_BY_DESIGN).
const GAPS = new Set(["Holes"]);
/** The problems checkSave would name in these keys ({ key: plain value }), each as "path what". */
export function checkSave(values) {
    const problems = [];
    const add = (keys, what) => problems.push(`${place(keys[0], keys.slice(1))} ${what}`);
    const walk = (node, keys, amount, gaps) => {
        if (typeof node === "number") {
            if (Number.isNaN(node)) add(keys, "is NaN");
            else if (!Number.isFinite(node)) add(keys, `is ${node}`);
            else if (amount && !Number.isInteger(node)) add(keys, "has a fraction");
            return;
        }
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
            const filled = node.filter((value) => value !== null && value !== undefined);
            if (
                filled.length < node.length &&
                filled.length &&
                (Array.isArray(filled[0]) || !gaps) &&
                (filled.every((value) => typeof value === "number") || filled.every(Array.isArray))
            )
                node.forEach((value, i) => (value === null || value === undefined) && add([...keys, i], "is empty"));
            node.forEach((value, i) => walk(value, [...keys, i], amount, gaps));
            return;
        }
        for (const key of Object.keys(node)) walk(node[key], [...keys, key], amount, gaps);
    };
    for (const [key, value] of Object.entries(values)) {
        walk(value, [key], AMOUNTS.test(key), GAPS.has(key));
        if (key === "FarmPlot" && Array.isArray(value) && value.length > 36) add([key], `has ${value.length} rows`);
        if (key === "FarmCrop" && Array.isArray(value)) add([key], "is a list");
        if (key === "CauldronInfo" && Array.isArray(value?.[4]))
            value[4].forEach((level, i) => level > 13 && add([key, 4, i], `is ${level}, vials go up to 13`));
    }
    return problems;
}

/* ---------- The game's cheat flag ---------- */
// Where the game sets OptionsListAccount[26] one second after entering a map (N.js v146, _event_ after
// "RateAgain": runLater(1E3, ...)). It checks the character in play, so every character's keys count here.
// Two more flags come from jumps while playing (7: over 2 levels a second; 8: gems up 200+ inside the gem shop with
// under 1499 paid gems) and can't come from a save alone.
// ponytail: copied from the game; launch-safety adds the same table to the editor, import it from there once both land.
const DEV_ITEMS = ["EquipmentCape1", "Trophy4", "TestObj5", "TestObj16", "EquipmentWeapons2"];
export const LIMITS = [
    { name: "class level above 2,999", key: /^Lv0_\d+$/, over: (v) => v?.[0] > 2999 },
    { name: "gems above 1,000,000", key: /^GemsOwned$/, over: (v) => v > 1e6 },
    { name: "STR/AGI/WIS/LUK above 1e9", key: /^PVStatList_\d+$/, over: (v) => [0, 1, 2, 3].some((i) => v?.[i] > 1e9) },
    { name: "a dev item worn", key: /^EquipOrder_\d+$/, over: (v) => DEV_ITEMS.some((item) => Object.values(v?.[0] ?? {}).includes(item)) },
];
/** The limits a key's value crossed in this save: [{ key, name }]. */
export const crossed = (key, before, after) =>
    LIMITS.filter((limit) => limit.key.test(key) && !limit.over(before) && limit.over(after)).map(({ name }) => ({ key, name }));

/* ---------- Item lists that go together ---------- */
// Each place's list and its amounts are one length, and the save notes that length beside them.
const groupsOf = (key) => {
    const n = key.match(/_(-?\d+)$/)?.[1];
    if (/^(InventoryOrder|ItemQTY|IMm|IMmLENGTH)_/.test(key)) return [["inventory " + n, [`InventoryOrder_${n}`, `ItemQTY_${n}`], `IMmLENGTH_${n}`, `IMm_${n}`]];
    if (/^(ChestOrder|ChestQuantity|CMm|CMmLENGTH)$/.test(key)) return [["chest", ["ChestOrder", "ChestQuantity"], "CMmLENGTH", "CMm"]];
    if (/^(EquipOrder|EquipQTY|EMm[01]|EMmLENGTH[01])_/.test(key))
        return [0, 1].map((row) => [`equipment ${n} row ${row}`, [`EquipOrder_${n}`, `EquipQTY_${n}`].map((k) => [k, row]), `EMmLENGTH${row}_${n}`, `EMm${row}_${n}`]);
    return [];
};
const lengthOf = (fields, at) => {
    const [key, row] = Array.isArray(at) ? at : [at];
    const value = fields[key] && decode(fields[key]);
    const list = row === undefined ? value : value?.[row];
    return Array.isArray(list) ? list.length : list && typeof list === "object" ? Object.keys(list).length : undefined;
};
/** Where an item list, its amounts, its noted length and its item stats no longer fit together. */
export function checkLengths(fields, keys) {
    const problems = [];
    const seen = new Set();
    for (const [name, lists, noted, stats] of keys.flatMap(groupsOf)) {
        if (seen.has(name) || !(noted in fields)) continue;
        seen.add(name);
        const lengths = lists.map((at) => lengthOf(fields, at));
        const length = Number(decode(fields[noted]));
        if (lengths.some((n) => n !== length)) problems.push(`${name}: lengths ${lengths.join("/")}, ${noted} ${length}`);
        const beyond = Object.keys((fields[stats] && decode(fields[stats])) ?? {}).filter((slot) => Number(slot) >= length);
        if (beyond.length) problems.push(`${name}: ${stats} has slots ${beyond.slice(0, 5).join(",")} past ${length}`);
    }
    return problems;
}

/* ---------- What one save wrote ---------- */
/** Every place two plain values differ: [path steps, before, after]. A list's own length counts as a place. */
const isNames = (value) => Array.isArray(value) && value.every((entry) => typeof entry === "string");
function differences(a, b, way = [], out = []) {
    if (a !== null && b !== null && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
        // A list of names (which stamps are exalted) is a set to the game and may change length; other lists only grow
        // (the chest, a place at a time), and each new place must be named like any other.
        if (Array.isArray(a) && b.length < a.length && !(isNames(a) && isNames(b))) out.push([[...way, "length"], a.length, b.length]);
        for (const step of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[step], b[step], [...way, step], out);
    } else if (!(a === b || (Number.isNaN(a) && Number.isNaN(b)))) out.push([way, a, b]);
    return out;
}
const under = (path, paths) => paths.some((own) => path === own || path.startsWith(own + "["));
// Never written by the editor: the cheat flag, the newest game version that loaded the save, the "caught cheating" mark.
const WATCHED = [26, 241, 68];

/**
 * The problems in one save: `before` and `after` are the fake server's fields, `mask` the keys it was sent, `sent` the
 * keys the editor said it would write, `paths` the draft's changed places. `onPurpose`: the test typed these values,
 * so a crossed limit is only noted. Gives { problems: string[], noted: string[] }.
 */
export function checkWrite({ before, after, mask, sent, paths, onPurpose }) {
    const problems = [];
    const noted = [];
    const timer = "CloudsaveTimer";
    const extra = mask.filter((key) => key !== timer && !sent.includes(key));
    const missing = sent.filter((key) => !mask.includes(key));
    if (extra.length || missing.length) problems.push(`keys: sent ${extra.join(",")} it didn't name, left out ${missing.join(",")}`);
    for (const key of mask) if (key !== timer && neverWritten(key)) problems.push(`wrote never-written key ${key}`);
    if (!mask.includes(timer)) problems.push("no save number sent");
    else if (decode(after[timer]) - Math.round(decode(before[timer])) !== 604800) problems.push("save number not raised by a week");
    const ola = [before.OptLacc, after.OptLacc].map((raw) => raw && decode(raw));
    for (const i of WATCHED) if (ola[0]?.[i] !== ola[1]?.[i]) problems.push(`OptLacc[${i}] changed ${ola[0]?.[i]} -> ${ola[1]?.[i]}`);
    const newValues = {};
    const oldValues = {};
    for (const key of mask) {
        if (key === timer) continue;
        if (kindOf(before[key]) !== kindOf(after[key])) {
            problems.push(`${key} changed form ${kindOf(before[key])} -> ${kindOf(after[key])}`);
            continue;
        }
        const [was, now] = [decode(before[key]), decode(after[key])];
        [oldValues[key], newValues[key]] = [was, now];
        for (const [way, from, to] of differences(was, now)) {
            const path = place(key, way);
            const shown = (value) => JSON.stringify(value)?.slice(0, 80);
            if (way.at(-1) === "length" && typeof from === "number") problems.push(`${place(key, way.slice(0, -1))} changed length ${from} -> ${to}`);
            else if (!under(path, paths)) problems.push(`${path} changed but no change named it (${shown(from)} -> ${shown(to)})`);
            else if (to !== undefined && from !== undefined && from !== null && typeof from !== typeof to)
                problems.push(`${path} changed type ${typeof from} -> ${typeof to} (${JSON.stringify(from)} -> ${JSON.stringify(to)})`);
        }
        for (const cross of crossed(key, was, now)) (onPurpose ? noted : problems).push(`${key}: ${cross.name}`);
    }
    const had = new Set(checkSave(oldValues));
    for (const problem of checkSave(newValues)) if (!had.has(problem)) problems.push(`checkSave: ${problem}`);
    const lengthsBefore = new Set(checkLengths(before, mask));
    for (const problem of checkLengths(after, mask)) if (!lengthsBefore.has(problem)) problems.push(`item lists: ${problem}`);
    return { problems: runs(problems), noted };
}
/** Problems that differ only in a list's place are one: "Compass[4][n] was taken out (×40)". */
function runs(problems) {
    const counts = new Map();
    for (const problem of problems) {
        const shape = problem.replace(/\[\d+\]/g, "[n]").replace(/\(.*\)$/, "").trim();
        const run = counts.get(shape) ?? { first: problem, count: 0 };
        run.count++;
        counts.set(shape, run);
    }
    return [...counts.values()].map(({ first, count }) => (count > 1 ? `${first} (and ${count - 1} more like it)` : first));
}
