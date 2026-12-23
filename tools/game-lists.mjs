// Takes the lists the pages read (names, bonuses, max levels) out of the game's own file, one module per list, so a
// page only loads its own. Run it again after a game update.
//   node tools/game-lists.mjs <N.js>
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const game = readFileSync(process.argv[2], "utf8");
const root = join(import.meta.dirname, "../public");
const out = join(root, "game");

/* The game keeps its lists in classes of plain functions that give them, so each class runs on its own. */
const context = vm.createContext({ split: String.prototype.split });
function classOf(name) {
    // The minifier renames the scripts' holder each build (z in v145, A in v146).
    const found = new RegExp(`(\\w+)\\["scripts\\.${name}"\\]=(\\w+);`).exec(game);
    const [, holder, id] = found;
    const at = found.index;
    const start = game.lastIndexOf(`var ${id}=`, at);
    const end = game.slice(at).search(/\};\s*var \w+=\s*function\(/) + at + 2;
    const map = game.slice(start, end).match(/Defs=\s*new (\w+)|=new (\w+)[;,]/);
    const mapClass = map && (map[1] ?? map[2]);
    vm.runInContext(
        `var ${holder}={};${mapClass ? `function ${mapClass}(){this.h={}}` : ""}${game.slice(start, end)};var found=${id}`,
        context,
        { timeout: 20000 },
    );
    return context.found;
}
/* As the running game hands a list to the pages: plain data, its maps still wrapped in "h". */
const data = (value) => JSON.parse(JSON.stringify(value));
const lists = {};
for (const name of ["CustomLists3", "CustomLists2", "CustomLists"])
    for (const [list, give] of Object.entries(classOf(name))) if (typeof give === "function") lists[list] = give;
const maps = classOf("CustomMapsREAL");

/* What the pages ask for, read from their own code. */
const code = [...readdirSync(root), ...readdirSync(join(root, "ui"), { recursive: true }).map((name) => join("ui", name))]
    .filter((name) => name.endsWith(".js"))
    .map((name) => readFileSync(join(root, name), "utf8"))
    .join("\n");
const inCode = (name) => new RegExp(`["'\`./]${name}(?![\\w])`).test(code);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const write = (name, value) =>
    writeFileSync(join(out, `${name}.js`), `// Made by tools/game-lists.mjs from the game's own file.\nexport default ${JSON.stringify(value)};\n`);
let count = 0;
for (const [name, give] of Object.entries(lists)) {
    if (!inCode(name)) continue;
    write(name, data(give()));
    count += 1;
}
for (const [name, give] of Object.entries(maps)) {
    if (typeof give !== "function" || name === "make" || !new RegExp(`(CustomMaps\\.h|\\bM)\\.${name}(?!\\w)`).test(code)) continue;
    write(`Maps.${name}`, data(give()));
    count += 1;
}

