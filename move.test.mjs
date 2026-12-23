// node --test: moving a save, starting fresh and the way back, on made-up accounts built from the fresh template, and on
// the saved test files where they are (never in the repo; SAVES names their folder).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { brokenIn, plain, rawOf, valueIn } from "./public/draft.js";
import { GROUPS, planFresh, usual } from "./public/fresh.js";
import fresh, { texts } from "./public/fresh-save.js";
import { neverWritten } from "./public/idleon.js";
import { cantLoad, planMove, played, QUIET, undo, waitForQuiet } from "./public/move.js";
import { CHARACTER_KEYS, KNOWN_OPTIONS, OPTIONS_KEPT, ruleOf } from "./public/save-keys.js";

const text = (value) => ({ stringValue: JSON.stringify(value) });
const NOW = Date.parse("2026-12-23T12:00:00Z");
/** A made-up account: every key of the fresh template, `names.length` characters at `levels`. */
function account(uid, names, levels, change = () => {}) {
    const fields = {};
    for (const [key, value] of Object.entries(fresh)) {
        const whose = key.endsWith("_0") && CHARACTER_KEYS.includes(key.slice(0, -2)) ? levels.map((_, who) => key.replace(/_0$/, `_${who}`)) : [key];
        for (const own of whose) fields[own] = texts.includes(key) ? text(value) : rawOf(structuredClone(value), false);
    }
    levels.forEach((level, who) => {
        fields[`Lv0_${who}`].arrayValue.values[0] = rawOf(level);
        fields[`CharSAVED_${who}`] = rawOf(5);
        fields[`PTimeAway_${who}`] = { doubleValue: 1000 + who };
        fields[`PVGender_${who}`] = rawOf(0);
    });
    Object.assign(fields, {
        CSver: { doubleValue: 35.05 },
        DoOnceREAL: { doubleValue: 412.1 },
        CloudsaveTimer: rawOf(100),
        TimeAway: text({ GlobalTime: 5 }),
        ServerGems: rawOf(0),
        ServerGemsReceived: rawOf(0),
        GemsPacksPurchased: { arrayValue: { values: [rawOf(0)] } },
        BundlesReceived: text({}),
        Guild: text([[0]]),
    });
    fields.OptLacc.arrayValue.values[241] = rawOf(146);
    const save = { uid, names, fields, savedAt: "2026-12-23T11:00:00.000001Z" };
    change(fields);
    return save;
}
const set = (raw, slot, value) => (raw.arrayValue.values[slot] = rawOf(value));
const setIn = (fields, key, change) => {
    const value = valueIn(fields[key]);
    change(value);
    fields[key] = text(value);
};
const old = (change) =>
    account("old", ["Anna", "Ben", "Cleo"], [400, 90, 80], (fields) => {
        fields.MoneyBANK = rawOf(12345);
        fields.Money_0 = rawOf(10);
        fields.Money_1 = rawOf(20);
        fields.Money_2 = rawOf(30);
        fields.GemsOwned = rawOf(7000);
        fields.ServerGems = rawOf(900);
        fields.ServerGemsReceived = rawOf(900);
        fields.bun_i = rawOf(1);
        fields.BundlesReceived = text({ bun_i: 1, bon_a: 0 });
        fields.TimeAway = text({ GlobalTime: 1 });
        fields.PTimeAway_0 = rawOf(1);
        fields.Guild = text([[9]]);
        set(fields.OptLacc, 37, "Old Guild");
        set(fields.OptLacc, 476, "1,400,Dora");
        set(fields.OptLacc, 606, "12,13");
        set(fields.OptLacc, 44, 11);
        set(fields.OptLacc, 71, 5555);
        set(fields.OptLacc, 608, 2);
        setIn(fields, "GemItemsPurchased", (list) => ((list[5] = 2), (list[56] = 6)));
        setIn(fields, "CogO", (list) => ((list[30] = "Player_Anna"), (list[52] = "Player_Ben"), (list[64] = "Player_Cleo"), (list[70] = "Player_Gone"), (list[2] = "Cog1A00")));
        fields.CogM = text({ 2: { a: 1 }, 30: { a: 30 }, 52: { a: 52 }, 64: { a: 64 }, 70: { a: 70 } });
        change?.(fields);
    });
