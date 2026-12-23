// Moving a save to another account of the same player: from the two saves to the exact keys to write. Nothing here talks
// to a server or changes the saves it is given; `fields` goes to writeFields (idleon.js), and `undo` gives the way back.
// What happens to each key is in save-keys.js. Saves are as readSave gives them: { uid, names, fields, savedAt }.
import { banNote, fits, overNow, paidGems, plain, rawOf, same, valueIn } from "./draft.js";
import { KNOWN_OPTIONS, OPTIONS_KEPT, OPTIONS_OF_GEMS, OPTIONS_OF_PETS, ruleOf } from "./save-keys.js";

const number = (raw) => Number(plain(raw));
const options = (fields) => fields?.OptLacc?.arrayValue?.values ?? [];
const option = (fields, slot) => number(options(fields)[slot]);
const PLAYER = "Player_";
/** In the form the save keeps the key in: text for JSON, else the server's own. */
const like = (raw, value) => ("stringValue" in raw ? { stringValue: JSON.stringify(value) } : rawOf(value, !raw.arrayValue));

/** The characters a save has, by position. One that was made but never played has a name and nothing in the save. */
export const played = (save) =>
    Object.keys(save?.fields ?? {})
        .map((key) => /^CharSAVED_(\d+)$/.exec(key)?.[1])
        .filter(Boolean)
        .map(Number)
        .sort((a, b) => a - b);

/**
 * How long to wait, in ms, until a save has been quiet long enough to say its game is closed: an open game saves about
 * every 4 minutes. 0 means as closed as a site can tell; it can't prove it (a game without a connection saves nothing).
 * `ours`: the `savedAt` this site's own last save gave, which is no sign of a game.
 */
export const QUIET = 5 * 60 * 1000;
export const waitForQuiet = (save, { now = Date.now(), ours } = {}) =>
    save.savedAt === ours ? 0 : Math.max(0, Math.min(QUIET, Date.parse(save.savedAt) + QUIET - now)) || 0;

/**
 * The game's Play button refuses an account with two or more characters whose first one is below level 3 while all their
 * levels together are below 500 (N.js, _event_PLAY).
 */
export function cantLoad(fields, names) {
    const who = played({ fields });
    const level = (i) => Number(valueIn(fields[`Lv0_${i}`])?.[0]) || 0;
    return Math.max(who.length, names.length) > 1 && level(0) < 3 && who.reduce((sum, i) => sum + level(i), 0) < 500;
}

/** Why a save can't move, or undefined: { why, … } with what a screen needs to explain it. */
function refusal(from, to, now, ours) {
    if (from?.uid && from.uid === to?.uid) return { why: "same-account" };
    if (!played(from).length || !options(from.fields).length) return { why: "source-empty" };
    // The game makes the save after the tutorial of the first character.
    if (!played(to).length || !options(to.fields).length) return { why: "never-played" };
    if (option(from.fields, 26) !== 0 || option(from.fields, 68) !== 0) return { why: "source-flagged" };
    // The game's one-time repairs go by number: old values under a newer number would never get them.
    const version = ({ fields }) => ({ save: number(fields.CSver), repairs: number(fields.DoOnceREAL), game: option(fields, 241) });
    const [was, is] = [version(from), version(to)];
    if (Object.keys(is).some((part) => !(was[part] === is[part]))) return { why: "versions-differ", from: was, to: is };
    const wait = waitForQuiet(to, { now, ours });
    if (wait) return { why: "target-open", wait };
    return undefined;
}

/* Bought counts, place by place: what either account bought stays bought. */
const most = (a, b) => (Array.isArray(a) ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => Math.max(Number(a[i] ?? 0), Number(b[i] ?? 0))) : Math.max(Number(a), Number(b)));
const BOUGHT_COUNTS = new Set(["GemItemsPurchased", "CYCharSlotsMTX", "CYAnvilTabsOwned"]);

/* The options one by one: the target's own places stay, and a place nobody knows is said and left. */
function movedOptions(from, to, gems, unknown) {
    const theirs = options(from.fields);
    const values = options(to.fields).map((own, slot) => {
        if (slot >= KNOWN_OPTIONS) {
            if (slot in theirs && !same(plain(own), plain(theirs[slot]))) unknown.push(`OptLacc[${slot}]`);
            return own;
        }
        const stays = OPTIONS_KEPT.has(slot) || OPTIONS_OF_PETS.has(slot) || (OPTIONS_OF_GEMS.has(slot) && !gems);
        return stays || !(slot in theirs) ? own : theirs[slot];
    });
    return { arrayValue: { values } };
}

/*
 * The cog board holds characters by name. Each old name becomes the target's name at the same position; one with no
 * character there yet leaves its place empty, as the game does with a name it doesn't know (and its numbers with it).
 */
function movedBoard(from, to, who) {
    const cogs = valueIn(from.fields.CogO);
    const stats = { ...valueIn(from.fields.CogM) };
    cogs.forEach((cog, i) => {
        if (!String(cog).startsWith(PLAYER)) return;
        const position = from.names.indexOf(cog.slice(PLAYER.length));
        if (who.includes(position)) return void (cogs[i] = PLAYER + to.names[position]);
        cogs[i] = "Blank";
        delete stats[i];
    });
    return { cogs, stats };
}
/* The second round: the characters made since go where they stood on the old board, if that place is still free. */
function joinedBoard(from, to, who) {
    const old = valueIn(from.fields.CogO);
    const oldStats = valueIn(from.fields.CogM);
    const cogs = valueIn(to.fields.CogO);
    const stats = { ...valueIn(to.fields.CogM) };
    for (const position of who) {
        const place = old.indexOf(PLAYER + from.names[position]);
        const name = PLAYER + to.names[position];
        if (place < 0 || cogs[place] !== "Blank") continue;
        // The game put them on the shelf when they first played.
        const shelf = cogs.indexOf(name);
        if (shelf >= 0) {
            cogs[shelf] = "Blank";
            delete stats[shelf];
        }
        cogs[place] = name;
        if (oldStats[place]) stats[place] = oldStats[place];
    }
    return { cogs, stats };
}

