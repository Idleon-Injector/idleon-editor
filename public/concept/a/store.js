// The made-up save, what was changed in it, and what the concept already "saved". Screens read and write only here.
import { characters, gems, packs, pages, stamps, statues } from "../data.js";

export { characters, gems, pages };

const KEY = "idleon-editor-concept-a";
const blank = () => ({ in: false, world: "World 1", group: "Combat", who: 0, saved: {}, changes: {} });

function load() {
    try {
        return { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) };
    } catch {
        return blank();
    }
}
export const state = load();

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export function keep() {
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
        /* private mode: the visit still works, it just isn't kept */
    }
}
function changed() {
    keep();
    listeners.forEach((fn) => fn());
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const titled = (text) => text.split(" ").map(capital).join(" ");

/* Every value that can change, by key: what it is, its cap and what the save holds. */
export const items = new Map();
const add = (item) => items.set(item.key, item);

export const stampItems = stamps.map((stamp) => ({
    key: `stamps/${stamp.id}`,
    page: "Stamps",
    group: stamp.group,
    title: capital(stamp.bonus).replace("Gain gain", "Gain"),
    sub: stamp.name,
    cap: stamp.max,
    base: stamp.level,
    owned: stamp.owned,
}));
stampItems.forEach(add);

export const statueItems = statues.map((statue) => ({ id: statue.id, title: titled(statue.bonus), sub: statue.name }));
export const statueKey = (who, id) => `statues/${who}/${id}`;
for (const who of characters)
    for (const statue of statues)
        add({
            key: statueKey(who.id, statue.id),
            page: "Statues",
            title: titled(statue.bonus),
            sub: `${statue.name}, ${who.name}`,
            base: statue.levels[who.id],
        });

export const packItems = packs.map((pack) => ({
    key: `bundles/${pack.id}`,
    page: "Bundles",
    title: pack.name,
    sub: "",
    base: pack.owned,
    onOff: true,
}));
packItems.forEach(add);

export const base = (key) => state.saved[key] ?? items.get(key).base;
export const now = (key) => state.changes[key]?.to ?? base(key);
export const isChanged = (key) => key in state.changes;
/** In the game's order, whatever order they were pressed in. */
export const changedKeys = () => [...items.keys()].filter(isChanged);
export const countOn = (page) => changedKeys().filter((key) => items.get(key).page === page).length;

/** Sets each key; `to` is a value or a function of the key. `bulk` names the one action that set many. */
export function set(keys, to, bulk) {
    for (const key of keys) {
        const value = typeof to === "function" ? to(key) : to;
        if (value === base(key)) delete state.changes[key];
        else state.changes[key] = bulk ? { to: value, bulk } : { to: value };
    }
    changed();
}
export const takeBack = (keys) => {
    for (const key of keys) delete state.changes[key];
    changed();
};
export const copyChanges = (keys) => keys.map((key) => [key, state.changes[key] && { ...state.changes[key] }]);
export function putBack(copies) {
    for (const [key, change] of copies)
        if (change) state.changes[key] = { ...change };
        else delete state.changes[key];
    changed();
}
export function commit() {
    for (const key of changedKeys()) state.saved[key] = state.changes[key].to;
    state.changes = {};
    changed();
}
export function reset() {
    Object.assign(state, blank(), { in: true });
    changed();
}
