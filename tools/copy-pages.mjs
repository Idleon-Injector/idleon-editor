// Copies the Idleon Injector's pages into public/ui, with every file they need, so a page is built and fixed once.
//   node tools/copy-pages.mjs <injector folder> [commit, default origin/master]
// A file in public/ui that starts with "// Phone version" is ours: it stands in for the injector's file of the same
// name and is never overwritten. It can still use the injector's one by importing it as "Name.injector.js".
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { pages } from "../public/pages.js";

const [injector, ref = "origin/master"] = process.argv.slice(2);
const OUT = join(import.meta.dirname, "../public/ui");
const git = (...args) => execFileSync("git", ["-C", injector, ...args], { maxBuffer: 1e8 }).toString();
const commit = git("rev-parse", ref).trim();
const isOurs = (file) => existsSync(file) && readFileSync(file, "utf8").startsWith("// Phone version");

for (const name of readdirSync(OUT, { recursive: true })) {
    const file = join(OUT, name);
    if (name.endsWith(".js") && !isOurs(file)) rmSync(file);
}
// The packs' names: the game keeps them only in its pictures, so the injector's list of them comes along.
const names = git("show", `${commit}:src/cheats/constants.js`).match(/export const knownBundles = (\[[\s\S]*?\n\]);/)[1];
writeFileSync(join(OUT, "bundle-names.js"), `// Copied by tools/copy-pages.mjs from the injector's src/cheats/constants.js.\nexport default ${names};\n`);
// What is true in a running game but not here: words, and a question before a change that Undo takes back here. A page
// that no longer has one stops the copy.
const WORDS = {
    "pages/account/bundles/bundles.js": [
        ["Free up inventory space first, or items may be lost.", "Packs with items need free inventory slots."],
        // One the game's server marked as really paid for (draft.js).
        [`owned() ? "Owned" : "Not owned"`, `owned() ? (bundle.bought ? "Bought" : "Owned") : "Not owned"`],
    ],
    // Adding XP as if a sushi was made is the game's own doing; its Knowledge XP is a field right above.
    "pages/world-7/sushi-station/sushi.js": [["            AddXp(entry)", "            null"]],
    "pages/world-3/death-note/death-note.js": [["if (target < kills())", "if (false)"], ["await save(target, false)", "await save(target, true)"]],
};
const seen = new Set();
const copied = [];
function take(path) {
    if (seen.has(path)) return;
    seen.add(path);
    const file = join(OUT, path);
    let text;
    if (isOurs(file) || path === "bundle-names.js") text = readFileSync(file, "utf8");
    else {
        text = git("show", `${commit}:src/ui/${path.replace(".injector.js", ".js")}`);
        for (const [from, to] of WORDS[path] ?? []) {
            if (!text.includes(from)) throw new Error(`${path} no longer says: ${from}`);
            text = text.replace(from, to);
        }
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
        copied.push(path);
    }
    for (const [, from] of text.matchAll(/(?:from|import)\s+"(\.[^"]+)"/g)) {
        const next = posix.join(posix.dirname(path), from);
        if (!next.startsWith("..")) take(next);
    }
}
for (const page of pages) take(page.file.replace("./ui/", ""));
take("menu/menuSearch.js"); // the search's order and typos (public/search.js)
// The injector is MIT too; its licence asks for its notice to travel with the copies.
const licence = git("show", `${commit}:LICENSE`);
writeFileSync(join(OUT, "COPIED.md"), `Copied from the Idleon Injector, commit ${commit}, under its licence (below). Don't edit these here:\n\n${copied.sort().map((path) => `- ${path}`).join("\n")}\n\n## Licence\n\n${licence}`);
console.log(`${copied.length} files copied, ${seen.size - copied.length} of our own used.`);
