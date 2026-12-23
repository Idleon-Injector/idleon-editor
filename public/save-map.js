// Where each of the game's own lists lives in the save. "#" stands for the character's number; a list the save splits
// over several keys has a line for each part ("Cards.0").

const SAME = `AchieveReg AFKtarget# AnvilPA# AnvilPAselect# AnvilPAstats# Arcane ArcadeUpg Atoms Boats Breeding BribeStatus
Bubba BundlesReceived Captains CauldronInfo CauldronP2W CharacterClass# ChestOrder ChestQuantity Compass CookMaster Cooking
DailyGiftPlush Divinity Dream Exp0# ExpReq0# FarmCrop FarmPlot FarmRank FarmUpg Gaming GamingSprout GemItemsPurchased
GemsOwned GreenStacks Grimoire Holes InvBagsUsed# InvStorageUsed InventoryOrder# Jars KRbest Lab Lv0# MapBon Meals
Menagerie Money# MoneyBANK Ninja Pets PetsStored PlayerStuff# PrinterXtra Refinery Research ResFund Ribbon Rift RoyalG
RoyalMaps SailChests Sailing SaltLick Spelunk StatueLevels# Summon Sushi Territory Tess TotemInfo UpgVault WeeklyBoss`;

const NAMED = {
    ChestMap: "CMm",
    // Not the game's: the save keeps ChestMap sparse, with its length beside it.
    ChestMapLength: "CMmLENGTH",
    CogMap: "CogM",
    CogOrder: "CogO",
    DailyGifts: "DailyGift",
    EquipmentOrder: "EquipOrder#",
    EquipmentQuantity: "EquipQTY#",
    FlagsPlaced: "FlagP",
    FlagUnlock: "FlagU",
    FurnaceLevels: "ForgeLV",
    ItemMap: "IMm#",
    ItemQuantity: "ItemQTY#",
    KillsLeft2Advance: "KLA#",
    OptionsListAccount: "OptLacc",
    PlacedTraps: "PldTraps#",
    PrayersActive: "Prayers#",
    PrayersUnlocked: "PrayOwned",
    Printer: "Print",
    SkillLevels: "SL#",
    SkillLevelsMAX: "SM#",
    StampLevel: "StampLv",
    StampLevelMAX: "StampLvM",
    StarSignProg: "SSprog",
    StarSignsUnlocked: "StarSg",
    StatueG: "StuG",
    TowerInfo: "Tower",
    "Cards.0": "Cards0",
    "Cards.1": "Cards1",
    "Cards.2": "CardEquip#",
    "Cards.3": "CSetEq#",
    "CurrenciesOwned.DeliveryBoxComplete": "CYDeliveryBoxComplete",
    "CurrenciesOwned.DeliveryBoxMisc": "CYDeliveryBoxMisc",
    "CurrenciesOwned.DeliveryBoxStreak": "CYDeliveryBoxStreak",
    "CurrenciesOwned.SilverPens": "CYSilverPens",
    "CurrenciesOwned.GoldPens": "CYGoldPens",
    "EquipmentMap.0": "EMm0#",
    "EquipmentMap.1": "EMm1#",
    "PostOfficeInfo.0": "PostOfficeInfo0",
    "PostOfficeInfo.1": "PostOfficeInfo1",
    "PostOfficeInfo.2": "PostOfficeInfo2",
};

/** The game's path -> [the save's key, the steps inside it]. */
export const PLACES = new Map([
    ...SAME.split(/\s+/).map((key) => [key.replace("#", ""), [key]]),
    ...Object.entries(NAMED).map(([path, key]) => [path, [key]]),
    ...[0, 1, 2, 3, 4, 5].map((i) => [`Tasks.${i}`, [`TaskZZ${i}`]]),
    // The save keeps one number per post office box, the game a list around it.
    ...Array.from({ length: 36 }, (_, i) => [`PostOfficeInfo.3.${i}.0`, ["POu#", i]]),
    // The four cauldrons' four boosts, side by side.
    ...Array.from({ length: 16 }, (_, i) => `CauldronInfo.8.${i >> 2}.${i % 4}`).flatMap((path, i) => [
        [`${path}.0`, ["CauldUpgXPs", i]],
        [`${path}.1`, ["CauldUpgLVs", i]],
    ]),
]);

/** Names the game uses for another character's values, where they differ from the ones of the character in play. */
export const OTHER_CHARACTER = {
    CardEquip: "Cards.2",
    CSetEq: "Cards.3",
    PldTraps: "PlacedTraps",
    PostOfficeInfo: "PostOfficeInfo.3",
    Prayers: "PrayersActive",
};

/** Lists the game makes longer itself, one place at a time: the chest grows by rows as chests add slots. */
export const GROWS = new Set(["ChestOrder", "ChestQuantity"]);

/** Never written: the game's own marks on an account, and the newest version that loaded the save. */
export const NEVER = new Set(["OptLacc[26]", "OptLacc[241]"]);

/** What counts real purchases: an older save never puts these back. The month's gem packs with a limit, and its month. */
export const BOUGHT = new Set(["OptLacc[608]", "OptLacc[609]"]);
/** The game's second cheat flag (gem items give no gems): an older save must not clear it either. */
export const CHEAT_FLAG = "OptLacc[68]";

/** Texts that hold one letter for each thing owned; the order of the letters says nothing. */
export const LETTERS = new Set(["OptLacc[311]", "Gaming[12]", "Ninja[102][9]"]);
