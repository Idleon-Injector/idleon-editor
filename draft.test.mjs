// node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { asCharacter, banNote, boughtPack, brokenIn, draftChanges, fieldsToWrite, gotSince, openDraft, putBackPaths, readValue, restore, writeValue } from "./public/draft.js";
import { gga, ggaMany } from "./public/ui/services/api.js";

const int = (value) => ({ integerValue: String(value) });
/* A list inside a list, as the game writes it. */
const row = (...values) => ({
    mapValue: { fields: { ...Object.fromEntries(values.map((value, i) => [i, int(value)])), length: int(values.length) } },
});
const save = (names = []) => ({
    names: ["Anna", "Ben"],
    fields: {
        StatueLevels_0: { arrayValue: { values: [row(3, 100), row(4, 200)] } },
        StatueLevels_1: { arrayValue: { values: [row(30, 1000), row(40, 2000)] } },
        Lv0_1: { arrayValue: { values: [int(7), int(8)] } },
        Cards0: { stringValue: '{"mushG":5}' },
        CardEquip_1: { arrayValue: { values: [{ stringValue: "mushG" }] } },
        POu_1: { arrayValue: { values: [int(1), int(2)] } },
        CauldUpgLVs: { arrayValue: { values: Array.from({ length: 16 }, (_, i) => int(i)) } },
        CauldronInfo: { arrayValue: { values: [row(1, 2), row(3)] } },
        Money_0: int(55),
        StampLv: { arrayValue: { values: [row(5, 10), row(1)] } },
        StampLvM: { arrayValue: { values: [row(20, 10), row(5)] } },
        Compass: { stringValue: JSON.stringify([[0, 1], [], [], [], names, 7.5]) },
        OptLacc: { arrayValue: { values: [...Array(250).fill({ doubleValue: 1.5 }), { stringValue: "3" }] } },
    },
});

test("reads a list inside a list, and the draft on top of it", () => {
    openDraft(save());
    assert.deepEqual(readValue("StampLevel"), [[5, 10], [1]]);
    writeValue("gga.StampLevel[0][1]", 11);
    assert.deepEqual(readValue("StampLevel"), [[5, 11], [1]]);
});

test("writes whole keys, and leaves everything beside the change as the game wrote it", () => {
    const read = save(["_1"]);
    openDraft(read);
    writeValue("StampLevel[0][0]", 6);
    writeValue("Compass[4]", ["_1", "a3"]);
    const fields = fieldsToWrite();
    assert.deepEqual(Object.keys(fields), ["StampLv", "Compass"]);
    assert.deepEqual(fields.StampLv.arrayValue.values, [row(6, 10), read.fields.StampLv.arrayValue.values[1]]);
    assert.equal(fields.Compass.stringValue, '[[0,1],[],[],[],["_1","a3"],7.5]');
    assert.deepEqual(read, save(["_1"]), "the save itself stays as it was read");
});

test("a value put back is no change, whatever order a list of names is in", () => {
    openDraft(save(["_1", "a3"]));
    writeValue("StampLevel[0][0]", 6);
    writeValue("StampLevel[0][0]", 5);
    writeValue("Compass[4]", ["a3", "_1"]);
    writeValue("OptionsListAccount[250]", 3);
    assert.deepEqual(draftChanges(), {});
    writeValue("StampLevelMAX[0][0]", 10);
    putBackPaths(["StampLvM[0][0]"]);
    assert.deepEqual(fieldsToWrite(), {});
});

test("goes on top of a newer save without undoing what the game did since", () => {
    openDraft(save(["_1", "_2"]));
    writeValue("Compass[4]", ["_1", "a3"]); // takes _2 off, adds a3
    writeValue("StampLevel[0][0]", 9);
    const kept = structuredClone(draftChanges());
    const newer = save(["_1", "_2", "b7"]);
    newer.fields.StampLv.arrayValue.values[0] = row(9, 12);
    openDraft(newer, kept);
    assert.deepEqual(readValue("Compass[4]").sort(), ["_1", "a3", "b7"]);
    assert.deepEqual(readValue("StampLevel[0]"), [9, 12]);
    assert.deepEqual(Object.keys(draftChanges()), ["Compass[4]"], "the level the save already has is no change");
});

