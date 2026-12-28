// What the running game works out from a save (a highest level, points left), rebuilt one by one for the pages that show
// it. Each is the game's own rule, written again from what it reads; the name says which of the game's functions it
// follows, as "family.name" the way the pages ask for it. They read the save with the player's changes in it.
import { names, nameInPlay, pets, readValue } from "./draft.js";
import { getPlayerExpRequired } from "./player-xp.js";

/* ---------- Reading ---------- */
const N = (value) => Number(value) || 0;
let held; // what one answer read, so a rule that reads a list many times reads it once
const G = (path) => {
    if (!held.has(path)) held.set(path, readValue(path));
    return held.get(path);
};
const OLA = (slot) => G("OptionsListAccount")?.[slot];
const ofCharacter = (name, field) => G(`PlayerDATABASE.h[${name}].h.${field}`);

/* The game's lists load when a rule first reads one: it asks, the list loads, the rule runs again. */
const loaded = {};
class Needs {
    constructor(name) {
        this.name = name;
    }
}
const listProxy = (prefix) =>
    new Proxy(
        {},
        {
            get: (_, name) => {
                const key = prefix + String(name);
                if (!(key in loaded)) throw new Needs(key);
                return loaded[key];
            },
        },
    );
const L = listProxy("");
const M = listProxy("Maps.");