const plan = (from, to, choice) => planMove(from, to, { now: NOW, ...choice });

test("moves the account and the matching characters, and nothing of what belongs to the target", () => {
    const from = old();
    const to = account("new", ["Zoe"], [12], (fields) => {
        fields.GemsOwned = rawOf(300);
        set(fields.OptLacc, 37, "New Guild");
        set(fields.OptLacc, 608, 1);
        set(fields.OptLacc, 44, 3);
        setIn(fields, "GemItemsPurchased", (list) => ((list[5] = 1), (list[7] = 4)));
        fields.BundlesReceived = text({ bon_c: 1 });
    });
    const before = structuredClone([from, to]);
    const move = plan(from, to);
    assert.equal(move.refused, undefined);
    assert.deepEqual([move.characters, move.waiting, move.own], [[0], [1, 2], []]);
    assert.deepEqual(plain(move.fields.MoneyBANK), 12345);
    assert.deepEqual(plain(move.fields.Money_0), 10);
    assert.deepEqual(plain(move.fields.Lv0_0)[0], 400);
    const options = plain(move.fields.OptLacc);
    assert.deepEqual([options[71], options[37], options[476], options[606], options[44], options[608], options[241]], [5555, "New Guild", 0, "", 3, 1, 146]);
    assert.deepEqual([5, 7, 56].map((i) => valueIn(move.fields.GemItemsPurchased)[i]), [2, 4, 6], "gem shop buys of both");
    // Gems and packs only when asked for; what the target has stays then.
    assert.equal("GemsOwned" in move.fields || "BundlesReceived" in move.fields, false);
    assert.deepEqual(move.packsLeft, ["bun_i"]);
    // Never: whatever the choices.
    const all = plan(from, to, { gems: true, packs: true });
    for (const key of Object.keys(all.fields)) {
        assert.ok(key in to.fields && !neverWritten(key), key);
        assert.ok(["moves", "gems", "packs"].includes(ruleOf(key).rule), key);
    }
    assert.equal(Object.keys(all.fields).some((key) => /_[12]$/.test(key) && !key.startsWith("ObolInvMAP")), false, "no character that isn't there");
    assert.deepEqual([plain(all.fields.GemsOwned), all.gemsLost], [7000, 300]);
    assert.equal(plain(all.fields.OptLacc)[44], 11);
    assert.deepEqual(valueIn(all.fields.BundlesReceived), { bon_c: 1, bun_i: 1 }, "packs only ever add up");
    assert.deepEqual([from, to], before, "both saves as they were given");
    assert.equal(brokenIn(to.fields, all.fields), undefined);
});