/**
 * What moving `from` onto `to` writes. The player's choices: `gems` (the balance and the paid daily gems still to come)
 * and `packs`, both off unless asked for; gem shop buys always come along.
 *
 * `moved` is how many characters came along in an earlier round. With it, only the characters made since move: what the
 * player did with the account in between stays.
 *
 * Gives { refused } or:
 *   fields      key -> raw value, only what really changes
 *   characters  the positions that come along
 *   waiting     positions of the old account the target has no played character for yet
 *   own         the target's further characters, left as they are
 *   parts       keys left out: the target's save doesn't have them, or in another form
 *   unknown     keys and options without a rule (a game update), left alone in both saves
 *   packsLeft   packs of the old account that don't come along (their extra slots don't either)
 *   gemsLost    how many gems of the target the old account's balance replaces
 *   overLimits  places whose value the game shadowbans for
 */
export function planMove(from, to, { gems = false, packs = false, moved = 0, now, ours } = {}) {
    const refused = refusal(from, to, now, ours);
    if (refused) return { refused };
    const here = played(to).filter((who) => to.names[who] !== undefined);
    const there = played(from);
    const characters = there.filter((who) => who >= moved && here.includes(who));
    const again = moved > 0;
    const plan = {
        fields: {},
        characters,
        waiting: there.filter((who) => !here.includes(who)),
        own: here.filter((who) => !there.includes(who)),
        parts: [],
        unknown: [...new Set([...Object.keys(from.fields), ...Object.keys(to.fields)])].filter((key) => !ruleOf(key)),
        packsLeft: [],
        gemsLost: 0,
        overLimits: [],
    };
    const put = (key, raw) => {
        if (!same(valueIn(raw), valueIn(to.fields[key]), false)) plan.fields[key] = raw;
    };
    const board = ["CogO", "CogM"].every((key) => fits(to.fields[key], from.fields[key]))
        ? again
            ? joinedBoard(from, to, characters)
            : movedBoard(from, to, characters)
        : undefined;
    for (const [key, raw] of Object.entries(from.fields)) {
        const { rule, who } = ruleOf(key) ?? {};
        if (!["moves", "gems", "packs"].includes(rule)) continue;
        if (who === undefined ? again && !/^Cog[OM]$/.test(key) : !characters.includes(who)) continue;
        const own = to.fields[key];
        if (!fits(own, raw) || (/^Cog[OM]$/.test(key) && !board)) {
            plan.parts.push(key);
        } else if (key === "OptLacc") {
            put(key, movedOptions(from, to, gems, plan.unknown));
        } else if (key === "CogO") {
            put(key, like(own, board.cogs));
        } else if (key === "CogM") {
            put(key, like(own, board.stats));
        } else if (BOUGHT_COUNTS.has(key)) {
            put(key, like(own, most(valueIn(raw), valueIn(own))));
        } else if (rule === "packs") {
            const [theirs, mine] = [valueIn(raw), valueIn(own)];
            const more = Object.keys(theirs).filter((code) => Number(theirs[code]) === 1 && Number(mine[code]) !== 1);
            if (packs) put(key, like(own, { ...mine, ...Object.fromEntries(more.map((code) => [code, 1])) }));
            else plan.packsLeft = more;
        } else if (rule === "gems") {
            if (!gems) continue;
            plan.gemsLost = number(own);
            put(key, raw);
        } else put(key, raw);
    }
    if (cantLoad({ ...to.fields, ...plan.fields }, to.names)) return { refused: { why: "first-level" } };
    for (const [key, raw] of Object.entries(plan.fields)) {
        const value = valueIn(raw);
        const places = Array.isArray(value) ? value.flatMap((entry, i) => (Array.isArray(entry) ? entry.map((_, j) => [`${key}[${i}][${j}]`, entry[j]]) : [[`${key}[${i}]`, entry]])) : [[key, value]];
        for (const [path, each] of places) if (banNote(path, each)) plan.overLimits.push(path);
    }
    return plan;
}

/**
 * The way back from a move or a fresh start: the keys it wrote, as `before` had them, over `now`, the save read just
 * now. What was bought in between stays, and so do the game's own marks. Packs the move brought go again.
 */
export function undo(before, written, now) {
    const fields = {};
    for (const key of Object.keys(written)) {
        const was = before.fields[key];
        let raw = was;
        if (key === "BundlesReceived") {
            const [then, brought] = [valueIn(was), valueIn(written[key])];
            const since = Object.entries(valueIn(now.fields[key])).filter(([code, n]) => Number(n) > Number(then[code] ?? 0) && Number(n) > Number(brought[code] ?? 0));
            if (since.length) raw = like(was, { ...then, ...Object.fromEntries(since) });
        } else raw = overNow(now.fields, key, was).raw ?? was;
        const paid = key === "GemsOwned" ? paidGems(now.fields) - paidGems(before.fields) : 0;
        if (paid > 0) raw = rawOf(valueIn(raw) + paid);
        if (!same(valueIn(raw), valueIn(now.fields[key]), false)) fields[key] = raw;
    }
    return fields;
}
