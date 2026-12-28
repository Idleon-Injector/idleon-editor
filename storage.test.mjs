// node --test: Account > Storage on a save (ui/services/api.js, formulas.js "storage.*").
import assert from "node:assert/strict";
import { test } from "node:test";
import { asCharacter, draftChanges, fieldsToWrite, openDraft, readValue } from "./public/draft.js";
import { executeCheatAction, readComputed, putItem, takeItem } from "./public/ui/services/api.js";

const list = (values) => ({ arrayValue: { values: values.map((v) => (typeof v === "number" ? { integerValue: String(v) } : { stringValue: v })) } });
const json = (value) => ({ stringValue: JSON.stringify(value) });
// 112 slots as the game keeps them: `items` filled, `blank` empty, the rest locked.
const inventory = (items, blank = []) =>
    Array.from({ length: 112 }, (_, i) => (blank.includes(i) ? "Blank" : i < items ? `Item${i}` : "LockedInvSpace"));
const save = ({ anna = inventory(22), chest = Array.from({ length: 72 }, (_, i) => (i < 57 ? `Thing${i}` : "LockedInvSpace")) } = {}) => ({
    names: ["Anna", "Ben"],
    fields: {
        InvBagsUsed_0: json({ 3: "2", 20: 4 }), // InvBag4 (2 slots), and InvBag21 from the gem shop
        InvBagsUsed_1: json({ 20: 4 }),
        InvStorageUsed: json({ 0: "3" }), // InvStorage1: 54 + 3 = 57 slots
        GemItemsPurchased: json(Object.assign(Array(120).fill(0), { 55: 1 })),
        InventoryOrder_0: list(anna),
        ItemQTY_0: list(anna.map((name) => (name.startsWith("Item") ? 5 : 0))),
        IMm_0: json({ 21: { STR: 3 } }),
        InventoryOrder_1: list(inventory(20)),
        ItemQTY_1: list(inventory(20).map(() => 1)),
        IMm_1: json({}),
        ChestOrder: list(chest),
        ChestQuantity: list(chest.map((name) => (name.startsWith("Thing") ? 1 : 0))),
        CMm: json({}),
        CMmLENGTH: { integerValue: "72" },
        BundlesReceived: json({}),
    },
});
const order = (name) => readValue(`PlayerDATABASE.${name}.InventoryOrder`);

test("reads the sizes and rows as the injector's storageStatus", async () => {
    openDraft(save());
    const status = await readComputed("storage", "status");
    assert.equal(status.character, "Anna");
    assert.equal(status.bags.size, 16 + 2 + 4);
    assert.equal(status.chests.size, 57);
    const bag = (item) => status.bags.items.find((row) => row.item === item);
    assert.deepEqual([bag("InvBag4").used, bag("InvBag4").slots, bag("InvBag1").used], [true, 2, false]);
    assert.equal(bag("InvBag21").stays, "Bought in the gem shop. The game adds it back.");
    assert.equal(bag("InvBag21").shared, true);
});

test("a bag goes on and comes off again, its slots opened and locked, nothing left over", async () => {
    openDraft(save({ anna: inventory(22) }));
    await executeCheatAction("bags on InvBag1 Anna");
    assert.equal(readValue("PlayerDATABASE.Anna.InvBagsUsed")[0], "1");
    assert.equal(order("Anna")[22], "Blank");
    assert.equal(readValue("PlayerDATABASE.Anna.ItemQuantity")[22], 0);
    await executeCheatAction("bags off InvBag1 Anna");
    assert.deepEqual(draftChanges(), {});
});

test("switching a bag off moves its items: own free slots first, then the chest", async () => {
    // Anna has 22 slots (16 + InvBag4 2 + InvBag21 4) with 22 items, one free at 5. InvBag4 off: 20 slots, 2 items move.
    const anna = inventory(22, [5]);
    const chest = Array.from({ length: 72 }, (_, i) => (i < 57 ? (i === 40 ? "Blank" : `Thing${i}`) : "LockedInvSpace"));
    openDraft(save({ anna, chest }));
    await executeCheatAction("bags off InvBag4 Anna");
    const now = order("Anna");
    assert.equal(now[5], "Item20");
    assert.deepEqual([now[20], now[21]], ["LockedInvSpace", "LockedInvSpace"]);
    assert.equal(readValue("ChestOrder")[40], "Item21");
    assert.equal(readValue("ChestQuantity")[40], 5);
    // An item's own values move with it.
    assert.deepEqual(readValue("ChestMap")[40], { STR: 3 });
    assert.deepEqual(readValue("PlayerDATABASE.Anna.ItemMap")[21], {});
    assert.equal(readValue("PlayerDATABASE.Anna.InvBagsUsed")[3], undefined);
    const fields = fieldsToWrite();
    assert.equal(JSON.parse(fields.InvBagsUsed_0.stringValue)[3], undefined);
});

