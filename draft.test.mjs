// node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftChanges, fieldsToWrite, openDraft, putBackPaths, readValue, writeValue } from "./public/draft.js";
import { gga, ggaMany } from "./public/ui/services/api.js";

const int = (value) => ({ integerValue: String(value) });
/* A list inside a list, as the game writes it. */
const row = (...values) => ({
    mapValue: { fields: { ...Object.fromEntries(values.map((value, i) => [i, int(value)])), length: int(values.length) } },
});
const save = (names = []) => ({
    fields: {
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
    putBackPaths(["StampLevelMAX[0][0]"]);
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
        ["StampLevel[0]", [1, 2]],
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
