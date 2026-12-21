// The save checks the pages test runs, on small made-up saves. Runs with `node --test` from the repo.
import assert from "node:assert/strict";
import test from "node:test";
import { checkLengths, checkSave, checkWrite } from "./save-checks.mjs";

const n = (value) => (Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value });
const list = (values) => ({ arrayValue: { values: values.map((v) => (typeof v === "string" ? { stringValue: v } : n(v))) } });
const json = (value) => ({ stringValue: JSON.stringify(value) });

test("checkSave names broken values like the injector's", () => {
    assert.deepEqual(checkSave({ ItemQTY_0: [1, 2.5], Lv0_0: [1, null, 3], Holes: [[1, null, 2]], FarmCrop: [] }), [
        "ItemQTY_0[1] has a fraction",
        "Lv0_0[1] is empty",
        "FarmCrop is a list",
    ]);
});

test("checkLengths finds an item list out of step with its amounts", () => {
    const fields = { InventoryOrder_0: list(["A", "B"]), ItemQTY_0: list([1]), IMmLENGTH_0: n(2), IMm_0: json({ 3: {} }) };
    assert.deepEqual(checkLengths(fields, ["ItemQTY_0"]), ["inventory 0: lengths 2/1, IMmLENGTH_0 2", "inventory 0: IMm_0 has slots 3 past 2"]);
});

test("checkWrite names unnamed places, type changes, flags and limits", () => {
    const before = { CloudsaveTimer: n(100.4), StampLv: list([1, 2]), GemsOwned: n(5), OptLacc: list([0]), Lv0_0: list([10, "x"]) };
    const after = { ...before, CloudsaveTimer: n(604900), StampLv: list([3, 4]), GemsOwned: n(2e6), Lv0_0: list([10, 7]) };
    const mask = ["StampLv", "GemsOwned", "Lv0_0", "CloudsaveTimer"];
    const { problems, noted } = checkWrite({ before, after, mask, sent: mask.slice(0, 3), paths: ["StampLv[0]", "GemsOwned", "Lv0_0[1]"], onPurpose: false });
    assert.deepEqual(problems, ["StampLv[1] changed but no change named it (2 -> 4)", "GemsOwned: Over 1,000,000 gems the game shadowbans the account.", 'Lv0_0[1] changed type string -> number ("x" -> 7)']);
    assert.deepEqual(noted, []);
    const typed = checkWrite({ before, after, mask, sent: mask.slice(0, 3), paths: ["StampLv", "GemsOwned", "Lv0_0"], onPurpose: true });
    assert.deepEqual(typed.noted, ["GemsOwned: Over 1,000,000 gems the game shadowbans the account."]);
});

test("an account slot's 0 that becomes the game's text is no type change", () => {
    const before = { CloudsaveTimer: n(100), OptLacc: list([0, 0, 0]) };
    const after = { CloudsaveTimer: n(604900), OptLacc: list([0, "0,COPPER_SET", "7"]) };
    const { problems } = checkWrite({ before, after, mask: ["OptLacc", "CloudsaveTimer"], sent: ["OptLacc"], paths: ["OptLacc[1]", "OptLacc[2]"], onPurpose: false });
    assert.deepEqual(problems, ['OptLacc[2] changed type number -> string (0 -> "7")']);
});