/* ---------- Small rules many others use ---------- */
/* Number2Letter: the game's letters for numbers, and once it runs, its tournament list's after them. */
const LETTERS = ["_", ..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const letters = () => [...LETTERS, ...L.TournyStuff.slice(0, 13).flat()];
const hasLetter = (text, index) => {
    const letter = letters()[index];
    return letter !== undefined && String(text ?? "").includes(letter) ? 1 : 0;
};
const eventShopOwned = (index) => hasLetter(OLA(311), index);
const emporium = (index) => hasLetter(G("Ninja")?.[102]?.[9], index);
const superBit = (index) => hasLetter(G("Gaming")?.[12], index);
const pack = (code) => (N(G("BundlesReceived")?.[code]) === 1 ? 1 : 0);
const log10 = (value) => (value > 0 ? Math.log10(value) : 0);
const achieved = (index) => {
    if (N(G("AchieveReg")?.[index]) !== -1) return 0;
    if ([4, 27, 37, 44, 107, 109, 117].includes(index)) return 5;
    if (index === 108) return 10;
    if ([99, 104, 112].includes(index)) return 20;
    return 1;
};

/** A pet's bonus: the account's own pets (a level-up pet gives its second number), then the ones on loan from tokens. */
function companion(id) {
    if (id === 918) return 0;
    if (id === 0 && N(G("Lv0")?.[14]) < 2) return 0;
    const db = L.CompanionDB;
    let bonus;
    const level = pets()[id];
    if (level !== undefined && db[id]) bonus = N(db[id][level === 1 ? 11 : 2]);
    for (const token of String(OLA(606) ?? "").split(",").filter(Boolean)) if (N(token) === id && db[id]) bonus = N(db[id][2]);
    return bonus ?? 0;
}

const gridBonusAllMulti = () =>
    1 +
    (companion(55) +
        5 * Math.min(1, N(G("Research")[0][173]) * companion(0)) +
        cloud(71) +
        cloud(72) +
        cloud(76) +
        sushiRogBonus(53)) /
        100;
/** A square of the Research grid: its level (`how` 1) or what it gives. */
function gridBonus(square, how = 0) {
    const research = G("Research");
    const level = N(research[0]?.[square]);
    if (how === 1) return Math.round(level);
    if (how === 2) {
        if (square === 31) return 25 * level;
        if ([67, 68, 107].includes(square)) return gridBonus(square) * (research[11]?.length ?? 0);
        if (square === 151) return OLA(500);
        if (square === 168) return gridBonus(square) * Math.floor(glimboTrades() / 100);
        return gridBonus(square);
    }
    const base = N(L.ResGridSquares[square]?.[2]) * level * Math.max(1, gridBonusAllMulti());
    const shape = N(research[1]?.[square]);
    return shape === -1 ? base : base * (1 + N(L.Research[5][shape]) / 100);
}
const glimboTrades = () => Math.round((G("Research")[12] ?? []).reduce((sum, value) => sum + N(value), 0));

const cloud = (index) => (N(G("WeeklyBoss")?.[`d_${index}`]) === -1 ? 1 : 0);
const boostQty = (index) => N(L.Research[58][index]) * N(G("Menagerie")?.[3]?.[index]);
const unlockOwned = (index) => (N(G("Menagerie")?.[2]?.[index]) >= 1 ? 1 : 0);
const legendBonus = (index) => Math.round(N(G("Spelunk")?.[18]?.[index]) * N(L.LegendTalents[index]?.[2]));
const sushiUniques = () => {
    const tiers = G("Sushi")?.[5] ?? [];
    let count = 0;
    while (count < tiers.length && N(tiers[count]) >= 0 && tiers[count] !== undefined) count += 1;
    return count;
};
const sushiRogBonus = (index) => (sushiUniques() > index ? N(L.Research[37][index]) : 0);
const jellyRogBonus = (index) => (N(G("Research")?.[7]?.[9]) > index ? N(L.Research[47][index]) : 0);
const mineheadBonusQty = (index) => (N(G("Research")?.[7]?.[4]) > index ? N(L.Research[20][index]) : 0);
const compassBonus = (index) => {
    const level = N(G("Compass")?.[0]?.[index]);
    const upgrade = L.CompassUpg[index];
    if (N(upgrade[9]) === 1) return (1 + (compassBonus(39) + compassBonus(80)) / 100) * level * N(upgrade[5]);
    if (index === 45) return level * N(upgrade[5]) * 2 ** Math.floor(level / 50);
    return level * N(upgrade[5]);
};
const armoryBonus = (index) => N(G("RoyalG")?.[2]?.[index]) * N(L.ArmoryUpg[index]?.[5]);
const saltLick = (index) => {
    const level = N(G("SaltLick")?.[index]);
    return level > 0 ? level * N(L.SaltLicks[index][3]) : 0;
};
const grimoireBonus = (index) => {
    const base = N(G("Grimoire")?.[index]) * N(L.GrimoireUpg[index]?.[5]);
    return [9, 11, 26, 36, 39, 17, 32, 45].includes(index) ? base : base * (1 + grimoireBonus(36) / 100);
};
/** An artifact's bonus when its rule is plain: its number once found, times its tier where the game says so. */
function artifactBonus(index) {
    const info = L.ArtifactInfo[index];
    const tier = N(G("Sailing")?.[3]?.[index]);
    if (!tier) return 0;
    let bonus = N(info[3]);
    const times = ["doubled", "tripled", "quadrupled", "quintupled", "sixtupled", "seventupled"];
    times.forEach((word, i) => {
        if (tier === i + 2 && info[5 + 2 * i] === `The_artifact's_main_bonus_is_${word}!`) bonus *= i + 2;
    });
    return bonus;
}
const pristine = (index) => (N(G("Ninja")?.[107]?.[index]) === 1 ? N(M.NjEQ[`NjTrP${index}`]?.[3]) : 0);
const arcaneBonus = (index) => {
    const base = N(G("Arcane")?.[index]) * N(L.ArcaneUpg[index]?.[5]);
    const plain = [3, 7, 8, 10, 13, 16, 20, 25, 26, 28, 33, 35, 39, 40, 43, 45, 48, 57, 58];
    return plain.includes(index) ? base : base * (1 + arcaneBonus(39) / 100);
};
const riftBonus = (index) => (N(G("Rift")?.[0]) >= 5 * (index + 1) ? 1 : 0);

/* ---------- The Hole (World 5), as the game's Holes() and Holes2() work them out ---------- */
const holes = (row) => G("Holes")?.[row] ?? [];
/** A building's upgrade (B_UPG) whose bonus is its plain number once bought. */
const holeBought = (index, amount) => (N(holes(13)[index]) !== 0 ? amount : 0);
const cosmoBonus = (kind, index) =>
    kind === 2 && index === 1
        ? Math.floor(Math.max(1, 3 ** N(holes(4 + kind)[index])))
        : Math.floor(N(L.CosmoUpgrades[kind]?.[index]?.[0]) * N(holes(4 + kind)[index]));
const fountainBonus = (kind, index) => {
    const marble = N(holes(32)[kind]?.[index]);
    return Math.round((marble === 0 ? 1 : 1.5 + 0.5 * marble) * N(holes(31)[kind]?.[index]) * N(L.HoleFountUPG[kind]?.[index]?.[6]));
};
const studyBolaia = (index) => {
    const level = N(holes(26)[index]);
    const per = N(L.HolesInfo[70][index]);
    if (index === 9) return level >= 1 ? 50 + level * per : 0;
    if (index === 3) return level >= 1 ? Math.min(32, 12 + level * per) : 0;
    return level * per;
};
/** A monument's (Bravery 0, Justice 1, Wisdom 2) bonus; its 10th (index 9) makes the others bigger. */
function monumentBonus(kind, index) {
    let multi = index === 9 ? 1 : 1 + monumentBonus(kind, 9) / 100 + cosmoBonus(0, 0) / 100;
    if (kind <= 2) multi *= 1 + fountainBonus(kind, 13) / 100;
    const at = 10 * kind + index;
    const level = N(holes(15)[at]);
    const per = N(L.HolesInfo[37][at]);
    return per < 30 ? level * per * Math.max(1, multi) : 0.1 * Math.ceil((level / (250 + level)) * 10 * per * Math.max(1, multi));
}
const jarBonus = (index) =>
    N(holes(24)[index]) * N(String(L.HolesInfo[67][index]).split("|")[1]) * (1 + legendBonus(29) / 100);
/** A Death Note row's kills of every character together, ranked: WorkbenchStuff("OverkillQTY") for worlds 1 to 7. */
function overkill(world) {
    let ranks = 0;
    for (const mob of L.DeathNoteMobs[world]) {
        const map = L.MapAFKtarget.indexOf(mob);
        let kills = 0;
        if (map >= 0)
            for (const name of names())
                kills += N(L.MapDetails[map][0][0]) - N(ofCharacter(name, "KillsLeft2Advance")?.[map]?.[0]);
        ranks +=
            kills < 25e3 ? 0 : kills < 1e5 ? 1 : kills < 25e4 ? 2 : kills < 5e5 ? 3 : kills < 1e6 ? 4 : kills < 5e6 ? 5
            : kills < 1e8 ? 7 : kills > 1e9 && riftBonus(3) ? 20 : 10;
    }
    return ranks;
}
/**
 * A measurement's bonus (MeasurementBonusTOTAL). ponytail: only what the Gambit's measurement (13) is counted by
 * (overkill ranks); the others count Tome and running-game numbers, add one when a page needs it.
 */
function measurementBonus(index) {
    const kind = N(L.HolesInfo[52][index]);
    if (kind !== 6) throw new Error("This measurement isn't built yet.");
    const level = N(holes(22)[index]);
    if (!level) return 0;
    const info = String(L.HolesInfo[55][index]);
    const base =
        (1 + cosmoBonus(1, 3) / 100) * (info.includes("TOT") ? (N(info.replace("TOT", "")) * level) / (100 + level) : N(info) * level);
    const found = [0, 1, 2, 3, 4, 5, 6].reduce((sum, world) => sum + overkill(world), 0) / 125;
    return base * (found < 5 ? 1 + (18 * found) / 100 : 1 + (18 * found + 8 * (found - 5)) / 100);
}
/** A Gambit bonus: the showdowns' points, times the points' multiplier (GambitPTSmulti). */
function gambitBonus(index) {
    const won = (b) => {
        const n = N(holes(11)[b + 65]);
        return (b === 0 ? 100 : 200) * (n + 3 * Math.floor(n / 10) + 10 * Math.floor(n / 60));
    };
    const multi =
        1 +
        (measurementBonus(13) +
            studyBolaia(13) +
            holeBought(78, 10) +
            monumentBonus(2, 7) +
            jarBonus(23) +
            jarBonus(30) +
            arcaneBonus(47)) /
            100;
    const points = [0, 1, 2, 3, 4, 5].reduce((sum, b) => sum + won(b), 0) * multi;
    const needed = 2000 + 1000 * (index + 1) * (1 + index / 5) * 1.26 ** index;
    if (points < needed) return 0;
    const lg = (x) => Math.log(Math.max(x, 1)) / 2.30259;
    if (index === 0) return Math.max(1, Math.ceil(Math.log2(Math.max(points, 1)) - 8 + (lg(points) - 1)));
    const [amount, scales] = String(L.HolesInfo[71][index]).split("|");
    return N(scales) === 1 ? N(amount) * lg(points) : N(amount);
}
/** Each won showdown adds to one Emperor bonus, in the game's cycle. */
const emperorTotals = () => {
    const [, amounts, cycle] = L.EmperorBon;
    const totals = amounts.map(() => 0);
    for (let fight = 0; fight < N(OLA(369)); fight++) {
        const which = N(cycle[fight % cycle.length]);
        totals[which] += N(amounts[which]);
    }
    return totals;
};
const emperorBonus = (index) => emperorTotals()[index] ?? 0;
/** The Summoning win bonuses: each won fight adds to one of them, endless fights in a cycle of 40. */
function winBonus(index) {
    const totals = Array(32).fill(0);
    const enemies = L.SummonEnemies;
    for (const fought of G("Summon")?.[1] ?? []) {
        if (String(fought).startsWith("rift")) continue;
        const enemy = enemies[0].indexOf(fought);
        if (enemy < 0) continue;
        totals[N(enemies[5][enemy]) - 1] += N(enemies[7][enemy]);
    }
    for (let fight = 0; fight < N(OLA(319)); fight++) totals[N(enemies[9][fight % 40]) - 1] += N(enemies[10][fight % 40]);
    if ([20, 22, 24, 31].includes(index)) return totals[index];
    const common = 1 + pristine(8) / 100;
    const gems = 1 + (10 * N(G("GemItemsPurchased")?.[11])) / 100;
    const tasks = Math.min(10, N(G("Tasks")?.[2]?.[5]?.[4]));
    // ponytail: the God Shard set is counted as not worn; it adds a few % while it is.
    const shared = artifactBonus(32) + tasks + achieved(379) + achieved(373) + 50 * pack("ban_i");
    if (index === 19) return 3.5 * totals[index] * common * gems * (1 + shared / 100);
    const more = shared + winBonus(31) + emperorBonus(8);
    const each = index >= 20 && index <= 33 ? 1 : 3.5;
    return each * totals[index] * common * gems * (1 + more / 100);
}

/* ---------- The rules the pages ask for ---------- */
const FORMULAS = {
    "player.inPlay": ([expected]) => {
        const name = nameInPlay();
        if (expected !== undefined && expected !== name) throw new Error("Another character is open now.");
        return name;
    },
    "player.expRequired": ([index, level]) => getPlayerExpRequired(index, level),
    // The pages ask the game to count again after a change; a save is counted when the game opens it.
    "stuff2.ResFund_BonTOT": () => 0,
    /* World 4 > Cape Vine (game v146): the free vine, the milestones, the Cathie pack's 3 and the Event Shop's. */
    "stuff2.GoldCapeVinesOwned": () => Math.round(1 + N(OLA(669)) + 3 * pack("ban_o") + eventShopOwned(69)),
    "minehead.Button_Bonuses": () => 0,

    "cookingMastery.isMasteryUnlocked": () => (N(G("Rift")?.[0]) > 58 || companion(87) > 0.1 ? 1 : 0),
    "cookingMastery.RankREQcook": ([rank]) => [0, 1, 5, 10, 25, 100, 150, 250, 500][rank] ?? 0,
    "cookingMastery.PtsLeftCook_P": () => {
        const [, rank, spent] = [null, G("CookMaster")[1], G("CookMaster")[2]];
        const used = spent.reduce((sum, value) => sum + N(value), 0);
        return Math.max(0, Math.round(N(rank[0]) + 1 + 5 * eventShopOwned(54) + 5 * companion(87) + jellyRogBonus(13) - used));
    },
    "cookingMastery.PtsLeftCook_Y": () => {
        const cook = G("CookMaster");
        const used = cook[0].reduce((sum, value) => sum + N(value), 0);
        return Math.max(
            0,
            Math.round(N(cook[1][0]) + 1 + 5 * eventShopOwned(54) + 5 * companion(87) + jellyRogBonus(5) + gridBonus(190, 1) - used),
        );
    },

    "oreMunch.foods": () => {
        const research = G("Research");
        const bonus = (m, k) => N(L.OreMunch[m][k][3]) * N(research[20]?.[5 * m + k]);
        const comma = (n) => Math.round(n).toLocaleString("en-US");
        const fill = (text, mark, value) => text.split(mark).join(value);
        return L.OreMunch.map((foods, m) =>
            foods.map((food, k) => {
                const value = bonus(m, k);
                let text = fill(String(food[4]), "{", comma(value));
                text = fill(text, "}", `${Math.round((1 + value / 100) * 100) / 100}x`);
                if (m === 0 && k === 1) {
                    const perHour =
                        (1 + companion(179) / 100) * (1 + arcade(76) / 100) * (1 + (bonus(0, 1) + bonus(2, 1) + bonus(4, 1) + bonus(6, 1)) / 100);
                    text = fill(text, "$", String(Math.round(perHour * 100) / 100));
                }
                if (m === 1 && k === 1) text = fill(text, "$", comma(1 + bonus(1, 1)));
                return { name: fill(String(food[0]), "_", " "), text: fill(text, "_", " "), rank: [0, 0, 5, 15, 25][k] ?? 0 };
            }),
        );
    },

    "summoning.VaultUpgMaxLV": ([index]) => {
        const info = L.UpgradeVault[index];
        const most = L.Research[63].includes(String(index)) ? 25 * eventShopOwned(65) : 0;
        const packs = Math.max(0, Math.min(10, 10 * N(G("BundlesReceived")?.bon_u)));
        const at = L.Research[26].indexOf(String(index));
        if (at >= 0) {
            const per = N(L.Research[29][at]) === 1 ? 1 + gridBonus(169, 1) + eventShopOwned(40) : 1;
            return Math.round(N(info[4]) + most + packs + per * N(G("Research")[12]?.[at]));
        }
        return Math.round(N(info[4]) + most + (N(info[4]) >= 2 ? packs : 0));
    },
    "atomCollider.AtomMaxLv": () => Math.round(20 + 10 * superBit(23) + compassBonus(53) + 20 * eventShopOwned(28) + boostQty(17)),
    "alchemy.CauldronLvMAX": ([kind, line, which]) => {
        if (kind === 0) return [150, 125][N(which)] ?? 100;
        if (kind === 1) return N(which) === 0 ? 100 : 80;
        if (kind === 2) return N(line) === 0 ? 15 : 45;
        return Math.max(...names().map((name) => N(ofCharacter(name, "Lv0")?.[5])));
    },
    "dream.UpgUnlocked": () => Math.round(1 + [0, 2, 5, 7, 10, 13, 17, 20, 23, 28, 31, 36].reduce((sum, i) => sum + cloud(i), 0)),
    "dream.UpgMaxLV": ([index]) => {
        const base = N(L.DreamUpg[index][2]);
        const wins = winBonus(24) + 10 * superBit(35);
        const extra = {
            3: () => 3 * cloud(6) + 4 * cloud(15),
            4: () => wins + 5 * cloud(12) + 10 * cloud(18) + 10 * cloud(34) + 10 * cloud(39),
            5: () => wins + 6 * cloud(32),
            7: () => wins,
            8: () => wins + 5 * cloud(21) + 10 * cloud(26),
            9: () => wins + 4 * cloud(25),
            10: () => wins + 4 * cloud(30),
            11: () => wins + 15 * cloud(35),
            12: () =>
                winBonus(24) +
                5 * (cloud(37) + cloud(42) + cloud(43) + cloud(47) + cloud(50) + cloud(55)) +
                6 * (cloud(58) + cloud(61)) +
                7 * cloud(64) +
                8 * cloud(75),
        }[index];
        return Math.round(base + (extra?.() ?? 0));
    },
    "dream.BarFillReq": () => {
        const done = (G("Dream") ?? []).slice(2, 16).reduce((sum, value) => sum + N(value), 0);
        return (120 + 40 * done) * 1.02 ** done;
    },
    // A building's extra max levels: construction mastery (all buildings' levels together), atoms, the Gambit.
    "workbench.ExtraMaxLvAtom": ([base, index]) => {
        const total = (G("TowerInfo") ?? []).slice(0, 27).reduce((sum, level) => sum + N(level), 0);
        const steps = [250, 500, 750, 1000, 1250, 1500, 2500];
        const mastery = (b) =>
            N(G("Rift")?.[0]) < 40
                ? 0
                : [
                      () => Math.max(0, Math.floor(total / 10)),
                      () => Math.max(0, 2 * Math.floor((total - steps[2]) / 10)),
                      () => Math.max(0, 5 * Math.floor((total - steps[4]) / 10)),
                      () => (total >= steps[1] ? 35 : 0),
                      () => (total >= steps[3] ? 100 : 0),
                      () => (total >= steps[5] ? 100 : 0),
                      () => (total >= steps[6] ? 30 : 0),
                  ][b]();
        const rog = sushiRogBonus(58) + boostQty(5);
        if (N(base) === 50) return Math.round(2 * N(G("Atoms")?.[5]) + (mastery(6) + 100 * gambitBonus(9)));
        if (N(base) === 101) return mastery(4);
        if (N(base) === 100)
            return Math.round(mastery(5) + (index >= 18 && N(G("Spelunk")?.[4]?.[6]) > index - 18 ? 100 : 0) + rog);
        if (N(base) === 15) return mastery(3);
        return 0;
    },
    "workbench.maxBookLv": () =>
        Math.round(
            125 +
                artifactBonus(21) +
                winBonus(19) +
                10 * Math.min(N(G("Atoms")?.[7]), 1) +
                Math.min(5, Math.max(0, 5 * achieved(145))) +
                saltLick(4) +
                N(L.TaskShopDesc[2][2][11]) * N(G("Tasks")?.[2]?.[2]?.[2]),
        ),
    "breeding.TotalEggCapacity": () =>
        Math.round(3 + petUpgradeBonus(2) + N(G("GemItemsPurchased")?.[119]) + N(G("Tasks")?.[2]?.[3]?.[2])),
    "breeding.PetUpgMaxLV": ([, index]) => N(L.PetUpgradeINFO[index][8]) + (N(index) === 6 ? mineheadBonusQty(3) : 0),
    "dnsm.EmperorBon": emperorTotals,
    "holes.GambitBonuses": ([index]) => gambitBonus(index),
    "game.cogName": ([id]) => cogName(id),
    "thingies.MaxEmperorAttemptStack": () => Math.round(5 + 5 * emporium(39) + 6 * N(OLA(382))),
    "thingies.DailyEmperorTries": () => Math.round(1 + N(OLA(382))),
    "thingies.LegendTalent_MaxLV": ([index]) => {
        let max = N(L.LegendTalents[index][1]);
        const groups = [
            [[2, 13, 3, 18, 5], 130],
            [[9, 23, 33, 1, 16], 131],
            [[20, 31, 19, 27, 8], 132],
            [[34, 30, 29, 6, 26], 152],
        ];
        const group = groups.find(([members]) => members.includes(N(index)));
        if (group) max = Math.floor(gridBonus(group[1], 1) + max);
        if ([35, 33, 36, 0, 20, 31, 15, 32, 6].includes(N(index)) && unlockOwned(19) === 1) max = Math.floor(3 + max);
        return max;
    },
    "farming.MarketMaxLV": ([row, column]) => {
        const base = N(L.MarketInfo[Math.round(column + 8 * row)][7]);
        return column === 0 || (row === 1 && column === 5) ? Math.floor(base) : Math.floor(gridBonus(171) + base);
    },
    "farming.LandRank5thColumnMaxLV": () => Math.round(1 + grimoireBonus(9) + Math.ceil(exoticBonus(15)) + legendBonus(3)),
    "menagerie.UnlockOwned": ([index]) => unlockOwned(index),
    "menagerie.OrganicLabelOwned": () => Math.round(boostQty(6) + 5 * eventShopOwned(61)),
    "menagerie.MineheadDoublersOwned": () => Math.round(boostQty(8) + 3 * pack("ban_l") + companion(149)),
    "menagerie.SushiDoublersOwned": () => Math.round(boostQty(10) + 3 * pack("ban_l") + companion(149)),
    "menagerie.JellyOpDoublersOwned": () => Math.round(boostQty(12) + 3 * pack("ban_l") + companion(149)),
    "menagerie.Cost": ([kind, index]) => {
        if (kind === 0) return Math.floor(N(L.Research[54][index]) + N(L.Research[53][index]) * N(G("Menagerie")[1][index]));
        if (kind === 1) return (10 + index ** 2) * Math.max(1.6, 2.5 + (index / 4) * -0.15) ** index;
        throw new Error("This cost isn't built yet.");
    },
    "menagerie.MissionProg": ([index]) => {
        const research = G("Research");
        const sum = (list) => (list ?? []).reduce((total, value) => total + N(value), 0);
        const plain = {
            0: () => names().reduce((total, name) => total + N(ofCharacter(name, "Lv0")?.[0]), 0),
            1: () => OLA(232),
            2: () => Math.round(sum(G("Spelunk")[47]) + sum(G("Spelunk")[1])),
            3: () => Object.keys(G("FarmCrop") ?? {}).length,
            4: () => OLA(319),
            6: () => Math.round(N(G("Divinity")[25]) - 10),
            7: () => G("Meals")[0][0],
            8: () => OLA(464),
            9: () => research[7][4],
            10: () => sushiUniques(),
            11: () => research[7][9],
            13: () => glimboTrades(),
            14: () => OLA(594),
            15: () => Math.round(sum(research[9])),
            17: () => research[11].length,
            19: () => G("Cards")?.[1]?.length,
            21: () => Math.round(G("GreenStacks")?.length ?? 0),
            22: () => OLA(369),
            23: () => Math.round(N(G("Holes")[11][1]) + N(G("Holes")[11][3]) + N(G("Holes")[11][5]) + N(G("Holes")[11][7])),
            24: () => Math.floor(log10(N(G("Gaming")[0]))),
            25: () => Math.round(N(OLA(262)) - 9),
            26: () => Math.round(N(OLA(279)) - 11),
            27: () => Math.round(N(G("Bubba")[1][8]) - 11),
            31: () => {
                const sigils = G("CauldronP2W")[4] ?? [];
                let total = 0;
                for (let i = 0; i < Math.ceil(sigils.length / 2); i++) total += N(sigils[1 + 2 * i]) + 1;
                return Math.round(total);
            },
            33: () => OLA(670),
        }[index];
        if (!plain) throw new Error("This mission's progress isn't built yet.");
        return plain();
    },
    // The vials' bonuses as CauldronStats("VialBonus") gives them: vial mastery (2% per maxed vial once the Rift is past
    // 34) and the Vault's boost. ponytail: the lab's doubling and this week's vote are left out, so a total like the Post
    // Office's box points can be low. The lab doubles once the Chemistry Set is joined to the lab's chain, which the
    // game works out from where everyone stands and how far each reaches (meals, cards, chips, divinity links); the
    // save holds no joined-or-not. The vote's number comes from the server.
    "alchemy.vials": ([kind]) => {
        const levels = G("CauldronInfo")?.[4] ?? [];
        // The game counts every vial but the 42nd (index 41) at level 13 or more.
        const maxed = L.AlchemyDescription[4].filter((_, index) => index !== 41 && N(levels[index]) >= 13).length;
        const mastery = N(G("Rift")?.[0]) > 34 ? 2 * maxed : 0;
        const boost = 1 + (mastery + N(G("UpgVault")?.[42]) * N(L.UpgradeVault[42][5])) / 100;
        let total = 0;
        L.AlchemyDescription[4].forEach((vial, index) => {
            if (String(vial[11]) !== kind) return;
            total += boost * arbitrary(String(vial[3]), N(vial[1]), N(vial[2]), N(G("CauldronInfo")?.[4]?.[index]));
        });
        return total;
    },
    "royal.resourceNames": () => {
        const named = ["Wheat", "Berries", "Sticks", "Spider webs"];
        return Array.from({ length: 70 }, (_, r) => named[r] ?? `W${Math.floor(r / 10) + 1} resource ${(r % 10) + 1}`);
    },
    // Every part of the game's Dreamstuff("BarFillRate") but two. ponytail: this week's vote (the server's number) and
    // the lore bonus (it grows with the Tome's score, which the game works out while it runs) are left out, and the
    // vials' part leaves out the lab's doubling (see "alchemy.vials"), so it can be low.
    "dream.BarFillRate": () => {
        const extra = [[3, 10], [9, 15], [14, 20], [19, 25], [22, 30], [24, 35], [29, 40], [38, 60], [40, 65], [44, 75], [46, 90], [48, 100],
            [51, 120], [54, 150], [56, 160], [57, 170], [60, 185], [62, 190], [63, 195], [65, 200], [68, 220], [74, 250]]
            .reduce((sum, [i, by]) => sum + by * cloud(i), 0);
        const vials = FORMULAS["alchemy.vials"](["EqBar"]);
        return (
            60 *
            (1 + Math.max(0, Math.min(0.5, 0.5 * N(G("BundlesReceived")?.bun_q)))) *
            (1 + gridBonus(86) / 100) *
            (1 + companion(15)) *
            (1 + cosmoBonus(2, 5) / 100) *
            (1 + 0.5 * eventShopOwned(3)) *
            (1 + legendBonus(35) / 100) *
            (1 + N(OLA(320)) / 10) *
            (1 + arcaneBonus(37) / 100) *
            (1 + armoryBonus(76) / 100) *
            (1 + (3 * cloud(45)) / 100) *
            (1 + (N(L.OreMunch[0][3][3]) * N(G("Research")[20]?.[3])) / 100) *
            (1 + (5 * cloud(49)) / 100) *
            (1 + (6 * cloud(52)) / 100) *
            (1 + (7 * cloud(59)) / 100) *
            (1 + (7 * cloud(67)) / 100) *
            (1 + (vials + extra + arcade(41) + emperorBonus(5)) / 100)
        );
    },
    "royal.outpostRules": () => ({
        worlds: Math.round(1 + [2, 3, 4, 5, 6, 7, 8].reduce((sum, i) => sum + armoryBonus(i), 0)),
        tool: armoryBonus(31) === 1 ? null : String(L.ArmoryUpg[31][0]).replace(/_/g, " "),
        killReq: (G("RoyalMaps") ?? []).map((row, map) => (unbuiltOutpost(row, map) ? outpostKills(map) : null)),
    }),
};
const arcade = (index) => {
    const info = L.ArcadeShopInfo[index];
    const level = N(G("ArcadeUpg")?.[index]);
    let times = level === 101 ? 2 : level === 102 ? 6 : 1;
    if (companion(27) === 1) times *= 2;
    return times * arbitrary(String(info[3]), N(info[1]), N(info[2]), level);
};
/** The game's shapes for how a bonus grows with its level. */
function arbitrary(kind, a, b, level) {
    switch (kind) {
        case "add":
            return b !== 0 ? (((a + b) / b + 0.5 * (level - 1)) / (a / b)) * level * a : a * level;
        case "decay":
            return (a * level) / (level + b);
        case "decayMulti":
            return 1 + (a * level) / (level + b);
        case "bigBase":
            return a + b * level;
        case "intervalAdd":
            return a + Math.floor(level / b);
        default:
            return 0;
    }
}
const petUpgradeBonus = (index) => {
    const level = N(G("Breeding")?.[2]?.[index]);
    if (index === 11) return Math.ceil(12 * level ** 0.698);
    const lucky = Math.min(2, Math.max(1, 1 + 0.1 * achieved(221)));
    return [level, 4 * level, level, 25 * level, level, (1 + 0.25 * level) * lucky, 6 * level, 1 + 0.15 * level, 1 + 2 * level, 1 + 0.02 * level, 10 * level, 0, 5 * level][index] ?? 0;
};
function exoticBonus(index) {
    const info = L.MarketExoticInfo;
    const upgrades = G("FarmUpg") ?? [];
    const doubled = G("Spelunk")?.[50] ?? [];
    const level = N(upgrades[20 + index]);
    let bonus = N(info[index][4]) === 1 ? N(info[index][3]) * (level / (1000 + level)) : N(info[index][3]) * level;
    if (doubled.map(Number).includes(index)) bonus *= 2;
    if (index === 39) bonus = Math.min(50, bonus);
    return bonus;
}
const NO_OUTPOST = [120, 216, 306, 41, 39, 43, 8, 9];
const hasOutpost = (map) => {
    if (NO_OUTPOST.includes(map) || map % 50 === 0) return 0;
    return map in M.NonAFKscreens || N(L.MapDetails[map]?.[2]?.[0]) === 9999 ? 0 : 1;
};
const unbuiltOutpost = (row, map) =>
    (Array.isArray(row) ? row.length : 0) === 1 || ((row?.length ?? 0) === 0 && map < L.MapDetails.length && hasOutpost(map) === 1);
const outpostKills = (map) => {
    const fixed = M.RG_KillReq[String(map)];
    if (fixed !== undefined) return fixed;
    const band = Math.floor(map / 50);
    return 3 * (25 + 5 * map + N(L.MapDetails[map][0][0]) * (1.3 - 0.01 * band) ** (0.2 * (map - 50 * band)) * 4 ** band * (1 + 29 * Math.min(1, band)));
};

/* ---------- Storage: inventory bags and storage chests (the injector's helpers/storageSlots.js) ---------- */
// A deleted entry stays in the draft as undefined, so "used" means a value, not a key.
const used = (map, id) => map?.[id] !== undefined && map?.[id] !== null;
const totalOf = (map) => Object.values(map ?? {}).reduce((sum, value) => sum + N(value), 0);
const vaultBonus = (index) => N(G("UpgVault")?.[index]) * N(L.UpgradeVault[index][5]);
// The game's Thingies("ExtraStorage") and ("ExtraInventory").
const extraStorage = () =>
    Math.round(12 * eventShopOwned(10) + 16 * eventShopOwned(11) + vaultBonus(33) + 22 * pack("bon_x") + 27 * pack("bon_y"));
const extraInventory = () =>
    Math.round(3 * eventShopOwned(12) + 8 * pack("bon_f") + 15 * pack("bon_x") + 19 * pack("bon_y") + 2 * eventShopOwned(59));
/* The sizes the game works out when a character loads (ChestSlotsOwned, InventorySlotsOwned): the save keeps neither. */
const chestSize = () =>
    54 +
    totalOf(G("InvStorageUsed")) +
    2 * N(G("TowerInfo")?.[4]) +
    8 * pack("bun_i") +
    16 * pack("bun_c") +
    20 * pack("bon_a") +
    9 * N(G("GemItemsPurchased")?.[109]) +
    extraStorage();
const uncappedInventory = (name) => 16 + extraInventory() + totalOf(ofCharacter(name, "InvBagsUsed")) + 5 * pack("bun_i");
// Used by one character, these go to every character, so they're on or off for all together.
const SHARED_BAGS = [20, 21, 22, 23, 24, 25, 112];
// The bags a task board merit gives every character while the first one has them: ID -> the merit's level.
const MERIT_BAGS = { 0: 1, 1: 1, 2: 2, 4: 3, 5: 4, 7: 5 };
/** Every bag or chest the game has out, by its Capacity screen (PlayerCapacities: [ID, "1" once out, item]). */
const storageItems = (kind) =>
    L.PlayerCapacities[kind === "bags" ? 0 : 1]
        .filter(([, out]) => N(out) === 1)
        .map(([, , item]) => {
            const id = N(L.items[item].ID);
            return {
                item,
                id,
                name: String(L.items[item].displayName).replace(/[_|]/g, " "),
                slots: N(L.items[item].lvReqToCraft),
                value: L.items[item].lvReqToCraft,
                shared: kind === "bags" && SHARED_BAGS.includes(id),
            };
        });
/** Why the game would give this bag of `name` back after it's switched off, or null. */
function bagStays(id, name) {
    // At PLAY the game writes the first n of 20 to 25 again, n being how many the gem shop sold.
    if (id >= 20 && id <= 25 && N(G("GemItemsPurchased")?.[55]) > id - 20) return "Bought in the gem shop. The game adds it back.";
    const first = names()[0];
    const merit = id in MERIT_BAGS && N(G("Tasks[2]")?.[0]?.[0]) >= MERIT_BAGS[id];
    if (merit && first !== name && used(ofCharacter(first, "InvBagsUsed"), id))
        return `A merit gives it to everyone while ${first} has it. Switch it off there first.`;
    return null;
}
Object.assign(FORMULAS, {
    "storage.items": ([kind]) => storageItems(kind),
    "storage.chestSize": () => chestSize(),
    "storage.inventorySize": ([name]) => Math.min(112, uncappedInventory(name)),
    "storage.bagStays": ([id, name]) => bagStays(id, name),
    /* Account > Storage: the bags of the character the editor shows, and the shared chests. */
    "storage.status": () => {
        const character = nameInPlay();
        const bags = ofCharacter(character, "InvBagsUsed");
        const chests = G("InvStorageUsed");
        const rows = (kind, map, more = () => ({})) =>
            storageItems(kind).map(({ id, item, name, slots }) => ({
                item,
                name,
                slots: used(map, id) ? N(map[id]) : slots,
                used: used(map, id),
                ...more(id, used(map, id)),
            }));
        const uncapped = uncappedInventory(character);
        return {
            character,
            bags: {
                items: rows("bags", bags, (id, on) => ({ shared: SHARED_BAGS.includes(id), stays: on ? bagStays(id, character) : null })),
                size: Math.min(112, uncapped),
                uncapped,
                everyone: names().every((name) => storageItems("bags").every(({ id }) => used(ofCharacter(name, "InvBagsUsed"), id))),
            },
            chests: { items: rows("chests", chests), size: chestSize() },
        };
    },
});

/* ---------- What single upgrades give now ---------- */
const PLAIN_VAULT = [32, 1, 6, 7, 8, 9, 13, 33, 36, 40, 42, 43, 44, 49, 51, 52, 53, 57, 61, 89, 64, 70, 73, 74, 76, 79, 85, 86, 88];
const vaultUpgrade = (index) => {
    const level = N(G("UpgVault")?.[index]);
    const base = level * N(L.UpgradeVault[index]?.[5]);
    const over = (...steps) => steps.reduce((sum, [from, times]) => sum + times * Math.max(0, level - from), 0);
    if (PLAIN_VAULT.includes(index)) return base;
    if (index === 0) return (base + over([25, 1], [50, 1], [100, 1])) * (1 + vaultUpgrade(32) / 100);
    if (index === 60)
        return (base + over([25, 1], [50, 1], [100, 2], [200, 3], [300, 5], [400, 7], [450, 10])) * (1 + Math.floor(level / 25) / 5) * (1 + vaultUpgrade(61) / 100);
    return base * (1 + vaultUpgrade(index < 32 ? 32 : index < 61 ? 61 : 89) / 100);
};
const coralKidBonus = (index) => {
    const level = N(OLA(index < 6 ? 427 + index : 610 + index));
    return (
        [10 * level, 2 * level, (20 * level) / (25 + level), level, 2 * level, (100 * level) / (40 + level), 100 * level, 10 * level, 50 * level, (125 * level) / (100 + level), 5 * level, level].map(
            (bonus, i) => ([0, 2, 5].includes(i) ? bonus : Math.round(bonus)),
        )[index] ?? 0
    );
};
/* The farm's markets: an upgrade's bonus, and how many crops the farm has over each of its steps. */
const marketBonus = (index) => N(G("FarmUpg")?.[2 + index]) * N(L.MarketInfo[index][8]);
const cropsOver = (amount) => Object.values(G("FarmCrop") ?? {}).filter((held) => N(held) >= amount).length;
const growthRate = () => {
    const all = Math.max(1, 1 + (marketBonus(15) * cropsOver(1e5)) / 100);
    const nightly = all * (1 + (marketBonus(10) * cropsOver(1000)) / 100);
    return nightly * (1 + (marketBonus(2) + N(FORMULAS["alchemy.vials"](["6FarmSpd"])) + exoticBonus(30)) / 100) * (1 + winBonus(2) / 100);
};
const gemstone = (index) => {
    const level = N(OLA(233 + index));
    if (level < 0.5) return 0;
    const gem = M.NjEQ[`NjGem${index}`];
    const base = N(gem[3]) + N(gem[5]) * (level / (1000 + level));
    return index === 5 ? base : base * (1 + gemstone(5) / 100);
};
const paletteBonus = (index) => {
    const level = N(G("Spelunk")?.[9]?.[index]);
    const [, , , , most, slows] = L.GamingPalette[index];
    return N(slows) === 1 ? (level / (level + 25)) * N(most) : level * N(most);
};
/* The best level a ninja finds an item at, by its Knowledge upgrade. ponytail: without the Gold Charm's and a talent's
   part, so it can be a little low; an item over it keeps its level. */
const ninjaLevel = (index) => {
    const own = (N(G("Ninja")?.[103]?.[index]) + N(G("Menagerie")?.[7]?.[index])) * N(L.NinjaUpg[index][5]);
    const lore = N(G("Ninja")?.[103]?.[3]);
    if (index === 11) return Math.round(own + lore * N(OLA(231)) + Math.ceil(gemstone(7)) + Math.floor(paletteBonus(30) + vaultUpgrade(88) + 100 * cloud(53)));
    if ([6, 7, 10, 12].includes(index)) return own + (lore + N(G("Menagerie")?.[7]?.[index])) * N(OLA(231));
    return own;
};
/* What the anvil's points talent gives per ten levels. ponytail: only while it isn't learned; its bonus levels from
   elsewhere aren't worked out, and the page then shows no points left. */
const anvilTalent = () => {
    if (N(G("SkillLevels")?.[281]) > 0) throw new Error("Only the running game counts this.");
    return 0;
};
Object.assign(FORMULAS, {
    "summoning.VaultUpgBonus": ([index]) => vaultUpgrade(index),
    "breeding.PetUpgBONUS": ([index]) => petUpgradeBonus(index),
    "breeding.FenceYardSlots": () => Math.round(5 + N(G("Breeding")?.[2]?.[4]) + 2 * N(G("GemItemsPurchased")?.[125])),
    "thingies.CoralKidUpgBonus": ([index]) => coralKidBonus(index),
    "menagerie.CK_NonDivHourTime": () => Math.max(0, Math.min(1, coralKidBonus(9) / 100)),
    "divinity.BlessingMaxLV": () => Math.round(100 + coralKidBonus(1) + mineheadBonusQty(9) + vaultUpgrade(76) + jellyRogBonus(49) + jellyRogBonus(63)),
    "farming.GrowthRate": growthRate,
    // The Medal seed's plant grows by the farm's own speed.
    "farming.GrowthReq": ([plot]) => {
        const seed = N(G("FarmPlot")[plot][0]);
        return seed === 6 ? 25200 * growthRate() : 14400 * 1.5 ** seed;
    },
    "farming.CropsOnVine": () => Math.floor(1 + Math.random() + (marketBonus(1) + 20 * N(G("GemItemsPurchased")?.[139]) + exoticBonus(31) + exoticBonus(32) + exoticBonus(33)) / 100),
    // The game counts its exotic bonuses again after a change; a save is counted when the game opens it.
    "farming.ExoticBonusQTY": () => 0,
    "ninja.InvSpace": () => 39,
    "ninja.NLbonuses": ([index]) => ninjaLevel(index),
    "talent.1": anvilTalent,
    // Too many of the game's running bonuses in it: the page says nothing instead.
    "menagerie.LumiGainRate": () => undefined,
    /* Event Shop: what an item gives once when it is bought (the injector's helpers/eventShop.js). */
    "eventShop.gifts": () => shopGifts().map(({ index, gives }) => ({ index, gives, given: false })),
    "eventShop.plan": ([indexes]) => {
        const held = String(OLA(311) ?? "");
        const [writes, given, left] = [[], [], []];
        let owned = "";
        for (const index of new Set(indexes)) {
            const letter = letters()[index];
            if (held.includes(letter)) continue;
            const gift = shopGifts().find((each) => each.index === index);
            if (gift) {
                const now = Number(readValue(gift.path) ?? NaN);
                if (!Number.isFinite(now)) {
                    left.push({ index, gives: gift.gives });
                    continue;
                }
                writes.push({ path: gift.path, value: Math.round(now + gift.amount) });
                given.push(`${gift.amount} ${gift.gives}`);
            }
            owned += letter;
        }
        if (owned) writes.push({ path: "OptionsListAccount[311]", value: held + owned });
        return { writes, given, left };
    },
});
const SHOP_GIFTS = [
    { item: "6_Star_Cardifiers", path: "OptionsListAccount[602]", amount: 8, gives: "cardifiers" },
    { item: "Menagerie_Shell", path: "Menagerie[0][1]", amount: 5, gives: "Shells" },
    { item: "Omega_Balls", path: "OptionsListAccount[625]", amount: 10, gives: "Omega Balls" },
];
const shopGifts = () => {
    const list = L.NinjaInfo[39];
    return Array.from({ length: Math.floor(list.length / 2) }, (_, index) => ({ index, ...SHOP_GIFTS.find(({ item }) => String(list[2 * index]).startsWith(`${item}_@`)) })).filter(({ gives }) => gives);
};

export const letterList = () => compute("game", "letters", []);
FORMULAS["game.letters"] = letters;

/** Works out one of the rules above on the save with the player's changes. */
/** A cog's name from its code ("CogSqa3" is "Tiny_T4_Flaggy_Cog"), as the game's RunCodeOfType gives it. */
function cogName(id) {
    id = String(id);
    if (!id.includes("Cog")) return "NONE";
    const kind = id.charAt(3);
    const gems = ["Topaz_", "Ruby_", "Amethyst_", "Garnet_", "Emerald_", "Bluegem_"];
    const prefix =
        { 0: "Nooby_", 1: "Decent_", 2: "Superb_", 3: "Ulti_", Z: "Yin_", Y: "Yang_", S: "Tiny_" }[kind] ??
        (kind === "C" ? gems[Number(id.replace("CogCry", "")) | 0] : "Glitched_");
    const own = letters();
    if (kind === "C" || kind === "Y") return `${prefix}Cog`;
    if (kind === "S") {
        const what = ["Flaggy", "Build", "XP"][own.indexOf(id.charAt(5))];
        return `${prefix}T${Math.round(Number(id.substring(6))) + 1}_${what ? `${what}_` : ""}Cog`;
    }
    const pair = id.substring(4, 6);
    if (own.includes(id.charAt(5)))
        return prefix + ({ ad: "Adjay_", di: "Diggle_", le: "Leff_", ri: "Rite_", up: "Uppy_", do: "Downer_", cn: "Sniper_", co: "Collumm_", ro: "Rowow_" }[pair] ?? "Omni_") + "Cog";
    return prefix + ({ A0: "", A1: "Average_", A2: "Spur_", A3: "Stacked_", A4: "Deckered_", B0: "Double_", B1: "Trips_", B2: "Trabble_", B3: "Quad_", B4: "Penta_" }[pair] ?? "Mongo_") + "Cog";
}

export async function compute(family, name, args) {
    if (family === "runCodeType") return compute("game", "cogName", [name]);
    const formula = FORMULAS[`${family}.${name}`];
    if (!formula) throw new Error(`"${family}.${name}" isn't built yet.`);
    for (;;) {
        held = new Map();
        try {
            return formula(args);
        } catch (error) {
            if (!(error instanceof Needs)) throw error;
            const file = error.name;
            loaded[file] = structuredClone((await import(`./game/${file}.js`)).default);
            const list = loaded[file];
            // The game's maps come wrapped in "h".
            if (file.startsWith("Maps.") && list?.h) loaded[file] = list.h;
        }
    }
}