test("refuses what it must never change or can't write", async () => {
    openDraft(save());
    const refused = [
        ["OptionsListAccount[26]", 1],
        ["OptionsListAccount[241]", 1],
        ["StampLevel", [[1]]],
        ["StampLevel[0][9]", 1],
        ["StampLevel[0][0]", NaN],
        ["StampLevel[0][0]", Infinity],
        ["StampLevel[0]", [1, 2, 3]],
        ["Cards[0]", {}],
        ["CustomLists[0]", 1],
        ["StampLevel[0][0]", [1]],
        ["ServerGems", 1],
    ];
    for (const [path, value] of refused) await assert.rejects(gga(path, value), `${path} = ${value}`);
    assert.deepEqual(draftChanges(), {});
});

test("a page's write is refused when the value isn't what the page read", async () => {
    openDraft(save(["_1"]));
    const { ok, results } = await ggaMany([{ path: "Compass[4]", value: ["a1"], expect: ["_2"] }]);
    assert.equal(ok, false);
    assert.equal(results[0].error, "changed since");
    assert.deepEqual(draftChanges(), {});
});

test("a character's values go to that character, also by name", async () => {
    openDraft(save());
    assert.equal(await asCharacter(1, async () => writeValue("StatueLevels[1][0]", 41)), true);
    assert.equal(await asCharacter(0, async () => writeValue("StampLevel[0][0]", 6)), false);
    writeValue("PlayerDATABASE.h[Ben].h.Lv0[0]", 9);
    writeValue("Money", 60);
    assert.deepEqual(Object.keys(draftChanges()), ["StatueLevels_1[1][0]", "StampLv[0][0]", "Lv0_1[0]", "Money_0"]);
    assert.deepEqual(fieldsToWrite().Money_0, int(60));
    assert.throws(() => readValue("PlayerDATABASE.h[Nobody].h.Lv0"));
});

test("reads and writes what the save splits over several keys", async () => {
    openDraft(save());
    await asCharacter(1, async () => {
        assert.deepEqual(readValue("Cards[2]"), ["mushG"]);
        assert.equal(readValue("PostOfficeInfo[3]")[1][0], 2);
        writeValue("PostOfficeInfo[3][1][0]", 20);
    });
    assert.deepEqual(readValue("CauldronInfo[1]"), [3]);
    assert.equal(readValue("CauldronInfo")[8][2][3][1], 11);
    writeValue("CauldronInfo[8][2][3][1]", 99);
    writeValue("Cards[0].h.frogG", 2); // a first card of a monster
    assert.deepEqual(Object.keys(draftChanges()), ["POu_1[1]", "CauldUpgLVs[11]", "Cards0[frogG]"]);
    const fields = fieldsToWrite();
    assert.equal(fields.Cards0.stringValue, '{"mushG":5,"frogG":2}');
    assert.deepEqual(fields.POu_1.arrayValue.values, [int(1), int(20)]);
    const kept = structuredClone(draftChanges());
    openDraft(save(), kept);
    assert.deepEqual(draftChanges(), kept);
});

test("puts a backup back as it was, but not the game's own marks, packs included", () => {
    const now = save();
    now.fields.BundlesReceived = { stringValue: '{"bun_a":1}' };
    now.fields.bun_a = int(1);
    openDraft(now);
    writeValue("Money", 99);
    const old = structuredClone(now.fields);
    old.Money_0 = { doubleValue: 12.5 };
    old.OptLacc.arrayValue.values[3] = int(7);
    old.OptLacc.arrayValue.values[26] = int(0);
    old.OptLacc.arrayValue.values[241] = int(0);
    old.BundlesReceived = { stringValue: '{"bon_a":1}' };
    old.bun_a = int(0);
    old.Nope = int(1);
    old.Cards0 = int(3); // another kind of value: left alone
    const { keys, parts } = restore(old, (key) => /^bun_/.test(key));
    assert.deepEqual(keys.sort(), ["BundlesReceived", "Money_0", "OptLacc"]);
    assert.deepEqual(parts.sort(), ["Cards0", "Nope"], "what doesn't fit the save is said");
    const fields = fieldsToWrite();
    assert.deepEqual(fields.Money_0, { doubleValue: 12.5 });
    assert.deepEqual(fields.OptLacc.arrayValue.values[3], int(7));
    assert.deepEqual(fields.OptLacc.arrayValue.values[26], { doubleValue: 1.5 });
    assert.deepEqual(fields.OptLacc.arrayValue.values[241], { doubleValue: 1.5 });
    assert.deepEqual(JSON.parse(fields.BundlesReceived.stringValue), { bon_a: 1, bun_a: 1 }, "a pack received since stays");
    assert.equal("bun_a" in fields || "Nope" in fields || "Cards0" in fields, false);
    writeValue("OptionsListAccount[4]", 9);
    assert.equal(fieldsToWrite().OptLacc.arrayValue.values[4].integerValue, "9");
    putBackPaths(keys);
    assert.deepEqual(Object.keys(draftChanges()).filter((path) => !path.startsWith("OptLacc[")), []);
});

