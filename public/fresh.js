// Starting fresh on the same account: by system and by character, each with the values of a brand new account
// (fresh-save.js). Groups and defaults are those of the private reset tool. Names, pets, the guild and purchases
// stay. Daily Gifts stay by default too: packs add gift boxes there, and used codes are marked there. No key is ever
// removed: a save keeps the keys it has. Nothing here talks to a server or changes the save it is
// given; `fields` goes to writeFields (idleon.js), and `undo` in move.js gives the way back.
import { fits, rawOf, same, valueIn } from "./draft.js";
import { cantLoad, played } from "./move.js";
import { CHARACTER_KEYS, KNOWN_OPTIONS, OPTIONS_KEPT, OPTIONS_OF_GEMS, ruleOf } from "./save-keys.js";

const words = (text) => text.split(" ");

/** What a player can start over, in the order to show it. `keep`: stays unless asked for. */
export const SECTIONS = [
    {
        title: "Account-wide",
        groups: [
            { id: "gemshop", label: "Gem shop purchases", keep: true, keys: words(`GemItemsPurchased CYCharSlotsMTX CYAnvilTabsOwned`) },
            { id: "gems", label: "Gem balance", keep: true, keys: words(`GemsOwned`) },
            { id: "backgrounds", label: "Backgrounds", keep: true, keys: words(`BGsel BGunlocked`) },
            { id: "achievements", label: "Achievements", keys: words(`AchieveReg SteamAchieve`) },
            { id: "options", label: "Account options", keys: words(`OptLacc`) },
            { id: "tasks", label: "Tasks and merits", keys: words(`TaskZZ0 TaskZZ1 TaskZZ2 TaskZZ3 TaskZZ4 TaskZZ5`) },
            { id: "storage", label: "Storage and money bank", keys: words(`ChestOrder ChestQuantity InvStorageUsed MoneyBANK CMm CMmLENGTH`) },
            { id: "currencies", label: "Currencies and keys", keys: words(`CYAFKdoubles CYColosseumTickets CYDeliveryBoxComplete CYDeliveryBoxMisc CYDeliveryBoxStreak CYGoldPens CYSilverPens CYKeysAll CYNPC CYObolFragments CYTalentPoints CYWorldTeleports`) },
            { id: "cards", label: "Cards", keys: words(`Cards0 Cards1`) },
            { id: "starsigns", label: "Star signs", keys: words(`StarSg SSprog`) },
            { id: "minigames", label: "Minigames and colosseum", keys: words(`FamValColosseumHighscores FamValFishingToolkitOwned FamValMinigameHiscores FamValWorldSelected`) },
            { id: "bosses", label: "Bosses and dungeons", keys: words(`BossInfo DungUpg`) },
            { id: "mapbonus", label: "Map bonuses", keys: words(`MapBon`) },
            { id: "shops", label: "Shops and hints", keys: words(`ShopStock HintStatus`) },
            { id: "vault", label: "Upgrade Vault", keys: words(`UpgVault`) },
            { id: "masterclass", label: "Masterclasses", keys: words(`Grimoire Arcane Tess Compass RoyalG RoyalMaps`) },
            { id: "bubba", label: "Bubba", keys: words(`Bubba`) },
            { id: "dailygifts", label: "Daily Gifts", keep: true, keys: words(`DailyGift DailyGiftPlush`) },
        ],
    },
    {
        title: "World 1",
        groups: [
            { id: "stamps", label: "Stamps", keys: words(`StampLv StampLvM`) },
            { id: "forge", label: "Forge", keys: words(`ForgeIntProg ForgeItemOrder ForgeItemQty ForgeLV`) },
            { id: "anvil", label: "Anvil crafting", keys: words(`AnvilCraftStatus`) },
            { id: "bribes", label: "Bribes", keys: words(`BribeStatus`) },
            { id: "statues", label: "Statue tiers", keys: words(`StuG`) },
            { id: "resourcefund", label: "Resource Fund", keys: words(`ResFund`) },
        ],
    },
    {
        title: "World 2",
        groups: [
            { id: "alchemy", label: "Alchemy", keys: words(`CauldUpgLVs CauldUpgXPs CauldronBubbles CauldronInfo CauldronJobs0 CauldronJobs1 CauldronP2W`) },
            { id: "arcade", label: "Arcade", keys: words(`ArcadeUpg ArcUnclaim`) },
            { id: "postoffice", label: "Post Office", keys: words(`PostOfficeInfo0 PostOfficeInfo1 PostOfficeInfo2`) },
            { id: "obols", label: "Obols", keys: words(`ObolEqMAPz1 ObolEqMAPz2 ObolEqO1 ObolEqO2 ObolInvOr ObolInvOwn ObolInvMAP_0 ObolInvMAP_1 ObolInvMAP_2 ObolInvMAP_3`) },
            { id: "killroy", label: "Killroy", keys: words(`KRbest`) },
            { id: "weekly", label: "Weekly Bosses", keys: words(`WeeklyBoss`) },
        ],
    },
    {
        title: "World 3",
        groups: [
            { id: "construction", label: "Construction", keys: words(`Tower CogM CogO FlagP FlagU`) },
            { id: "refinery", label: "Refinery", keys: words(`Refinery`) },
            { id: "atoms", label: "Atom Collider", keys: words(`Atoms`) },
            { id: "shrines", label: "Shrines", keys: words(`Shrine`) },
            { id: "saltlick", label: "Salt Lick", keys: words(`SaltLick`) },
            { id: "printer", label: "3D Printer", keys: words(`Print PrinterXtra`) },
            { id: "worship", label: "Worship", keys: words(`TotemInfo`) },
            { id: "prayers", label: "Prayers", keys: words(`PrayOwned`) },
            { id: "equinox", label: "Equinox", keys: words(`Dream`) },
        ],
    },
    {
        title: "World 4",
        groups: [
            { id: "breeding", label: "Breeding (eggs, pets in nests, territory)", keys: words(`Breeding Pets PetsStored Territory`) },
            { id: "cooking", label: "Cooking", keys: words(`Cooking Meals CookMaster Ribbon`) },
            { id: "lab", label: "Laboratory", keys: words(`Lab`) },
            { id: "rift", label: "Rift", keys: words(`Rift`) },
        ],
    },
    {
        title: "World 5",
        groups: [
            { id: "sailing", label: "Sailing", keys: words(`Sailing Boats Captains SailChests`) },
            { id: "gaming", label: "Gaming", keys: words(`Gaming GamingSprout`) },
            { id: "divinity", label: "Divinity", keys: words(`Divinity`) },
            { id: "hole", label: "The Hole", keys: words(`Holes Jars`) },
            { id: "slab", label: "Slab", keys: words(`GreenStacks`) },
        ],
    },
    {
        title: "World 6",
        groups: [
            { id: "farming", label: "Farming", keys: words(`FarmCrop FarmPlot FarmRank FarmUpg`) },
            { id: "sneaking", label: "Sneaking", keys: words(`Ninja`) },
            { id: "summoning", label: "Summoning", keys: words(`Summon`) },
        ],
    },
    {
        title: "World 7",
        groups: [
            { id: "spelunking", label: "Spelunking", keys: words(`Spelunk`) },
            { id: "research", label: "Research", keys: words(`Research`) },
            { id: "sushi", label: "Sushi Station", keys: words(`Sushi`) },
            { id: "menagerie", label: "Menagerie", keys: words(`Menagerie`) },
        ],
    },
];
export const GROUPS = SECTIONS.flatMap((section) => section.groups);
/** The choice a player starts with: everything but what is bought, every character. */
export const usual = (save) => ({ groups: GROUPS.filter((group) => !group.keep).map((group) => group.id), characters: played(save) });