test("the cog board gets the new names by position, also when the names cross", () => {
    // The target's first character has the old second one's place in the alphabet, and names that hold each other.
    const to = account("new", ["Annabel", "Anna2"], [9, 8]);
    const { fields } = plan(old(), to);
    const cogs = valueIn(fields.CogO);
    assert.deepEqual([2, 30, 52, 64, 70].map((i) => cogs[i]), ["Cog1A00", "Player_Annabel", "Player_Anna2", "Blank", "Blank"]);
    assert.deepEqual(Object.keys(valueIn(fields.CogM)), ["2", "30", "52"], "an emptied place keeps no numbers");
    assert.doesNotMatch(JSON.stringify(fields), /Player_(Anna|Ben|Cleo|Gone)"/);
});

test("a second round brings only the characters made since", () => {
    const from = old();
    const to = account("new", ["Zoe"], [12]);
    const first = plan(from, to);
    // The player makes two more, plays on, and the game puts them on the board's shelf.
    const later = account("new", ["Zoe", "Yan", "Xia"], [410, 1, 1], (fields) => {
        for (const [key, raw] of Object.entries(first.fields)) fields[key] = raw;
        fields.Lv0_0 = structuredClone(fields.Lv0_0);
        set(fields.Lv0_0, 0, 410);
        fields.MoneyBANK = rawOf(99999);
        setIn(fields, "CogO", (list) => ((list[108] = "Player_Yan"), (list[64] = "Cog2B"), (list[109] = "Player_Xia")));
        setIn(fields, "CogM", (stats) => Object.assign(stats, { 108: { a: 10 }, 64: { b: 1 }, 109: { a: 10 } }));
    });
    const second = plan(from, later, { moved: 1, gems: true, packs: true });
    assert.deepEqual([second.characters, second.waiting], [[1, 2], []]);
    assert.deepEqual(Object.keys(second.fields).filter((key) => !/_[12]$/.test(key)).sort(), ["CogM", "CogO"]);
    assert.equal(plain(second.fields.Lv0_1)[0], 90);
    const [cogs, stats] = [valueIn(second.fields.CogO), valueIn(second.fields.CogM)];
    assert.deepEqual([30, 52, 64, 108, 109].map((i) => cogs[i]), ["Player_Zoe", "Player_Yan", "Cog2B", "Blank", "Player_Xia"], "a place taken since stays taken");
    assert.deepEqual([stats[52], stats[64], stats[108], stats[109]], [{ a: 52 }, { b: 1 }, undefined, { a: 10 }]);
    // Nobody new: nothing to do.
    assert.deepEqual(plan(from, to, { moved: 1 }).fields, {});
});

test("a target with more characters keeps its further ones", () => {
    const to = account("new", ["A", "B", "C", "D"], [5, 5, 5, 77]);
    const move = plan(old(), to);
    assert.deepEqual([move.characters, move.own], [[0, 1, 2], [3]]);
    assert.equal(Object.keys(move.fields).some((key) => ruleOf(key).who === 3), false);
});

test("refuses with a reason", () => {
    const to = (change) => account("new", ["Zoe"], [12], change);
    const why = (...of) => plan(...of).refused?.why;
    assert.equal(why(old(), account("old", ["Zoe"], [1])), "same-account");
    assert.equal(why(old(), { uid: "new", names: ["Zoe"], fields: undefined }), "never-played");
    assert.equal(why(old(), account("new", ["Zoe"], [])), "never-played");
    assert.equal(why({ uid: "old", names: [], fields: {} }, to()), "source-empty");
    assert.equal(why(old((fields) => set(fields.OptLacc, 26, 4)), to()), "source-flagged");
    assert.equal(why(old((fields) => set(fields.OptLacc, 68, 1)), to()), "source-flagged");
    assert.equal(why(old(), to((fields) => (fields.DoOnceREAL = { doubleValue: 404.1 }))), "versions-differ");
    assert.equal(why(old(), to((fields) => (fields.CSver = { doubleValue: 34.05 }))), "versions-differ");
    assert.equal(why(old(), to((fields) => set(fields.OptLacc, 241, 145))), "versions-differ");
    assert.equal(why(old((fields) => delete fields.CSver), to()), "versions-differ", "a version that isn't there is no match");
    assert.equal(why(old((fields) => set(fields.Lv0_0, 0, 2)), account("new", ["Y", "Z"], [9, 9])), "first-level");
    assert.equal(why(old(), to()), undefined);
    // A shadowbanned target keeps its flag, and a second number on it is no way out.
    const flagged = plan(old(), to((fields) => set(fields.OptLacc, 26, 1)));
    assert.equal(plain(flagged.fields.OptLacc)[26], 1);
});

test("waits until the target's save was quiet for five minutes, but not for our own save", () => {
    const to = account("new", ["Zoe"], [12]);
    to.savedAt = "2026-12-23T11:58:00.000001Z";
    assert.deepEqual(plan(old(), to).refused, { why: "target-open", wait: 3 * 60 * 1000 });
    assert.equal(plan(old(), to, { ours: to.savedAt }).refused, undefined);
    assert.equal(waitForQuiet(to, { now: NOW + 3 * 60 * 1000 }), 0);
    assert.equal(waitForQuiet(to, { now: NOW - 60 * 60 * 1000 }), QUIET, "a clock that is off never waits longer");
});

test("an unknown key or option is said and left alone", () => {
    const from = old((fields) => {
        fields.NewThing = text([1]);
        fields.NewThing_0 = rawOf(5);
        fields["QuestStatus_-1"] = text({ x: 1 });
        set(fields.OptLacc, KNOWN_OPTIONS + 3, 9);
    });
    const to = account("new", ["Zoe"], [12], (fields) => {
        fields.NewThing = text([]);
        fields.NewThing_0 = rawOf(0);
        delete fields.Sushi;
        fields.Bubba = rawOf(1);
    });
    const move = plan(from, to);
    assert.deepEqual(move.unknown.sort(), ["NewThing", "NewThing_0", `OptLacc[${KNOWN_OPTIONS + 3}]`]);
    assert.deepEqual(move.parts.sort(), ["Bubba", "Sushi"], "not in the target's save, or in another form");
    assert.equal(["NewThing", "NewThing_0", "QuestStatus_-1", "Sushi", "Bubba"].some((key) => key in move.fields), false);
    assert.equal(plain(move.fields.OptLacc)[KNOWN_OPTIONS + 3], 0);
});

test("says which values the game shadowbans for", () => {
    const from = old((fields) => {
        set(fields.Lv0_0, 0, 3000);
        fields.GemsOwned = rawOf(2e6);
        fields.EquipOrder_0 = structuredClone(fields.EquipOrder_0);
        fields.EquipOrder_0.arrayValue.values[0].mapValue.fields[3] = { stringValue: "Trophy4" };
    });
    const to = account("new", ["Zoe"], [12]);
    assert.deepEqual(plan(from, to).overLimits.sort(), ["EquipOrder_0[0][3]", "Lv0_0[0]"]);
    assert.ok(plan(from, to, { gems: true }).overLimits.includes("GemsOwned"));
});

test("undo puts the target back, but nothing bought since", () => {
    const to = account("new", ["Zoe"], [12], (fields) => {
        fields.GemsOwned = rawOf(300);
        fields.BundlesReceived = text({ bon_c: 1 });
    });
    const { fields } = plan(old(), to, { gems: true, packs: true });
    const now = { ...to, fields: { ...to.fields, ...fields } };
    assert.deepEqual({ ...now.fields, ...undo(to, fields, now) }, to.fields, "straight away: exactly as before");
    // A pack and 500 gems bought in the game after the move.
    const later = structuredClone(now);
    setIn(later.fields, "BundlesReceived", (packs) => (packs.bun_z = 1));
    later.fields.ServerGemsReceived = rawOf(500);
    set(later.fields.OptLacc, 608, 1);
    const back = undo(to, fields, later);
    assert.deepEqual(valueIn(back.BundlesReceived), { bon_c: 1, bun_z: 1 });
    assert.equal(plain(back.GemsOwned), 800);
    assert.equal(plain(back.OptLacc)[608], 1);
    assert.equal(plain(back.OptLacc)[71], plain(to.fields.OptLacc)[71]);
});

/* ---------- Starting fresh ---------- */
test("every fresh value belongs to one group or a character", () => {
    const grouped = GROUPS.flatMap((group) => group.keys);
    assert.equal(new Set(grouped).size, grouped.length);
    assert.equal(new Set(GROUPS.map((group) => group.id)).size, GROUPS.length);
    for (const key of Object.keys(fresh)) assert.ok(grouped.includes(key) || CHARACTER_KEYS.includes(key.replace(/_0$/, "")), key);
    for (const key of grouped) assert.ok(key in fresh && !neverWritten(key), key);
    // Every key that moves with an account can start over too: a new one needs a group.
    assert.deepEqual(CHARACTER_KEYS.filter((key) => !(`${key}_0` in fresh)), ["PVGender"], "picked when the character was made");
});

test("the fresh template holds nothing of the account it came from", () => {
    const all = JSON.stringify(fresh);
    assert.doesNotMatch(all, /Player_/);
    assert.equal(fresh.CogO.every((cog) => cog === "Blank"), true);
    assert.equal([...OPTIONS_KEPT].some((slot) => fresh.OptLacc[slot] !== 0), false);
    assert.equal(["TimeAway", "PTimeAway_0", "ServerGems", "BundlesReceived", "CloudsaveTimer", "Guild"].some((key) => key in fresh), false);
});

test("starts over what is asked for, and keeps what is bought", async () => {
    const save = old((fields) => (fields.PVGender_1 = rawOf(1)));
    const all = await planFresh(save, usual(save));
    const after = { ...save.fields, ...all.fields };
    assert.deepEqual([plain(after.MoneyBANK), plain(after.Money_2), plain(after.Lv0_1)[0]], [0, 0, 1]);
    assert.equal(plain(after.Lv0_0)[0], 3, "the game wouldn't load the first character at 1");
    assert.equal(cantLoad(after, save.names), false);
    const options = plain(after.OptLacc);
    assert.deepEqual([options[71], options[37], options[44], options[608], options[241]], [0, "Old Guild", 11, 2, 146]);
    for (const key of ["GemsOwned", "GemItemsPurchased", "BundlesReceived", "Guild", "TimeAway", "PTimeAway_0", "PVGender_1", "bun_i"]) assert.deepEqual(after[key], save.fields[key], key);
    assert.doesNotMatch(after.CogO.stringValue, /Player_/, "the game puts them back itself");
    assert.equal(brokenIn(save.fields, all.fields), undefined);
    assert.deepEqual({ ...after, ...undo(save, all.fields, { ...save, fields: after }) }, save.fields);
    // One character, one system.
    const one = await planFresh(save, { groups: ["gems"], characters: [2] });
    assert.equal(plain(one.fields.GemsOwned), 555, "the gems the game gives every new account");
    assert.equal(Object.keys(one.fields).every((key) => key === "GemsOwned" || key.endsWith("_2")), true);
    await assert.rejects(planFresh(save, { characters: [7] }));
    await assert.rejects(planFresh(save, { groups: ["nope"] }));
});

test("level 3 only where the game asks for it", async () => {
    const first = async (levels) => plain((await planFresh(account("a", levels.map((_, i) => `N${i}`), levels), { characters: [0] })).fields.Lv0_0)[0];
    assert.equal(await first([50]), 1, "one character");
    assert.equal(await first([50, 200]), 3);
    assert.equal(await first([50, 600]), 1, "500 levels together");
});

/* ---------- The saved test files ---------- */
const folder = process.env.SAVES ?? fileURLToPath(new URL("../.scratch/save-editor/data/backups/", import.meta.url));
const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".json")) : [];
test("a real save with ten characters", { skip: !files.length && "no saved test files here" }, async () => {
    const real = (uid) => {
        const fields = JSON.parse(readFileSync(`${folder}/${files.at(-1)}`));
        // The names aren't in the file; the board has them, in some order.
        const names = valueIn(fields.CogO).filter((cog) => String(cog).startsWith("Player_")).map((cog) => cog.slice(7));
        return { uid, names, fields, savedAt: "2026-12-23T11:00:00.000001Z" };
    };
    const from = real("old");
    const version = ({ fields }) => (into) => {
        into.CSver = fields.CSver;
        into.DoOnceREAL = fields.DoOnceREAL;
        set(into.OptLacc, 241, plain(fields.OptLacc.arrayValue.values[241]));
    };
    // Onto a new account with one character, then with ten.
    for (const count of [1, 10]) {
        const names = Array.from({ length: count }, (_, i) => `New${i}`);
        const to = account("new", names, names.map(() => 5), version(from));
        const move = plan(from, to, { gems: true, packs: true });
        assert.equal(move.refused, undefined);
        assert.deepEqual([move.characters.length, move.unknown, move.parts], [count, [], []]);
        assert.equal(brokenIn(to.fields, move.fields), undefined);
        const board = valueIn(move.fields.CogO);
        assert.equal(board.filter((cog) => String(cog).startsWith("Player_")).length, count);
        assert.equal(from.names.some((name) => JSON.stringify(move.fields).includes(`Player_${name}\\"`)), false);
        const now = { ...to, fields: { ...to.fields, ...move.fields } };
        assert.deepEqual({ ...now.fields, ...undo(to, move.fields, now) }, to.fields);
        // Again right after: nothing left to do.
        assert.deepEqual(Object.keys(plan(from, now, { gems: true, packs: true }).fields), []);
    }
    const start = await planFresh(from, usual(from));
    assert.deepEqual([start.parts, start.unknown, brokenIn(from.fields, start.fields)], [[], [], undefined]);
    assert.equal(played(from).length, 10);
});
