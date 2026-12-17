// Takes the names and descriptions the pages read out of the game's own file.
//   node tools/game-names.mjs <N.js>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const game = readFileSync(process.argv[2], "utf8");
const items = {};
// Every item is one block: common.displayName, consumable.desc_line1, then P.addNewQuest("<id>",a).
for (const block of game.split(/(?<=P\.addNewQuest\("\w+",\s*a\);)/)) {
    const id = block.match(/P\.addNewQuest\("(Stamp[ABC]\d+)",\s*a\);$/)?.[1];
    if (!id) continue;
    const last = (field) => {
        const at = block.lastIndexOf(`.h.${field}=`);
        return JSON.parse(block.slice(at).match(/=\s*("(?:[^"\\]|\\.)*")/)[1]);
    };
    items[id] = { displayName: last("displayName"), desc_line1: last("desc_line1") };
}
const lines = Object.entries(items).map(([id, item]) => `    ${id}: ${JSON.stringify(item)},`);
writeFileSync(
    join(import.meta.dirname, "../public/game/items.js"),
    `// Made by tools/game-names.mjs from the game's own file.\nexport const items = {\n${lines.join("\n")}\n};\n`,
);
console.log(`${lines.length} items`);