test("a gem-shop bag can't be switched off: the game adds it back", async () => {
    openDraft(save({ anna: inventory(22, [5]) }));
    await assert.rejects(executeCheatAction("bags off InvBag21 Anna"), { message: "Bought in the gem shop. The game adds it back." });
    assert.deepEqual(draftChanges(), {});
});

test("without room nothing changes, and it says for how many", async () => {
    openDraft(save({ anna: inventory(22) }));
    await assert.rejects(executeCheatAction("bags off InvBag4 Anna"), { message: "Needs room for 2 items first." });
    assert.deepEqual(draftChanges(), {});
});

test("a bag is for the character the row was made for", async () => {
    openDraft(save());
    await assert.rejects(executeCheatAction("bags on InvBag1 Ben"), { message: "Character changed. Refresh." });
    await asCharacter(1, () => executeCheatAction("bags on InvBag1 Ben"));
    assert.equal(readValue("PlayerDATABASE.Ben.InvBagsUsed")[0], "1");
    assert.equal(readValue("PlayerDATABASE.Anna.InvBagsUsed")[0], undefined);
});

test("Use all: every bag on every character, every chest, the chest's list grown in rows of 24", async () => {
    openDraft(save());
    await executeCheatAction("chests all");
    const size = await readComputed("storage", "chestSize");
    const chest = readValue("ChestOrder");
    assert.equal(chest.length, 24 * Math.ceil(size / 24));
    assert.equal(chest[size - 1], "Blank");
    assert.equal(chest[size] ?? "LockedInvSpace", "LockedInvSpace");
    assert.equal(fieldsToWrite().ChestOrder.arrayValue.values.length, chest.length);
    // The chest's item data grows with it, as the game grows it.
    assert.equal(fieldsToWrite().CMmLENGTH.integerValue, String(chest.length));
    await executeCheatAction("bags all");
    const status = await readComputed("storage", "status");
    assert.equal(status.bags.everyone, true);
    assert.ok(status.chests.items.every((row) => row.used));
});

test("Use all never lowers the chest's item data length, and works on a save without one", async () => {
    const longer = save();
    longer.fields.CMmLENGTH = { integerValue: "999" };
    openDraft(longer);
    await executeCheatAction("chests all");
    assert.equal(fieldsToWrite().CMmLENGTH, undefined);
    const none = save();
    delete none.fields.CMmLENGTH;
    openDraft(none);
    await executeCheatAction("chests all");
    assert.equal(fieldsToWrite().CMmLENGTH, undefined);
});

test("a chest off moves what was in its slots", async () => {
    openDraft(save());
    // 57 slots full; InvStorage1 off leaves 54 and nowhere to put 3 things.
    await assert.rejects(executeCheatAction("chests off InvStorage1"), { message: "Needs room for 3 items first." });
    await executeCheatAction("chests on InvStorage2");
    await executeCheatAction("chests off InvStorage2");
    assert.deepEqual(draftChanges(), {});
});

test("an item the game has no picture for can't be added: in storage it hides the game's windows", async () => {
    const { default: held } = await import("./public/game/held-items.js");
    assert.ok("Copper" in held);
    for (const item of ["SailTr1", "W6item1", "W7item0", "DungRNG0", "DungWeaponBow1"]) assert.ok(!(item in held), item);
    openDraft(save());
    await assert.rejects(putItem("chests", "SailTr1"), { message: "This item can't be added." });
    assert.deepEqual(draftChanges(), {});
    // One the save has already can still go.
    const own = save();
    own.fields.ChestOrder.arrayValue.values[0] = { stringValue: "SailTr1" };
    openDraft(own);
    await takeItem("chests", 0);
    assert.equal(draftChanges()["ChestOrder[0]"].to, "Blank");
});