/* A save with purchases on it: packs received, gems paid for, and the month's limited gem packs. */
const shopped = (packs, gems, paid, limited) => {
    const read = save();
    Object.assign(read.fields, {
        BundlesReceived: { stringValue: JSON.stringify(packs) },
        GemsOwned: { doubleValue: gems },
        ServerGemsReceived: int(paid),
    });
    read.fields.OptLacc.arrayValue.values = Array.from({ length: 700 }, () => int(0));
    read.fields.OptLacc.arrayValue.values[608] = int(limited);
    return read;
};
const never = (key) => /^ServerGems/.test(key);

test("a backup from before a purchase takes nothing bought away", () => {
    const before = shopped({ bun_a: 1, bun_b: 1 }, 500, 1000, 0);
    openDraft(shopped({ bun_a: 1, bun_b: 0, bun_c: 1 }, 7000, 7501, 1));
    const { had } = restore(before.fields, never);
    assert.deepEqual(gotSince(had), { packs: ["bun_c"], gems: 6501 });
    const fields = fieldsToWrite();
    assert.deepEqual(JSON.parse(fields.BundlesReceived.stringValue), { bun_a: 1, bun_b: 1, bun_c: 1 });
    assert.deepEqual(fields.GemsOwned, int(500 + 6501), "the backup's gems and the ones paid for since");
    assert.equal("OptLacc" in fields, false, "the month's limited packs still count");
    assert.equal("ServerGemsReceived" in fields, false);
});

test("a backup that only lacks a purchase changes nothing", () => {
    openDraft(shopped({ bun_a: 1 }, 1500, 1000, 1));
    assert.deepEqual(restore(shopped({}, 500, 0, 0).fields, never).keys, []);
    assert.deepEqual(draftChanges(), {});
});

test("a backup put in, then something bought before it is saved: that stays too", () => {
    const now = shopped({ bun_a: 1 }, 900, 1000, 0);
    openDraft(now);
    const old = shopped({ bon_a: 1 }, 500, 1000, 0);
    old.fields.OptLacc.arrayValue.values[3] = int(7);
    const { had } = restore(old.fields, never);
    let kept = JSON.parse(JSON.stringify(draftChanges()));
    assert.deepEqual(gotSince(had), { packs: ["bun_a"], gems: 0 });
    // The game saves twice before the player does: a pack and gems, then gems again.
    const later = shopped({ bun_a: 1, bun_d: 1 }, 3500, 3600, 0);
    later.fields.OptLacc.arrayValue.values[26] = int(1);
    later.fields.OptLacc.arrayValue.values[241] = int(147);
    openDraft(later, kept);
    assert.deepEqual(gotSince(had), { packs: ["bun_a", "bun_d"], gems: 2600 }, "the player is told of what came while it waited");
    kept = JSON.parse(JSON.stringify(draftChanges()));
    const last = shopped({ bun_a: 1, bun_d: 1 }, 4500, 4600, 2);
    last.fields.OptLacc.arrayValue.values[26] = int(1);
    last.fields.OptLacc.arrayValue.values[241] = int(147);
    openDraft(last, kept);
    const fields = fieldsToWrite();
    assert.deepEqual(JSON.parse(fields.BundlesReceived.stringValue), { bon_a: 1, bun_a: 1, bun_d: 1 });
    assert.deepEqual(fields.GemsOwned, int(500 + 3600));
    const { values } = fields.OptLacc.arrayValue;
    assert.deepEqual([values[3], values[26], values[241], values[608]], [int(7), int(1), int(147), int(2)]);
});

