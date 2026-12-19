// node --test: formulas.js rules on SchiKrom's newest backup (kept beside the repo, never in it), then with the parts
// each rule reads raised by hand. Skipped where the backups aren't.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openDraft, writeValue } from "./public/draft.js";
import { readComputed } from "./public/ui/services/api.js";

const folder = new URL("../.scratch/save-editor/data/backups/", import.meta.url);
const newest = existsSync(folder) && readdirSync(folder).filter((file) => file.endsWith(".json")).sort().at(-1);
const skip = !newest && "SchiKrom's backups aren't on this computer";
const openSchiKrom = () =>
    openDraft({
        names: Array.from({ length: 10 }, (_, i) => `SchiKrom${i + 1}`),
        fields: JSON.parse(readFileSync(new URL(newest, folder), "utf8")),
    });
const write = (values) => Object.entries(values).forEach(([path, value]) => writeValue(path, value));
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
// Vial mastery: the Rift past 34, three vials maxed (the 42nd, index 41, doesn't count): +6%.
const MASTERY = { "Rift[0]": 35, "CauldronInfo[4][0]": 13, "CauldronInfo[4][1]": 13, "CauldronInfo[4][2]": 13, "CauldronInfo[4][41]": 13 };

test("vials: mastery and the Vault's boost add up", { skip }, async () => {
    openSchiKrom();
    // Slug Slurp (index 19) at level 5: 2 per level.
    assert.equal(await readComputed("alchemy", "vials", ["BoxPoints"]), 10);
    write(MASTERY);
    close(await readComputed("alchemy", "vials", ["BoxPoints"]), 10 * 1.06);
    write({ "UpgVault[42]": 2 }); // Vial Overtune: 10% a level
    close(await readComputed("alchemy", "vials", ["BoxPoints"]), 10 * 1.26);
});

test("Equinox bar fill rate: the vials' part counts mastery", { skip }, async () => {
    openSchiKrom();
    // 60 x Pingy at 3 (x1.3) x event shop item 3 (x1.5); nothing yet in the added part (vials, clouds, arcade...).
    assert.equal(await readComputed("dream", "BarFillRate"), 117);
    write({ ...MASTERY, "CauldronInfo[4][60]": 4 }); // Marble Mocha: 5 per level, so 20, x1.06
    close(await readComputed("dream", "BarFillRate"), 117 * (1 + 21.2 / 100));
});

test("Gambit: the points' multiplier", { skip }, async () => {
    openSchiKrom();
    assert.equal(await readComputed("holes", "GambitBonuses", [1]), 0);
    // Five showdowns at 100 wins: 200 x (100 + 30 + 10) each.
    write(Object.fromEntries([66, 67, 68, 69, 70].map((i) => [`Holes[11][${i}]`, 100])));
    const lg = (x) => Math.log(x) / 2.30259; // the game's getLOG
    close(await readComputed("holes", "GambitBonuses", [1]), lg(140000));
    assert.equal(await readComputed("holes", "GambitBonuses", [8]), 0); // needs 150,655
    write({
        "Holes[26][13]": 2, // Bolaia study: 5 a level
        "Holes[13][78]": 1, // the building upgrade: 10
        "Holes[24][23]": 3, // two jars: 1 each
        "Holes[24][30]": 4,
        "Arcane[47]": 5, // 1 a level
        "Holes[15][27]": 250, // Wisdom monument: 0.1 x ceil(250 / 500 x 10 x 35) = 17.5
        "Holes[22][13]": 10, // measurement: 10 x 10 / 110, x (1 + 18% x SchiKrom's 428 Death Note ranks / 125)
    });
    const measurement = ((10 * 10) / 110) * (1 + (18 * (428 / 125)) / 100);
    const points = 140000 * (1 + (measurement + 10 + 10 + 3 + 4 + 5 + 17.5) / 100);
    close(await readComputed("holes", "GambitBonuses", [1]), lg(points));
    close(await readComputed("holes", "GambitBonuses", [8]), 100 * lg(points));
});

test("Cape Vine: golden vines count the milestones and the Cathie pack", { skip }, async () => {
    openSchiKrom();
    const before = await readComputed("stuff2", "GoldCapeVinesOwned", [0, 0]);
    assert.ok(before >= 1, "the free vine");
    write({ "OptionsListAccount[669]": 5, "BundlesReceived.ban_o": 0 });
    const plain = await readComputed("stuff2", "GoldCapeVinesOwned", [0, 0]);
    write({ "BundlesReceived.ban_o": 1 });
    assert.equal(await readComputed("stuff2", "GoldCapeVinesOwned", [0, 0]), plain + 3);
});
