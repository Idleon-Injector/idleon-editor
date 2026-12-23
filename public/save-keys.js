// Every key of the game's cloud save, with what happens to it when a save moves to another account. The game's own list of
// keys is in tools/save-keys.json (tools/game-lists.mjs reads it from the game's file): a key the game adds has to get a
// rule here first, or save-keys.test.mjs fails. Until then a move reports it and leaves it alone.
//
//   moves  comes along (move.js has the few that need more than a copy)
//   stays  the target keeps its own
//   never  nothing the editor does may write it: purchases, clocks, the save's own marks
//   gems   comes along only when the player picks gems
//   packs  comes along only when the player picks packs

const words = (text) => text.trim().split(/\s+/);

const ACCOUNT_MOVES = words(`
    AchieveReg AnvilCraftStatus ArcUnclaim ArcadeUpg Arcane Atoms BGsel BGunlocked Boats BossInfo Breeding BribeStatus Bubba
    CMm CMmLENGTH CYAFKdoubles CYAnvilTabsOwned CYCharSlotsMTX CYColosseumTickets CYDeliveryBoxComplete CYDeliveryBoxMisc
    CYDeliveryBoxStreak CYGoldPens CYKeysAll CYNPC CYObolFragments CYSilverPens CYTalentPoints CYWorldTeleports Captains
    Cards0 Cards1 CauldUpgLVs CauldUpgXPs CauldronBubbles CauldronInfo CauldronJobs0 CauldronJobs1 CauldronP2W ChestOrder
    ChestQuantity CogM CogO Compass CookMaster Cooking DailyGift DailyGiftPlush Divinity Dream DungUpg
    FamValColosseumHighscores FamValFishingToolkitOwned FamValMinigameHiscores FamValWorldSelected FarmCrop FarmPlot FarmRank
    FarmUpg FlagP FlagU ForgeIntProg ForgeItemOrder ForgeItemQty ForgeLV Gaming GamingSprout GemItemsPurchased GreenStacks
    Grimoire HintStatus Holes InvStorageUsed Jars KRbest Lab MapBon Meals Menagerie MoneyBANK Ninja ObolEqMAPz1 ObolEqMAPz2
    ObolEqO1 ObolEqO2 ObolInvMAP_0 ObolInvMAP_1 ObolInvMAP_2 ObolInvMAP_3 ObolInvOr ObolInvOwn OptLacc Pets PetsStored
    PostOfficeInfo0 PostOfficeInfo1 PostOfficeInfo2 PrayOwned Print PrinterXtra Refinery ResFund Research Ribbon Rift RoyalG
    RoyalMaps SSprog SailChests Sailing SaltLick ShopStock Shrine Spelunk StampLv StampLvM StarSg StuG Summon Sushi TaskZZ0
    TaskZZ1 TaskZZ2 TaskZZ3 TaskZZ4 TaskZZ5 Territory Tess TotemInfo Tower UpgVault WeeklyBoss`);

const ACCOUNT_STAYS = {
    BugInfo: "the game's notes for bug reports",
    CYGems: "an old gem count the game doesn't use",
    Guild: "guild tasks; the guild itself is on the server",
    SteamAchieve: "what this account's Steam login was already given",
};
const ACCOUNT_NEVER = {
    CSver: "the save's version",
    DoOnceREAL: "which one-time repairs the game did on this save",
    CloudsaveTimer: "the cloud save's number: only saving raises it",
    TimeAway: "clocks: older times pay out the whole gap",
    ServerGems: "paid gems, written by the server",
    ServerGemsReceived: "paid gems handed out: lower credits them again, higher swallows the next ones",
    GemsPacksPurchased: "purchase record",
};

/** A character's keys, each with "_" and the character's position behind it. */
const CHARACTER_MOVES = words(`
    AFKtarget AnvilPA AnvilPAselect AnvilPAstats AtkCD AttackLoadout AttackLoadoutpre BuffsActive CSetEq CardEquip CardPreset
    CharacterClass CurrentMap EMm0 EMm1 EMmLENGTH0 EMmLENGTH1 EquipOrder EquipQTY Exp0 ExpReq0 FoodCD FoodSlO IMm IMmLENGTH
    InvBagsUsed InventoryOrder ItemQTY KLA LockedSlots Lv0 MaxCarryCap Money NPCdialogue ObolEqMAP ObolEqO0 OptL OptL2 POu
    PVFishingSpotIndex PVFishingToolkit PVGender PVInstaRevives PVMinigamePlays PVStatList PVtStarSign PlayerStuff PldTraps
    Prayers QuestComplete QuestHm QuestStatus RespTime SL SLpre SM StatueLevels`);
const CHARACTER_STAYS = { PV_InstaRevives: "an old name the game no longer reads" };
const CHARACTER_NEVER = { CharSAVED: "the character's save mark", PTimeAway: "clock" };

export const CHARACTER_KEYS = CHARACTER_MOVES;
const ACCOUNT = new Map([
    ...ACCOUNT_MOVES.map((key) => [key, "moves"]),
    ...Object.keys(ACCOUNT_STAYS).map((key) => [key, "stays"]),
    ...Object.keys(ACCOUNT_NEVER).map((key) => [key, "never"]),
    ["GemsOwned", "gems"],
    ["BundlesReceived", "packs"],
]);
const CHARACTER = new Map([
    ...CHARACTER_MOVES.map((key) => [key, "moves"]),
    ...Object.keys(CHARACTER_STAYS).map((key) => [key, "stays"]),
    ...Object.keys(CHARACTER_NEVER).map((key) => [key, "never"]),
]);

/** What happens to a key, and whose it is: { rule, who } (`who` for a character's), or undefined for one nobody knows. */
export function ruleOf(key) {
    if (ACCOUNT.has(key)) return { rule: ACCOUNT.get(key) };
    // The server's mark for a bought pack.
    if (/^b[aiou]n_\w+$/.test(key)) return { rule: "never" };
    const [, base, who] = /^(.+)_(-?\d+)$/.exec(key) ?? [];
    if (!CHARACTER.has(base)) return undefined;
    // "_-1": the game once saved without a character in play. Nobody's.
    return who === "-1" ? { rule: "stays" } : { rule: CHARACTER.get(base), who: Number(who) };
}

/* ---------- The account's options (OptLacc) ---------- */
/** How many of the account's options have a rule. The save holds empty places behind them for later. */
export const KNOWN_OPTIONS = 675;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** Options that stay the target's own in every case: a move and a fresh start both leave them. */
export const OPTIONS_KEPT = new Set([
    26, // shadowban
    68, // the second cheat flag: gem items give no gems
    241, // the newest game version that opened the save
    37, 38, 41, // guild name, its icon, its gift boxes still to come
    476, 477, // friend bonuses, by the friends' names
    22, 49, 63, 118, 136, 453, // what this account has seen from the server
    42, // a gift this account is owed
    66, 516, // free gems this account claimed
    45, 46, 60, 79, 322, // offers of packs to this account
    608, 609, // limited gem packs bought this month
    ...range(493, 496), 498, ...range(503, 511), ...range(610, 613), // Pet Tournament and raids: played on the server
    223, // today's Tome score was sent
]);
/** Stay too when a save moves: the pets with a token's bonus. Pets don't move, so these would name pets not there. */
export const OPTIONS_OF_PETS = new Set([606]);
/** Paid gems still to come, 350 a day: with the gems. */
export const OPTIONS_OF_GEMS = new Set([44]);