test("a pack bought while a backup waits that changed no packs is told too", () => {
    openDraft(shopped({ bun_a: 1 }, 900, 1000, 0));
    const { had, keys } = restore(shopped({ bun_a: 1 }, 500, 1000, 0).fields, never);
    assert.deepEqual(keys, ["GemsOwned"]);
    openDraft(shopped({ bun_a: 1, bun_d: 1 }, 900, 1000, 0), JSON.parse(JSON.stringify(draftChanges())));
    assert.deepEqual(gotSince(had), { packs: ["bun_d"], gems: 0 });
});

test("a backup that waits since before the editor noted paid gems leaves the balance alone", () => {
    // As the editor before kept it: the whole value, without how many paid gems the save had.
    const kept = { GemsOwned: { from: 900, to: 500, raw: { doubleValue: 500 } } };
    assert.deepEqual(openDraft(shopped({}, 7401, 7501, 0), kept), ["GemsOwned"]);
    assert.deepEqual(draftChanges(), {});
});

test("a typed gem number gets the gems paid for while it waits", () => {
    openDraft(shopped({}, 900, 1000, 0));
    writeValue("GemsOwned", 5000);
    let kept = JSON.parse(JSON.stringify(draftChanges()));
    // Gems spent or earned in play don't move it.
    assert.deepEqual(openDraft(shopped({}, 700, 1000, 0), kept), []);
    assert.equal(readValue("GemsOwned"), 5000);
    kept = JSON.parse(JSON.stringify(draftChanges()));
    openDraft(shopped({}, 7201, 7501, 0), kept);
    kept = JSON.parse(JSON.stringify(draftChanges()));
    openDraft(shopped({}, 7201, 7501, 0), kept);
    assert.deepEqual(fieldsToWrite().GemsOwned, int(11501), "once, however often the save is read");
});

test("a gem number typed before the editor noted paid gems only stays on the balance it was typed over", () => {
    const kept = { GemsOwned: { from: 900, to: 5000 } };
    assert.deepEqual(openDraft(shopped({}, 900, 1000, 0), kept), []);
    assert.equal(readValue("GemsOwned"), 5000);
    assert.deepEqual(openDraft(shopped({}, 7401, 7501, 0), kept), ["GemsOwned"]);
    assert.equal(readValue("GemsOwned"), 7401);
});

test("a backup from before the game made a list longer keeps its new places", () => {
    openDraft(shopped({}, 0, 0, 2));
    const old = shopped({}, 0, 0, 0);
    old.fields.OptLacc.arrayValue.values.length = 600;
    old.fields.OptLacc.arrayValue.values[3] = int(7);
    restore(old.fields, never);
    const { values } = fieldsToWrite().OptLacc.arrayValue;
    assert.deepEqual([values.length, values[3], values[608]], [700, int(7), int(2)]);
});

test("puts a list of names back by place, beside its amounts", () => {
    const names = (...values) => ({ arrayValue: { values: values.map((value) => ({ stringValue: value })) } });
    const now = save();
    now.fields.ChestOrder = names("Copper", "Blank");
    now.fields.ChestQuantity = { arrayValue: { values: [int(30750), int(0)] } };
    openDraft(now);
    const old = { ChestOrder: names("Blank", "Copper"), ChestQuantity: { arrayValue: { values: [int(0), int(30750)] } } };
    assert.deepEqual(restore(old, () => false).keys.sort(), ["ChestOrder", "ChestQuantity"]);
    assert.deepEqual(fieldsToWrite().ChestOrder, old.ChestOrder);
    openDraft(now, structuredClone(draftChanges()));
    assert.deepEqual(readValue("ChestOrder"), ["Blank", "Copper"], "kept in its order over a save read again");
});

test("says where the game shadowbans, and only there", () => {
    const said = (path, value) => Boolean(banNote(path, value));
    assert.equal(banNote("Lv0_3[0]", 3000), "Over 2,999 the game shadowbans the account.");
    assert.equal(said("Lv0_3[0]", 2999), false);
    assert.equal(said("Lv0_3[1]", 9000), false, "a skill level isn't the main level");
    assert.equal(said("GemsOwned", 1000001), true);
    assert.equal(said("GemsOwned", 1000000), false);
    assert.equal(said("PVStatList_0[3]", 1e9 + 1), true);
    assert.equal(said("PVStatList_0[4]", 1e12), false, "only STR, AGI, WIS and LUK");
    assert.equal(said("EquipOrder_2[0][11]", "EquipmentCape1"), true);
    assert.equal(said("EquipOrder_2[0][11]", "EquipmentCape2"), false);
    assert.equal(said("EquipOrder_2[1][0]", "TestObj5"), false, "tools aren't worn");
});

