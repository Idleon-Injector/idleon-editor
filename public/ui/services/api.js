// Phone version: the injector's pages read and write the player's save here, not a running game.
import { nameInPlay, names, readValue, same, snapshot, writeValue } from "../../draft.js";
import { compute, letterList } from "../../formulas.js";

/* The game's own lists, made by tools/game-lists.mjs: a page loads the ones it reads. */
const LISTS = { "ItemDefinitionsGET.h": "items", "MonsterDefinitionsGET.h": "monsters" };
const pick = (value, path) =>
    path
        .split(/[.[\]]+/)
        .filter((step) => step && step !== "h")
        .reduce((at, step) => (at?.h ?? at)?.[step], value);
const listed = async (name) => structuredClone((await import(`../../game/${name}.js`)).default);

export const matchesVerifiedValue = same;

export const readCList = async (path) => {
    const [name] = path.split(/[.[]/);
    return pick(await listed(name), path.slice(name.length));
};
/* What the pages ask that isn't the save's: the characters, and the game's lists by their full path. */
async function readGame(path) {
    path = path.replace(/^gga\./, "");
    if (path === "GetPlayersUsernames") return [...names()];
    if (path === "UserInfo[0]") return nameInPlay();
    if (path === "Number2Letter") return letterList();
    const [, vial] = path.match(/^DNSM\.h\.AlchVials\.h\.(\w+)$/) ?? [];
    if (vial) return compute("alchemy", "vials", [vial]);
    if (path === "DNSM.h.EmperorBon") return compute("dnsm", "EmperorBon", []);
    // The game's other scratch values (talent points per tab): worked out while it runs, so none here.
    if (/^DNSM\./.test(path)) return null;
    if (path.startsWith("CustomLists.")) return readCList(path.replace(/^CustomLists\.(h\.)?/, ""));
    const [, map, rest] = path.match(/^CustomMaps\.(?:h\.)?(\w+)(.*)$/) ?? [];
    if (map) return pick(await listed(`Maps.${map}`), rest);
    for (const [root, name] of Object.entries(LISTS)) if (path.startsWith(root)) return pick(await listed(name), path.slice(root.length));
    return undefined;
}

/** Reads a value, or with `value` writes it into the draft. */
export async function gga(path, ...value) {
    if (value.length) {
        // The game works its scratch values out again when it opens the save.
        if (/^DNSM\./.test(path.replace(/^gga\./, ""))) return true;
        writeValue(path, value[0]);
        return true;
    }
    const game = await readGame(path);
    return game !== undefined ? game : readValue(path);
}
export async function ggaMany(writes) {
    const goBack = snapshot();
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
    // All of them or none: a value written beside one that couldn't be would be half a change.
    const failed = results.find((result) => !result.ok);
    if (!failed) return { ok: true, results };
    goBack();
    return { ok: false, results: results.map((result) => (result.ok ? { path: result.path, ok: false, error: failed.error } : result)) };
}
export const readGgaMany = (paths) =>
    Promise.all(
        paths.map((path) =>
            gga(path).then(
                (value) => ({ ok: true, value }),
                (error) => ({ ok: false, error: error.message }),
            ),
        ),
    );
export async function readGgaEntries(path, keys, fields) {
    const some = (entry) => Object.fromEntries(fields.map((field) => [field, (entry?.h ?? entry)?.[field]]));
    if (path === "PlayerDATABASE.h")
        return Object.fromEntries(
            keys.map((name) => [name, Object.fromEntries(fields.map((field) => [field, readValue(`PlayerDATABASE.h[${name}].h.${field}`)]))]),
        );
    const all = await gga(path);
    return Object.fromEntries(keys.filter((key) => all[key] !== undefined).map((key) => [key, fields ? some(all[key]) : all[key]]));
}
/** The game's scratch values are no part of a save: it works them out again when it opens one. */
export const deleteGga = async () => true;

/* What the running game works out, rebuilt on the save's values (formulas.js). */
export const readComputed = async (family, name, args = []) => compute(family, name, args);
export const readComputedMany = (family, name, argSets = []) =>
    Promise.all(
        argSets.map((args) =>
            readComputed(family, name, args).then(
                (value) => ({ ok: true, value }),
                (error) => ({ ok: false, error: error.message }),
            ),
        ),
    );

const onlyInGame = (what) => async () => {
    throw new Error(`${what} only works with the game running.`);
};
export const executeCheatAction = onlyInGame("This");
// No cheats run on a save: every one reads as off (cheats.data.w6.emperor).
export const fetchCheatStates = async () => ({ data: new Proxy({}, { get: () => new Proxy({}, { get: () => false }) }) });
export const fetchConfig = onlyInGame("This");
export const saveConfigPart = onlyInGame("This");
export const startupWith = onlyInGame("This");
