// node --test: every key of the game's save has a rule. A game update that brings a new key fails here, until
// public/save-keys.js says what happens to it. Run tools/game-lists.mjs on the new game file first.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { neverWritten } from "./public/idleon.js";
import { CHARACTER_KEYS, KNOWN_OPTIONS, OPTIONS_KEPT, OPTIONS_OF_GEMS, OPTIONS_OF_PETS, ruleOf } from "./public/save-keys.js";
import { valueIn } from "./public/draft.js";

const { keys: game, options } = JSON.parse(readFileSync(new URL("./tools/save-keys.json", import.meta.url)));
const real = (key) => key.replace("#", "3").replace("*", "0");

test("every key the game saves has a rule", () => {
    assert.deepEqual(game.filter((key) => !ruleOf(real(key))), []);
    // A character's key is one, and an account's isn't.
    for (const key of game) assert.equal(ruleOf(real(key)).who, key.endsWith("_#") ? 3 : undefined, key);
});

test("every account option the game uses is known", () => {
    assert.ok(options > 600 && options <= KNOWN_OPTIONS, `the game uses ${options} options, ${KNOWN_OPTIONS} have a rule`);
});

test("no rule for a key the game no longer saves", () => {
    const known = new Set(game.map(real));
    assert.deepEqual(CHARACTER_KEYS.filter((key) => !known.has(`${key}_3`)), []);
});

test("what must never be written is refused by saving too", () => {
    const never = ["ServerGems", "bun_a", "bon_z", "ban_c", "bin_b", ...game.map(real).filter((key) => ruleOf(key).rule === "never")];
    for (const key of ["ServerGemsReceived", "GemsPacksPurchased", "CSver", "DoOnceREAL", "CloudsaveTimer", "TimeAway", "PTimeAway_3", "CharSAVED_3"])
        assert.ok(never.includes(key), key);
    assert.deepEqual(never.filter((key) => !neverWritten(key)), []);
    assert.deepEqual(never.filter((key) => ruleOf(key)?.rule !== "never"), []);
});

test("a key nobody knows has no rule", () => {
    for (const key of ["NewThing", "NewThing_2", "Lv0", "Lv0_x", "bxn_a"]) assert.equal(ruleOf(key), undefined, key);
    assert.deepEqual(ruleOf("QuestStatus_-1"), { rule: "stays" });
    assert.ok([...OPTIONS_KEPT, ...OPTIONS_OF_PETS, ...OPTIONS_OF_GEMS].every((slot) => slot < KNOWN_OPTIONS));
});

// Real saves stay out of the repo: SAVES names a folder of them (tests/phone/ed.mjs), and without it this is left out.
const folder = process.env.SAVES ?? fileURLToPath(new URL("../.scratch/save-editor/data/backups/", import.meta.url));
const saves = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".json")) : [];
test("every key of the saved test files has a rule", { skip: !saves.length && "no saved test files here" }, () => {
    for (const name of saves) {
        const fields = JSON.parse(readFileSync(`${folder}/${name}`));
        assert.deepEqual(Object.keys(fields).filter((key) => !ruleOf(key)), []);
        assert.deepEqual(valueIn(fields.OptLacc).slice(KNOWN_OPTIONS).filter((value) => Number(value) !== 0), [], "an option without a rule is in use");
    }
});
