// node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { asCharacter, draftChanges, fieldsToWrite, openDraft, putBackPaths, readValue, writeValue } from "./public/draft.js";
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