const items = {};
// The bags and chests (Account > Storage): their number, and the slots each adds.
const storage = new Set(lists.PlayerCapacities().slice(0, 2).flat().map(([, , item]) => item));
for (const name of ["ItemDefinitions", "ItemDefinitions2", "ItemDefinitions3", "ItemDefinitions4", "ItemDefinitions5", "ItemDefinitions6"]) {
    const part = classOf(name);
    part.requireStats = () => {}; // a check of the game's own lists, which needs a running game
    part.make();
    for (const [id, { h: item }] of Object.entries(part.itemDefs.h))
        items[id] = {
            displayName: item.displayName,
            ...(/^Stamp[ABC]\d/.test(id) && { desc_line1: item.desc_line1 }),
            ...(storage.has(id) && { ID: item.ID, lvReqToCraft: item.lvReqToCraft }),
            // The capes (World 4 > Cape Vine): the page lists them by these two.
            ...(item.typeGen === "aCape" && { typeGen: item.typeGen, lvReqToCraft: item.lvReqToCraft }),
        };
}
write("items", items);
const monsters = {};
const bestiary = classOf("MonsterDefinitions");
bestiary.make();
for (const [id, { h: monster }] of Object.entries(bestiary.monsterDefs.h)) monsters[id] = { Name: monster.Name, AFKtype: monster.AFKtype };
write("monsters", monsters);
/* What a pack gives when the server says it was bought (the SERVER_ITEM_BUNDLE message): items, and some account values. */
function packsOf(game) {
    const first = game.indexOf('"bun_a"==b[2]?');
    const end = game.indexOf('1!=a.engine.getGameAttribute("BundlesReceived").h[""+', first);
    if (first < 0 || end < 0) throw new Error("The game's pack gifts moved: look at SERVER_ITEM_BUNDLE in N.js.");
    const text = game.slice(first, end).replace(/\s+/g, "");
    const short = text
        .replace(/\w+\.engine\.getGameAttribute\("(\w+)"\)/g, "G.$1")
        .replace(/\w+\._customBlock_(\w+)/g, "$$$1")
        .replace(/\w+\.asNumber\(/g, "N(")
        .replace(/new(\w+)/g, "$1").replace(/=l\b/g, "=l");
    const parts = short.split(/(?=(?:^|:)"(?:bun|bon|ban)_\w"==b\[2\]\?)/);
    const packs = {};
    for (let part of parts) {
        const [, code] = part.match(/^:?"(\w{3}_\w)"==b\[2\]\?/) ?? [];
        if (!code) continue;
        if (packs[code]) break; // a second chain further on
        let body = part.replace(/^:?"\w{3}_\w"==b\[2\]\?/, "");
        const pack = { slots: 0, gives: [], adds: [], sets: [] };
        body = body.replace(/^1!=G\.BundlesReceived\.h\.\w+&&\(?/, "");
        body = body.replace(/(\d+)<=\$OpenInvSpace\(\)&&\(?/, (_, n) => ((pack.slots = +n), ""));
        body = body.replace(/D\.contains\(G\.InventoryOrder,"Blank"\)&&\(?/, () => ((pack.blank = true), ""));
        body = body.replace(/\$GiveItem\("(\w+)",(\d+),\w*\)/g, (_, item, n) => (pack.gives.push([item, +n]), ""));
        body = body.replace(/0>N\(G\.OptionsListAccount\[(\d+)\]\)&&\(G\.OptionsListAccount\[\1\]=0\)/g, (_, i) => ((pack.floor ??= []).push(+i), ""));
        body = body.replace(/G\.OptionsListAccount\[(\d+)\]=(Math\.(?:floor|round))?\(?N\(G\.OptionsListAccount\[\1\]\)\+(\d+)\)?/g, (_, i, how, k) => (pack.adds.push([+i, +k]), ""));
        body = body.replace(/G\.OptionsListAccount\[(\d+)\]=(\d+)/g, (_, i, v) => (pack.sets.push([+i, +v]), ""));
        body = body.replace(/\$ActionBlock\("GiveGiftbox","_",0,0\)/g, () => ((pack.giftboxes = (pack.giftboxes ?? 0) + 1), ""));
        // A starter pack: its cape on the character, or in the inventory when one is worn, and an outfit put on.
        const worn = body.indexOf('"Blank"!=G.EquipmentOrder[0][12]?');
        if (worn >= 0) {
            const close = "G.EquipmentMap[0][12]=l)";
            const stop = body.indexOf(close, worn) + close.length;
            pack.gives.push([body.slice(worn, stop).match(/G\.EquipmentOrder\[0\]\[12\]="(\w+)"/)[1], 1]);
            body = body.slice(0, worn) + body.slice(stop);
        }
        body = body.replace(/G\.EquipmentOrder\[0\]\[15\]="(\w+)",G\.EquipmentQuantity\[0\]\[15\]=1,G\.EquipmentMap\[0\]\[15\]=l/, (_, gown) => (pack.gives.push([gown, 1]), ""));
        body = body.replace(/\w+\.analyticsEvent\("\w+"\)/, "");
        body = body.replace(/G\.BundlesReceived\.h\.(\w+)=1/g, (_, other) => (other === code ? (pack.mark = true) : (pack.marks ??= []).push(other), ""));
        const left = body.replace(/[(),:]/g, "");
        if (left) throw new Error(`The game gives ${code} something new: ${left.slice(0, 120)}`);
        packs[code] = pack;
    }
    return packs;
}
write("packs", packsOf(game));
// The packs the game sells: those with a picture in its files (its asset list is in N.js). One without is listed but
// not out yet (Robot Pack in v146), as the injector's catalog says (helpers/bundles.js, notOutYet).
const OFFER_CARDS = { bon_w: 0, bon_x: 1, bon_y: 2 };
const pictures = new Set([...game.matchAll(/assets%2Fdata%2F(\w+)\.png/g)].map(([, name]) => name));
const released = [...new Set([...game.matchAll(/"(b[aiou]n_\w)"/g)].map(([, code]) => code))]
    .filter((code) => pictures.has(code in OFFER_CARDS ? `OffersBG${OFFER_CARDS[code]}` : code))
    .sort();
if (released.length < 50) throw new Error("The game's pack pictures moved: look for assets%2Fdata%2Fbun_a.png in N.js.");
write("released-packs", released);
// The newest save version this game opens (it refuses a save from a newer one): the editor saves only up to it.
const version = Number(/(\d+)>=\w+\.asNumber\(\w+\.engine\.getGameAttribute\("OptionsListAccount"\)\[241\]\)/.exec(game)?.[1]);
if (!version) throw new Error("The game's version check moved: look for OptionsListAccount[241] in N.js.");
write("version", version);

// Every file here, so the editor can fetch them ahead while the player looks around (app.js warmUp).
writeFileSync(join(out, "index.js"), `// Made by tools/game-lists.mjs.\nexport default ${JSON.stringify(readdirSync(out).filter((name) => name !== "index.js"))};\n`);
console.log(`${count} lists, ${Object.keys(items).length} items, ${Object.keys(monsters).length} monsters`);

/*
 * Every key the game writes to the cloud save, for public/save-keys.js (its test fails while a new one has no rule).
 * "_#" stands for a character's position. Three groups of keys are named in the game's own maps.
 */
function saveKeysOf(text) {
    const code = text.replaceAll("\n", "");
    const keys = new Set();
    const inMap = (map) => new Set([...code.matchAll(new RegExp(`getGameAttribute\\("${map}"\\)\\.h\\.(\\w+)`, "g"))].map(([, name]) => name));
    const groups = { CY: "CurrenciesOwned", FamVal: "FamilyValuesMap", PV: "PersonalValuesMap", PVt: null };
    for (const [, name, more] of code.matchAll(/\.addSaveEntry\w*\("(\w+)"(\+[^,]*)?,/g)) {
        if (!more) keys.add(name);
        else if (name in groups) for (const inside of groups[name] ? inMap(groups[name]) : []) keys.add(`${name}${inside}${name === "PV" ? "_#" : ""}`);
        else if (name.endsWith("_")) keys.add(`${name}#`);
        else if (/^\+\w+\.engine\.getGameAttribute\("DummyText3?"\)$/.test(more)) keys.add(`${name}_#`);
        // CauldronJobs0 and 1, Cards0…: a number behind the name.
        else keys.add(`${name}*`);
    }
    // The one the game saves as text, under another start.
    if (keys.delete("PVStarSign_#")) keys.add("PVtStarSign_#");
    // Only inside the running game: which character the player switches to.
    keys.delete("FamValSwapPlayerStatus");
    if (keys.size < 190) throw new Error(`Only ${keys.size} save keys found: the way the game writes its save moved.`);
    return [...keys].sort();
}
// How many of the account's options the game's code uses: one past the highest.
const options = 1 + Math.max(...[...game.matchAll(/getGameAttribute\("OptionsListAccount"\)\[(\d+)\]/g)].map(([, slot]) => Number(slot)));
writeFileSync(join(import.meta.dirname, "save-keys.json"), `${JSON.stringify({ options, keys: saveKeysOf(game) }, null, 1)}\n`);
