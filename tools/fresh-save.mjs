// Makes public/fresh-save.js, what "start fresh" writes, from the first cloud save of a brand new account:
//   node tools/fresh-save.mjs <save.json>        ({ data: { key: value } }, as the game's own Firebase connection gives it)
// Nothing of the account it came from goes in: no name, no clocks, no purchases, no server values. The save has to be from
// save version 34.05 (game v144) or later; what the game changed up to v146 is added here, read from its one-time repairs
// (N.js, DoOnceREAL 401, 404 and 412) and its start values. Run game-lists.mjs first: map kills come from its MapDetails.
import { readFileSync, writeFileSync } from "node:fs";
import maps from "../public/game/MapDetails.js";
import { OPTIONS_KEPT, ruleOf } from "../public/save-keys.js";

const { data } = JSON.parse(readFileSync(process.argv[2], "utf8"));
/* The save keeps a list inside a list as { 0: …, length }. */
const lists = (value) =>
    Array.isArray(value)
        ? value.map(lists)
        : value && typeof value === "object" && "length" in value
          ? Array.from({ length: value.length }, (_, i) => lists(value[i]))
          : value;
const isText = (value) => typeof value === "string" && /^\s*[[{]/.test(value);
const fresh = {};
for (const [key, value] of Object.entries(data).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const { rule, who } = ruleOf(key) ?? {};
    // The gem balance and the Steam achievements are things a player can ask to have reset; the rest isn't the editor's.
    if (!["moves", "gems"].includes(rule) && key !== "SteamAchieve") continue;
    if (who > 0) throw new Error("This save has more than one character.");
    // Picked when the character was made, not progress.
    if (key === "PVGender_0") continue;
    fresh[key] = isText(value) ? JSON.parse(value) : lists(value);
}
const texts = Object.keys(fresh).filter((key) => isText(data[key]));

// The character stands on the cog board by name. The game puts the account's own characters back when it loads.
fresh.CogO = fresh.CogO.map((cog) => (String(cog).startsWith("Player_") ? "Blank" : cog));
fresh.CogM = {};
// The account's own places, which a fresh start leaves anyway.
for (const slot of OPTIONS_KEPT) fresh.OptLacc[slot] = 0;

// v145: seven maps have a portal with kills now, and Research got two more lists.
for (const map of [3, 25, 33, 34, 35, 44, 45]) {
    fresh.KLA_0[map] = maps[map][0].map(Number);
    fresh.RoyalMaps[map] = [];
}
if (fresh.Research.length === 19) fresh.Research.push(Array(14).fill(0), Array(35).fill(0));
fresh.OptLacc[519] = -1;
fresh.OptLacc[672] = 100;
// v145: new lists. The game fills an empty one with its start values when it loads the save.
for (const key of ["DailyGift", "DailyGiftPlush", "ResFund"]) {
    fresh[key] ??= [];
    if (!texts.includes(key)) texts.push(key);
}

const text = JSON.stringify({ fresh, texts });
if (/Player_/.test(text)) throw new Error("A character's name is still in it.");
if (/[^\d.]1[678]\d{8}(\d{3})?(\.\d+)?[^\d.]/.test(text)) throw new Error("A clock is still in it.");
writeFileSync(
    new URL("../public/fresh-save.js", import.meta.url),
    `// Made by tools/fresh-save.mjs from the first save of a brand new account, without anything of that account. \`texts\` are\n// the keys the save keeps as text.\nexport const texts = ${JSON.stringify(texts.sort())};\nexport default ${JSON.stringify(fresh)};\n`,
);
console.log(Object.keys(fresh).length, "keys");
