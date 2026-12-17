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
    const at = game.indexOf(`z["scripts.${name}"]=`);
    const id = game.slice(at).match(/^z\["scripts\.\w+"\]=(\w+);/)[1];
    const start = game.lastIndexOf(`var ${id}=`, at);
    const end = game.slice(at).search(/\};\s*var \w+=\s*function\(/) + at + 2;
    const map = game.slice(start, end).match(/Defs=\s*new (\w+)|=new (\w+)[;,]/);
    const mapClass = map && (map[1] ?? map[2]);
    vm.runInContext(
        `var z={};${mapClass ? `function ${mapClass}(){this.h={}}` : ""}${game.slice(start, end)};var found=${id}`,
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
for (const name of ["ItemDefinitions", "ItemDefinitions2", "ItemDefinitions3", "ItemDefinitions4", "ItemDefinitions5", "ItemDefinitions6"]) {
    const part = classOf(name);
    part.requireStats = () => {}; // a check of the game's own lists, which needs a running game
    part.make();
    for (const [id, { h: item }] of Object.entries(part.itemDefs.h))
        items[id] = { displayName: item.displayName, ...(/^Stamp[ABC]\d/.test(id) && { desc_line1: item.desc_line1 }) };
}
write("items", items);
const monsters = {};
const bestiary = classOf("MonsterDefinitions");
bestiary.make();
for (const [id, { h: monster }] of Object.entries(bestiary.monsterDefs.h)) monsters[id] = { Name: monster.Name, AFKtype: monster.AFKtype };
write("monsters", monsters);
// Every file here, so the editor can fetch them ahead while the player looks around (app.js warmUp).
writeFileSync(join(out, "index.js"), `// Made by tools/game-lists.mjs.\nexport default ${JSON.stringify(readdirSync(out).filter((name) => name !== "index.js"))};\n`);
console.log(`${count} lists, ${Object.keys(items).length} items, ${Object.keys(monsters).length} monsters`);
