// The search over every page: the injector's own (ui/menu/menuSearch.js) on the editor's pages and what stands on them.
import { names } from "./draft.js";
import { pages } from "./pages.js";
import { mountOne } from "./store.js";
import { ENOUGH, searchMenu } from "./ui/menu/menuSearch.js";

export { ENOUGH };
const placeOf = (page) => (page.part ? `${page.where} › ${page.name}` : page.where);

/* A page as an answer, its tabs, and the things on it: the names it gives itself (`lines`), or the ones it shows. */
const entriesOf = async (page, rowsOf) => {
    const { default: own } = await import(page.file);
    const where = placeOf(page);
    const path = `${where} › ${page.part ?? page.name}`;
    const target = { world: page.where, page: page.id };
    const lines = own.lines
        ? await Promise.resolve().then(own.lines).catch(() => [])
        : rowsOf(await mountOne(page)).map(({ title, sub }) => [title, sub]);
    const seen = new Set();
    return [
        { label: page.part ?? page.name, where, words: own.keywords ?? [], target: page.part ? { ...target, tab: page.id } : target, page },
        ...(own.tabs ?? []).map((tab) => ({ label: tab.label, where: path, words: tab.keywords ?? [], target: { ...target, tab: tab.id }, page })),
        ...lines.flatMap(([name, bonus = "", tab]) => {
            const key = `${name}|${bonus}|${tab}`;
            if (!name || seen.has(key)) return [];
            seen.add(key);
            const isName = bonus.length <= 34 && !bonus.includes(",") && /[a-z]{3}/i.test(bonus);
            return [{ label: name, where: path, ...(isName ? { gives: bonus } : { description: bonus }), target: { ...target, tab, part: name, bonus }, page }];
        }),
    ];
};

/* Read once for an account, a page after another, and kept: `ready` says it has them all. */
let read = { whose: undefined, entries: [], ready: false };
/** Reads what can be found; `came()` runs as it comes in. */
export async function readEverything(rowsOf, came) {
    const whose = names().join("|");
    if (read.whose === whose) return;
    const mine = (read = { whose, entries: [], ready: false });
    let toldAt = 0;
    for (const page of pages) {
        const more = await entriesOf(page, rowsOf).catch((error) => (console.error(page.id, error), []));
        if (read !== mine) return;
        // A new list each time: the search keeps its index by it.
        mine.entries = [...mine.entries, ...more];
        if (Date.now() - toldAt < 400) continue;
        toldAt = Date.now();
        came();
    }
    mine.ready = true;
    came();
}
export const isReady = () => read.ready;
/** The best answers to `text`, each with its `name`, `where` it is and its `page`. */
export const answersTo = (text, most) => searchMenu(read.entries, text, null, most);