/* The account's options keep the account's own places (save-keys.js), the paid daily gems unless the gems go too, and any
   a game update added. */
function freshOptions(now, values, gems) {
    return {
        arrayValue: {
            values: now.arrayValue.values.map((own, slot) =>
                slot >= KNOWN_OPTIONS || !(slot in values) || OPTIONS_KEPT.has(slot) || (OPTIONS_OF_GEMS.has(slot) && !gems) ? own : rawOf(values[slot]),
            ),
        },
    };
}

/**
 * What starting `groups` (ids) and `characters` (positions) over writes: { fields, parts, unknown } as planMove gives
 * them, or { refused }. The first character starts at level 3 where the game would refuse to load it at 1.
 */
export async function planFresh(save, { groups = [], characters = [] } = {}) {
    const { default: fresh, texts } = await import("./fresh-save.js");
    if (!played(save).length) return { refused: { why: "never-played" } };
    const missing = characters.find((who) => !played(save).includes(who));
    if (missing !== undefined) throw new Error(`There is no character at position ${missing}.`);
    const plan = { fields: {}, parts: [], unknown: Object.keys(save.fields).filter((key) => !ruleOf(key)) };
    const put = (key, name) => {
        const value = fresh[name];
        const now = save.fields[key];
        // A key this account doesn't have yet is as good as fresh.
        if (!now) return;
        const raw = key === "OptLacc" ? freshOptions(now, value, groups.includes("gems")) : texts.includes(name) ? { stringValue: JSON.stringify(value) } : rawOf(value, false);
        if (!fits(now, raw)) plan.parts.push(key);
        else if (!same(valueIn(raw), valueIn(now), false)) plan.fields[key] = raw;
    };
    for (const id of groups) {
        const group = GROUPS.find((each) => each.id === id);
        if (!group) throw new Error(`There is no group ${id}.`);
        for (const key of group.keys) put(key, key);
    }
    for (const who of characters) for (const key of CHARACTER_KEYS) if (`${key}_0` in fresh) put(`${key}_${who}`, `${key}_0`);
    if (characters.includes(0) && cantLoad({ ...save.fields, ...plan.fields }, save.names)) {
        const levels = structuredClone(fresh.Lv0_0);
        levels[0] = 3;
        plan.fields.Lv0_0 = rawOf(levels, false);
    }
    return plan;
}
