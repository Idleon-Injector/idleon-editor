// Writes public/pages.js: the pages the editor opens, in the injector's order, with the names they have there.
//   node tools/list-pages.mjs <injector folder> [commit, default origin/master]
// PAGES below says which. "#": the page shows one character's own values, so the editor puts its character picker on it.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const PAGES = `
account.player# account.cards account.orion account.poppy account.bubba account.eventshop account.taskboard
account.upgradevault account.bundles account.dailygifts account.storage#
classes.compass classes.grimoire classes.tesseract classes.royalarmory
w2.bubbles w2.cauldrons w2.vials w2.sigils w3.atomcollider w3.equinox w3.library#
w4.breeding.eggs w4.breeding.upgrades w4.breeding.pets w4.breeding.territory w4.breeding.arena
w6.emperor w6.farming w7.coralreef.coral w7.coralreef.coralkid w7.jellyoperator w7.legendtalents w7.minehead
w7.sushistation.general w7.sushistation.station w7.sushistation.shop
w1.anvil# w1.bribes w1.forge w1.oremunchers w1.resourcefund w1.stamps w1.starsigns w1.statues#
w2.arcade w2.islands w2.killroy w2.postoffice# w2.weeklybosses
w3.construction.buildings w3.printer# w3.armorsmithy w3.deathnote# w3.hatrack w3.prayers# w3.refinery w3.saltlick w3.traps# w3.worship
w4.tome w4.capevine w4.cooking.tables w4.cooking.meals w4.cooking.mastery w4.cooking.spices w4.lab.chips w4.lab.jewels w4.rift
w5.divinity w5.gaming w5.hole.villagers w5.hole.caverns w5.sailing w5.slab
w6.beanstalk w6.sneaking w6.summoning
w7.advicefish w7.clamwork w7.gallery.trophy w7.gallery.nametag w7.glimbo w7.menagerie w7.research.grid
w7.research.observations w7.spelunking.caves w7.spelunking.shop w7.spelunking.lore w7.button w7.zenithmarket
`
    .trim()
    .split(/\s+/);

const [injector, ref = "origin/master"] = process.argv.slice(2);
const git = (...args) => execFileSync("git", ["-C", injector, ...args], { maxBuffer: 1e8 }).toString();
const commit = git("rev-parse", ref).trim();
const files = git("ls-tree", "-r", "--name-only", commit, "src/ui/pages").trim().split("\n");
const found = new Map();
for (const file of files.filter((name) => name.endsWith(".js") && !name.includes("/automation/"))) {
    const about = git("show", `${commit}:${file}`).match(/definePage\(\{([\s\S]*?)component:/)?.[1];
    if (!about) continue;
    const word = (name) => about.match(new RegExp(`\\b${name}: "((?:[^"\\\\]|\\\\.)*)"`))?.[1];
    found.set(word("id"), { system: word("system"), tab: word("tab"), file: file.replace("src/", "./") });
}
/* The sidebar's order, World by World. */
const model = git("show", `${commit}:src/ui/menu/menuModel.js`);
const order = [...model.slice(0, model.indexOf("findWorld")).matchAll(/^\s*"([^"]+)",/gm)].map(([, name]) => name);
const place = (system) => (order.includes(system) ? order.indexOf(system) : order.length);

const WHERE = { account: "Account", classes: "Classes" };
const lines = PAGES.map((name, i) => {
    const id = name.replace("#", "");
    const page = found.get(id);
    if (!page) throw new Error(`The injector has no page ${id}.`);
    const group = id.split(".")[0];
    const route = `${page.system}${page.tab ? ` ${page.tab}` : ""}`.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-");
    return { i, group, entry: { id, route, name: page.system, ...(page.tab && { part: page.tab }), where: WHERE[group] ?? `World ${group.slice(1)}`, file: page.file, ...(name.endsWith("#") && { who: true }) } };
});
const groups = [...new Set(lines.map((line) => line.group))];
lines.sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group) || place(a.entry.name) - place(b.entry.name) || a.i - b.i);
writeFileSync(
    join(import.meta.dirname, "../public/pages.js"),
    `// Made by tools/list-pages.mjs: the pages the editor opens, in the injector's order. \`file\` is the injector's own page;
// pages of one name are its parts; \`who\`: it shows one character's own values.
export const pages = [\n${lines.map(({ entry }) => `    ${JSON.stringify(entry)},`).join("\n")}\n];\n`,
);
console.log(`${lines.length} pages`);
