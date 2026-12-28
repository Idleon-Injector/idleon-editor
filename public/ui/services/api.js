// Phone version: the injector's pages read and write the player's save here, not a running game.
import { boughtPack, nameInPlay, names, readValue, same, snapshot, writeValue } from "../../draft.js";
import { compute, letterList } from "../../formulas.js";
import packs from "../../game/packs.js";
import released from "../../game/released-packs.js";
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
    // What the page asks to be still so: the character it shows is no value of the save, so it is only compared.
    const held = await readGgaMany(writes.map(({ path }) => path));
    const goBack = snapshot();
    const results = [];
    for (const [i, { path, value, expect }] of writes.entries()) {
        try {
            if (expect !== undefined && !same(expect ?? null, held[i].value ?? null)) throw new Error("changed since");
            if (expect === undefined || !same(expect, value)) writeValue(path, value);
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
    const items = await listed("items");
    return packCodes().map((code) => ({
        items: (packs[code]?.gives ?? []).map(([item, amount]) => ({ item, amount, name: String(items[item]?.displayName ?? item).replace(/[_|]/g, " ") })),
        code,
        name: named.get(code) ?? `New pack (${code})`,
        owned: Number(have[code]) === 1 ? 1 : 0,
        slots: packs[code]?.gives.length ?? 0,
        picture: false,
        bought: boughtPack(code),
        // Listed by the game but not sold yet: no picture in its files (tools/game-lists.mjs).
        notOutYet: !released.includes(code),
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
    if (!released.includes(code)) throw new Error("Not out yet.");
    const pack =packs[code] ?? { gives: [], adds: [], sets: [] };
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
// Off takes the pack's marks away, as the injector's unbuy does: its items stay, the slots it gave go and their items
// move into free slots (takeSlots).
function unbuyPack(code) {
    const marks = [code, ...(packs[code]?.marks ?? [])].filter((mark) => Number(received()[mark]) === 1);
    if (!marks.length) throw new Error("Not owned.");
    return takeSlots(marks.map((mark) => ({ path: `BundlesReceived[${mark}]`, value: 0 })));
}
/* A Daily Gifts code, as typing it in the gift menu gives it (the injector's redeemGiftCode): DailyGifts[6] marks it. */
async function redeemGiftCode(code) {
    const i = toIndexedArray((await readCList("GiftCodes")) ?? []).findIndex((row) => row?.[0] === String(code).toUpperCase());
    if (i < 0) throw new Error(`No gift code ${code}.`);
    // A code newer than the save has no place in the list yet: not redeemed.
    if (Number(readValue(`DailyGifts[6][${i}]`) ?? 0) !== 0) throw new Error("Already redeemed.");
    const add = (slot, n) => ({ path: `OptionsListAccount[${slot}]`, value: Math.round(Number(readValue(`OptionsListAccount[${slot}]`) ?? 0) + n) });
    const writes = [{ path: `DailyGifts[6][${i}]`, value: 1 }];
    // DOGGIEFTW: event points, cosmic and omega arcade balls.
    if (i === 0) writes.push(add(310, 10), add(324, 5), add(625, 2));
    // MERRYXMAS (v146): 10 event plays.
    if (i === 5) writes.push(add(325, 10));
    // DIGDUGWOW, IREADGOOD, GRIFFYBIT: 5 boxes each (two places in the list per box); GRIFFYBIT 300 gems and event points.
    if (i >= 1 && i <= 3) writes.push({ path: "DailyGifts[3]", value: [...readValue("DailyGifts[3]"), ...Array(10).fill(0)] });
    if (i === 3) writes.push({ path: "GemsOwned", value: Math.round(Number(readValue("GemsOwned")) + 300) }, add(310, 10));
    const result = await ggaMany(writes);
    if (!result.ok) throw new Error(result.results.find((each) => !each.ok).error);
}
/*
 * Inventory bags and storage chests (the injector's helpers/storageSlots.js), on the save. Using one writes its slots
 * under its ID, in the character's InvBagsUsed or the shared InvStorageUsed; the game works the sizes out again when it
 * loads, as formulas.js does here. A bag goes on the character the editor shows, or every character for a shared one.
 */
const LOCKED = "LockedInvSpace";
const isItem = (name) => name !== "Blank" && name !== LOCKED;
const isUsed = (map, id) => map?.[id] !== undefined && map?.[id] !== null;
const noMap = (map) => !map || !Object.keys(map).length;
async function writeAll(writes) {
    const result = await ggaMany(writes);
    if (!result.ok) throw new Error(result.results.find((each) => !each.ok).error);
}
/** Every character's inventory, then the chest: where each lives, and its size as the game works it out. */
const storages = () => [
    ...names().map((name) => ({
        path: (field) => `PlayerDATABASE.${name}.${field}`,
        fields: ["InventoryOrder", "ItemQuantity", "ItemMap"],
        size: () => compute("storage", "inventorySize", [name]),
    })),
    { path: (field) => field, fields: ["ChestOrder", "ChestQuantity", "ChestMap"], size: () => compute("storage", "chestSize") },
];
/** A storage's slots to change here, and the writes of what changed in them. */
function slotsOf(storage) {
    const [order, quantity, map] = storage.fields.map((field) => readValue(storage.path(field)) ?? (field.endsWith("Map") ? {} : []));
    const was = structuredClone({ order, quantity, map });
    const writes = () => {
        const out = [];
        order.forEach((name, slot) => {
            if (name !== was.order[slot]) out.push({ path: storage.path(`${storage.fields[0]}[${slot}]`), value: name });
            if (!same(quantity[slot], was.quantity[slot])) out.push({ path: storage.path(`${storage.fields[1]}[${slot}]`), value: quantity[slot] });
            if (!(noMap(map[slot]) && noMap(was.map[slot])) && !same(map[slot], was.map[slot]))
                out.push({ path: storage.path(`${storage.fields[2]}[${slot}]`), value: map[slot] ?? {} });
        });
        return out;
    };
    return { order, quantity, map, writes };
}
const roomIn = (slots, size) => [...Array(size).keys()].filter((slot) => !isItem(slots.order[slot]));

/**
 * Takes slots away (the injector's takeSlots, without chestWaits). Items past a smaller size move into free slots inside
 * it: each inventory's into its own, then into the chest. If any would be lost, nothing changes. Empty slots past a size
 * are locked again, as the game leaves them.
 */
async function takeSlots(removal) {
    const all = storages();
    const before = await Promise.all(all.map((storage) => storage.size()));
    const goBack = snapshot();
    try {
        await writeAll(removal);
        const after = await Promise.all(all.map((storage) => storage.size()));
        const shrunk = all.map((_, i) => i).filter((i) => after[i] < before[i]);
        if (!shrunk.length) return;
        const slots = all.map(slotsOf);
        const chest = all.length - 1;
        const chestFree = roomIn(slots[chest], after[chest]);
        const moves = [];
        let homeless = 0;
        for (const i of shrunk) {
            const { order } = slots[i];
            const free = i === chest ? chestFree : roomIn(slots[i], after[i]);
            for (let slot = after[i]; slot < order.length; slot++) {
                if (!isItem(order[slot])) continue;
                if (free.length) moves.push([i, slot, i, free.shift()]);
                else if (i !== chest && chestFree.length) moves.push([i, slot, chest, chestFree.shift()]);
                else if (i === chest && slot >= before[chest]) moves.push([chest, slot, chest, slot - (before[chest] - after[chest])]);
                else homeless++;
            }
        }
        if (homeless) throw new Error(`Needs room for ${homeless} item${homeless === 1 ? "" : "s"} first.`);
        for (const [from, slot, to, free] of moves) {
            const [a, b] = [slots[from], slots[to]];
            const emptyMap = b.map[free];
            b.order[free] = a.order[slot];
            b.quantity[free] = a.quantity[slot];
            b.map[free] = a.map[slot];
            a.order[slot] = "Blank";
            a.quantity[slot] = 0;
            a.map[slot] = emptyMap;
        }
        for (const i of shrunk) for (let slot = after[i]; slot < slots[i].order.length; slot++) if (slots[i].order[slot] === "Blank") slots[i].order[slot] = LOCKED;
        await writeAll(slots.flatMap((each) => each.writes()));
    } catch (error) {
        goBack();
        throw error;
    }
}
/** Opens the slots a used bag or chest adds, as the game does: locked slots inside the sizes unlocked, a chest longer. */
async function openSlots() {
    const all = storages();
    const sizes = await Promise.all(all.map((storage) => storage.size()));
    const slots = all.map(slotsOf);
    // The chest's list grows in rows of 24 locked slots.
    const chest = slots.at(-1);
    while (chest.order.length < 24 * Math.ceil(sizes.at(-1) / 24)) {
        chest.order.push(LOCKED);
        chest.quantity.push(0);
    }
    slots.forEach(({ order, quantity }, i) => {
        for (let slot = 0; slot < sizes[i]; slot++) {
            if (order[slot] !== LOCKED) continue;
            order[slot] = "Blank";
            quantity[slot] = 0;
        }
    });
    const writes = slots.flatMap((each) => each.writes());
    // The game grows the chest's item data with it: a sparse list in the save, its length kept beside it. It loads the
    // data at that length, so it has to follow the chest's. Only up: a longer one already loads it all, and a save
    // without one is left as it is.
    const mapLength = readValue("ChestMapLength");
    if (mapLength != null && Number(mapLength) < chest.order.length) writes.push({ path: "ChestMapLength", value: chest.order.length });
    await writeAll(writes);
}
const bagsPath = (name) => `PlayerDATABASE.${name}.InvBagsUsed`;
/** The used maps an item is written in: one character's, every character's for a shared bag, or the chests'. */
const usedPaths = (kind, found) => {
    if (kind === "chests") return ["InvStorageUsed"];
    return (found.shared ? names() : [nameInPlay()]).map(bagsPath);
};
async function storageItem(kind, item) {
    const found = (await compute("storage", "items", [kind])).find((row) => row.item.toLowerCase() === item?.toLowerCase());
    if (!found) throw new Error(`No ${kind === "bags" ? "bag" : "chest"} is called ${item}.`);
    return found;
}
async function storageAction(kind, verb, item, character) {
    // A bag goes on the character the row was made for.
    if (character && character !== nameInPlay()) throw new Error("Character changed. Refresh.");
    const goBack = snapshot();
    try {
        if (verb === "all") {
            const holders = kind === "bags" ? names().map(bagsPath) : ["InvStorageUsed"];
            const writes = [];
            for (const found of await compute("storage", "items", [kind]))
                for (const path of holders) if (!isUsed(readValue(path), found.id)) writes.push({ path: `${path}[${found.id}]`, value: found.value });
            await writeAll(writes);
            return await openSlots();
        }
        if (!item) throw new Error(`Say which ${kind === "bags" ? "bag" : "chest"}.`);
        const found = await storageItem(kind, item);
        const paths = usedPaths(kind, found);
        if (verb === "on") {
            const missing = paths.filter((path) => !isUsed(readValue(path), found.id));
            if (!missing.length) throw new Error("Already used.");
            await writeAll(missing.map((path) => ({ path: `${path}[${found.id}]`, value: found.value })));
            return await openSlots();
        }
        const held = paths.filter((path) => isUsed(readValue(path), found.id));
        if (!held.length) throw new Error("Not used.");
        const stays = kind === "bags" && (await compute("storage", "bagStays", [found.id, nameInPlay()]));
        if (stays) throw new Error(stays);
        return await takeSlots(held.map((path) => ({ path: `${path}[${found.id}]`, value: undefined })));
    } catch (error) {
        goBack();
        throw error;
    }
}

/*
 * What the chest ("chests") and the shown character's inventory ("bags") hold, for Account > Storage.
 * ponytail: an inventory's own limit (its pouches, talents, stamps) isn't worked out; the game keeps a bigger stack as it
 * is, so both take what the game's chest does.
 */
const MOST = 2e9;
const storageOf = (kind) => storages().at(kind === "chests" ? -1 : names().indexOf(nameInPlay()));
export async function readSlots(kind) {
    const storage = storageOf(kind);
    const [asOf, defs, size] = [await listed("held-items"), await listed("items"), await storage.size()];
    const { order, quantity } = slotsOf(storage);
    return {
        size: Math.min(size, order.length),
        items: order.flatMap((item, slot) =>
            isItem(item)
                ? [{ item, slot, name: String(defs[item]?.displayName ?? item).replace(/[_|]/g, " ").trim(), amount: Number(quantity[slot]) || 0, most: asOf[item] ? 1 : MOST }]
                : [],
        ),
    };
}
/** Every item a slot can hold, by name; a name two of them share gets the game's own word for it beside it. */
export async function readAddable() {
    const [asOf, defs] = [await listed("held-items"), await listed("items")];
    const { compare } = new Intl.Collator("en", { numeric: true });
    const all = Object.keys(asOf).map((item) => ({ item, name: String(defs[item].displayName).replace(/[_|]/g, " ").trim() }));
    const count = new Map();
    for (const { name } of all) count.set(name, (count.get(name) ?? 0) + 1);
    return all.map((each) => ({ ...each, note: count.get(each.name) > 1 ? each.item : undefined })).sort((a, b) => compare(a.name, b.name));
}
export const setAmount = async (kind, slot, amount) => writeAll([{ path: storageOf(kind).path(`${kind === "chests" ? "ChestQuantity" : "ItemQuantity"}[${slot}]`), value: amount }]);
/** Puts one of an item in the first free slot, with new stats, never the ones the slot was left with. Gives the slot. */
export async function putItem(kind, item) {
    const storage = storageOf(kind);
    const size = await storage.size();
    const as = (await listed("held-items"))[item];
    // It has no picture in the game, or nothing holds it: in a slot it would hide the game's own windows.
    if (as === undefined) throw new Error("This item can't be added.");
    const slots = slotsOf(storage);
    const locks = kind === "bags" ? (readValue(`PlayerDATABASE.${nameInPlay()}.LockedSlots`) ?? []) : [];
    const slot = roomIn(slots, Math.min(size, slots.order.length)).find((at) => Number(locks[at]) !== 1);
    if (slot === undefined) throw new Error("No free slot. Remove an item first.");
    const added = typeof as === "object" ? as : { ...(as & 2 && { UQ1txt: 0 }), ...(as & 4 && { UQ2txt: 0 }) };
    slots.order[slot] = item;
    slots.quantity[slot] = 1;
    slots.map[slot] = as ? { Speed: 0, Reach: 0, Weapon_Power: 0, STR: 0, AGI: 0, WIS: 0, LUK: 0, Defence: 0, ...added } : {};
    await writeAll(slots.writes());
    return slot;
}
/** Empties a slot; its stats go with the item. */
export async function takeItem(kind, slot) {
    const slots = slotsOf(storageOf(kind));
    slots.order[slot] = "Blank";
    slots.quantity[slot] = 0;
    slots.map[slot] = {};
    await writeAll(slots.writes());
}

export const executeCheatAction = async (action) => {
    const [, kind, step, item, character] = String(action).match(/^(bags|chests) (on|off|all)(?: (\S+))?(?: (.+))?$/) ?? [];
    if (kind) return storageAction(kind, step, item, character);
    const [, gift] = String(action).match(/^giftcode (\w+)$/) ?? [];
    if (gift) return redeemGiftCode(gift);
    const [, verb, code] = String(action).match(/^(buy|unbuy) (\w+)$/) ?? [];
    if (verb === "buy") return buyPack(code);
    if (verb === "unbuy") return unbuyPack(code);
    throw new Error("This only works with the game running.");
};
// No cheats run on a save: every one reads as off (cheats.data.w6.emperor).
export const fetchCheatStates = async () => ({ data: new Proxy({}, { get: () => new Proxy({}, { get: () => false }) }) });
export const fetchConfig = onlyInGame("This");
export const saveConfigPart = onlyInGame("This");
export const startupWith = onlyInGame("This");
/** The game's pictures: the editor has none. */
export const fetchGamePictures = async () => null;
