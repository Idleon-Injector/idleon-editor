// Phone version: the injector's pages read and write the player's save here, not a running game.
import { readValue, same, writeValue } from "../../draft.js";
import { items } from "../../game/items.js";

/* The game's own lists a page reads names from. */
const LISTS = { "ItemDefinitionsGET.h": items };

export const matchesVerifiedValue = same;

/** Reads a value, or with `value` writes it into the draft. */
export async function gga(path, ...value) {
    if (!value.length) return readValue(path);
    writeValue(path, value[0]);
    return true;
}
export async function ggaMany(writes) {
    const results = [];
    for (const { path, value, expect } of writes) {
        try {
            if (expect !== undefined && !same(expect, readValue(path))) throw new Error("changed since");
            writeValue(path, value);
            results.push({ path, ok: true, actual: value });
        } catch (error) {
            results.push({ path, ok: false, error: error.message });
        }
    }
    return { ok: results.every((result) => result.ok), results };
}
export const readGgaMany = async (paths) => paths.map((path) => ({ ok: true, value: readValue(path) }));
export async function readGgaEntries(path, keys, fields) {
    const list = LISTS[path];
    if (!list) throw new Error(`The editor doesn't know "${path}" yet.`);
    return Object.fromEntries(
        keys.filter((key) => list[key]).map((key) => [key, Object.fromEntries(fields.map((field) => [field, list[key][field]]))]),
    );
}
const onlyInGame = async (name) => {
    throw new Error(`"${name}" only works with the game running.`);
};
export const readCList = onlyInGame;
export const readComputed = onlyInGame;
