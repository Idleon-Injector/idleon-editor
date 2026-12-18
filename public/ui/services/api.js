// Phone version: the injector's pages read and write the player's save here, not a running game.
import { nameInPlay, names, readValue, same, snapshot, writeValue } from "../../draft.js";
import { compute, letterList } from "../../formulas.js";
import packs from "../../game/packs.js";
import bundleNames from "../bundle-names.js";
import { toIndexedArray } from "../utils/index.js";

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
/* ---------- Bundles: a pack bought on the save gets what the game gives when the server says it was bought ---------- */
const STARTERS = new Set(["bon_w", "bon_x", "bon_y"]);
const received = () => readValue("BundlesReceived") ?? {};
// The packs in the order the game added them; one the injector has no name for yet goes last, by its code.
const packCodes = () => [...new Set([...bundleNames.map(([, code]) => code), ...Object.keys(packs)])];
export const bundlePictureUrl = () => "";
export async function fetchBundleCatalog() {
    const have = received();
    const named = new Map(bundleNames.map(([name, code]) => [code, name]));
    return packCodes().map((code) => ({
        code,
        name: named.get(code) ?? `New pack (${code})`,
        owned: Number(have[code]) === 1 ? 1 : 0,
        slots: packs[code]?.gives.length ?? 0,
        picture: false,
        notOutYet: false,
        starter: STARTERS.has(code),
        waiting: 0,
    }));
}
// A character's empty inventory slots, as the game's OpenInvSpace counts them.
const freeSlots = (name) => {
    const order = readValue(`PlayerDATABASE.${name}.InventoryOrder`) ?? [];
    const amounts = readValue(`PlayerDATABASE.${name}.ItemQuantity`) ?? [];
    return order.flatMap((item, slot) => (item === "Blank" && Number(amounts[slot]) === 0 ? [slot] : []));
};
/*
 * The game's pack gifts (tools/game-lists.mjs reads them): its items, a starter pack's cape and outfit too, go in one
 * character's empty inventory slots, the one the editor shows first, else the next with room. ponytail: always a new
 * slot, where the game would add to a stack it has; stacking needs each item's stack size.
 */
function buyPack(code) {
    if (Number(received()[code]) === 1) return;
    const pack = packs[code] ?? { gives: [], adds: [], sets: [] };
    const writes = [];
    if (pack.gives.length) {
        const first = nameInPlay();
        const who = [first, ...names().filter((name) => name !== first)].find((name) => freeSlots(name).length >= pack.gives.length);
        const n = pack.gives.length;
        if (!who) throw new Error(`Needs ${n} empty inventory slot${n === 1 ? "" : "s"} on one character.`);
        const slots = freeSlots(who);
        pack.gives.forEach(([item, amount], i) => {
            const at = (field) => `PlayerDATABASE.${who}.${field}[${slots[i]}]`;
            writes.push({ path: at("InventoryOrder"), value: item }, { path: at("ItemQuantity"), value: amount }, { path: at("ItemMap"), value: {} });
        });
    }
    const ola = (i) => Number(readValue(`OptionsListAccount[${i}]`) ?? 0);
    for (const [i, value] of pack.sets) writes.push({ path: `OptionsListAccount[${i}]`, value });
    for (const [i, more] of pack.adds) {
        const now = pack.floor?.includes(i) ? Math.max(0, ola(i)) : ola(i);
        writes.push({ path: `OptionsListAccount[${i}]`, value: Math.round(now + more) });
    }
    // Gift boxes: the game adds two places to the daily gifts' list for each.
    if (pack.giftboxes) writes.push({ path: "DailyGifts[3]", value: [...readValue("DailyGifts[3]"), ...Array(2 * pack.giftboxes).fill(0)] });
    for (const mark of [code, ...(pack.marks ?? [])]) if (Number(received()[mark]) !== 1) writes.push({ path: `BundlesReceived[${mark}]`, value: 1 });
    return ggaMany(writes).then((result) => {
        if (!result.ok) throw new Error(result.results.find((each) => !each.ok).error);
    });
}
/* A Daily Gifts code, as typing it in the gift menu gives it (the injector's redeemGiftCode): DailyGifts[6] marks it. */
async function redeemGiftCode(code) {
    const i = toIndexedArray((await readCList("GiftCodes")) ?? []).findIndex((row) => row?.[0] === String(code).toUpperCase());
    if (i < 0) throw new Error(`No gift code ${code}.`);
    if (Number(readValue(`DailyGifts[6][${i}]`)) !== 0) throw new Error("Already redeemed.");
    const add = (slot, n) => ({ path: `OptionsListAccount[${slot}]`, value: Math.round(Number(readValue(`OptionsListAccount[${slot}]`) ?? 0) + n) });
    const writes = [{ path: `DailyGifts[6][${i}]`, value: 1 }];
    // DOGGIEFTW: event points, cosmic and omega arcade balls.
    if (i === 0) writes.push(add(310, 10), add(324, 5), add(625, 2));
    // DIGDUGWOW, IREADGOOD, GRIFFYBIT: 5 boxes each (two places in the list per box); GRIFFYBIT 300 gems and event points.
    if (i >= 1 && i <= 3) writes.push({ path: "DailyGifts[3]", value: [...readValue("DailyGifts[3]"), ...Array(10).fill(0)] });
    if (i === 3) writes.push({ path: "GemsOwned", value: Math.round(Number(readValue("GemsOwned")) + 300) }, add(310, 10));
    const result = await ggaMany(writes);
    if (!result.ok) throw new Error(result.results.find((each) => !each.ok).error);
}
export const executeCheatAction = async (action) => {
    const [, gift] = String(action).match(/^giftcode (\w+)$/) ?? [];
    if (gift) return redeemGiftCode(gift);
    const [, verb, code] = String(action).match(/^(buy|unbuy) (\w+)$/) ?? [];
    if (verb === "buy") return buyPack(code);
    // A pack bought here goes back with its line; one the save already had stays (the editor only adds packs).
    if (verb === "unbuy") throw new Error("Your save already has this pack. The editor only adds packs.");
    throw new Error("This only works with the game running.");
};
// No cheats run on a save: every one reads as off (cheats.data.w6.emperor).
export const fetchCheatStates = async () => ({ data: new Proxy({}, { get: () => new Proxy({}, { get: () => false }) }) });
export const fetchConfig = onlyInGame("This");
export const saveConfigPart = onlyInGame("This");
export const startupWith = onlyInGame("This");