test("knows the packs the game's server marked as bought", () => {
    const read = save();
    Object.assign(read.fields, { bun_i: int(1), bun_c: int(0) });
    openDraft(read);
    assert.deepEqual(["bun_i", "bun_c", "bun_z", "Copper", undefined].map(boughtPack), [true, false, false, false, false]);
});

test("a draft kept from before the pages had limits: a number over one is left out, one the save is above may still come down", () => {
    const read = save();
    read.fields.Divinity = { arrayValue: { values: Array(40).fill(int(5000)) } };
    read.fields.Meals = { stringValue: "[[30,10,400]]" };
    read.fields.OptLacc = { arrayValue: { values: Array(300).fill(int(7)) } };
    const kept = {
        "Divinity[25]": { from: 5000, to: 4000 },
        "Divinity[26]": { from: 5000, to: 9000 },
        "Meals[0][0]": { from: 30, to: 1e18 },
        "Meals[0][1]": { from: 10, to: 300 },
        "Meals[0][2]": { from: 400, to: 500 },
        "OptLacc[253]": { from: 7, to: 1e18 },
        "OptLacc[258]": { from: 7, to: 301 },
        "OptLacc[262]": { from: 7, to: 1e16 },
        "OptLacc[264]": { from: 7, to: 1e15 },
    };
    assert.deepEqual(openDraft(read, kept), ["Meals[0][0]", "Meals[0][2]", "OptLacc[258]", "OptLacc[262]"]);
    assert.deepEqual(Object.keys(draftChanges()), ["Divinity[25]", "Divinity[26]", "Meals[0][1]", "OptLacc[253]", "OptLacc[264]"]);
});

test("finds a broken value about to be written, but not one the save had already", () => {
    const fields = {
        ItemQTY_0: { arrayValue: { values: [int(1), int(2)] } },
        CauldronInfo: { arrayValue: { values: [row(1), row(2), row(3), row(4), row(13, 20)] } },
        Holes: { stringValue: "[[1],[2,null]]" },
        Lv0_0: { arrayValue: { values: [int(5), { nullValue: null }, int(7)] } },
    };
    assert.equal(brokenIn(fields, { ItemQTY_0: { arrayValue: { values: [int(1), { doubleValue: 2.5 }] } } }), "An item amount has a fraction.");
    assert.equal(brokenIn(fields, { ItemQTY_0: { arrayValue: { values: [int(1), { doubleValue: NaN }] } } }), "A value isn't a number.");
    assert.equal(brokenIn(fields, { Holes: { stringValue: "[[1],[2,null],null]" } }), "A list has an empty place.");
    assert.equal(brokenIn(fields, { Holes: { stringValue: "[[1],[2,null,null]]" } }), undefined, "Holes keeps gaps");
    assert.equal(brokenIn(fields, { Lv0_0: { arrayValue: { values: [int(6), { nullValue: null }, int(7)] } } }), undefined, "the save had that gap");
    assert.equal(brokenIn(fields, { CauldronInfo: { arrayValue: { values: [row(1), row(2), row(3), row(4), row(14, 20)] } } }), "A vial is above level 13.");
    assert.equal(brokenIn(fields, { CauldronInfo: { stringValue: "[[1],[2],[3],[4],[5],[6],[1,2,3,4,null]]" } }), undefined, "nothing after the 4 liquids counts");
    assert.equal(brokenIn(fields, { CauldronInfo: { stringValue: "[[1],[2],[3],[4],[5],[6],[1,2,null,4]]" } }), "A list has an empty place.");
    assert.equal(brokenIn(fields, { FarmPlot: { arrayValue: { values: Array(37).fill(row(0)) } } }), "Farming has more than 36 plots.");
    assert.equal(brokenIn(fields, { MoneyBANK: { doubleValue: 2.5 } }), undefined, "only item amounts are whole");
});
