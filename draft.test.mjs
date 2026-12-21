// node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { asCharacter, banNote, boughtPack, brokenIn, draftChanges, fieldsToWrite, openDraft, putBackPaths, readValue, restore, writeValue } from "./public/draft.js";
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
    const keys = restore(old, (key) => /^bun_/.test(key));
    assert.deepEqual(keys.sort(), ["BundlesReceived", "Money_0", "OptLacc"]);
    const fields = fieldsToWrite();
    assert.deepEqual(fields.Money_0, { doubleValue: 12.5 });
    assert.deepEqual(fields.OptLacc.arrayValue.values[3], int(7));
    assert.deepEqual(fields.OptLacc.arrayValue.values[26], { doubleValue: 1.5 });
    assert.deepEqual(fields.OptLacc.arrayValue.values[241], { doubleValue: 1.5 });
    assert.deepEqual(JSON.parse(fields.BundlesReceived.stringValue), { bon_a: 1 });
    assert.equal("bun_a" in fields || "Nope" in fields || "Cards0" in fields, false);
    writeValue("OptionsListAccount[4]", 9);
    assert.equal(fieldsToWrite().OptLacc.arrayValue.values[4].integerValue, "9");
    putBackPaths(keys);
    assert.deepEqual(Object.keys(draftChanges()).filter((path) => !path.startsWith("OptLacc[")), []);
});

test("puts a list of names back by place, beside its amounts", () => {
    const names = (...values) => ({ arrayValue: { values: values.map((value) => ({ stringValue: value })) } });
    const now = save();
    now.fields.ChestOrder = names("Copper", "Blank");
    now.fields.ChestQuantity = { arrayValue: { values: [int(30750), int(0)] } };
    openDraft(now);
    const old = { ChestOrder: names("Blank", "Copper"), ChestQuantity: { arrayValue: { values: [int(0), int(30750)] } } };
    assert.deepEqual(restore(old, () => false).sort(), ["ChestOrder", "ChestQuantity"]);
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
    assert.equal(brokenIn(fields, { FarmPlot: { arrayValue: { values: Array(37).fill(row(0)) } } }), "Farming has more than 36 plots.");
    assert.equal(brokenIn(fields, { MoneyBANK: { doubleValue: 2.5 } }), undefined, "only item amounts are whole");
});
