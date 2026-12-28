// The screens: login, home, a page, the list of changes, and saving.
import { download, keepBackup, readBackups } from "./backups.js";
import { button, closeEditor, closeSearch, edit, go, setDock, tell, updateDock, wide } from "./dock.js";
import { checkAppleLogin, checkGoogleLogin, emailLogin, isLoggedIn, logOut, numberIn, readSave, startAppleLogin, startGoogleLogin, STEAM_LOGIN, steamLogin, writeFields } from "./idleon.js";
import { pages } from "./pages.js";
import { ago, longDate, markSeen, NEWS, shortDate, showNew, unseen } from "./news.js";
import { names, readValue } from "./draft.js";
import { answersTo, ENOUGH, isReady, readEverything } from "./search.js";
import { codeMark, empty, h, icon, lineTarget, mark, number, opener, plural, read, ROWS, rowTargets, sheet, valueRow, wordFor } from "./pieces.js";
import {
    bulkOf,
    changed,
    changedLines,
    changedOthers,
    copyChanges,
    countFor,
    countOn,
    dropPaths,
    fieldsToWrite,
    hasChanges,
    isChanged,
    keep,
    lineOf,
    loosePaths,
    onChange,
    openPage,
    openSave,
    openSaved,
    pageId,
    putBack,
    readAgain,
    redrawSoon,
    notice,
    restoreBackup,
    save,
    showPage,
    state,
    takeBack,
} from "./store.js";
import { rowWords } from "./ui/components/views/account/components/AccountRow.js";
import { normalCase } from "./ui/components/views/account/accountShared.js";
import { tabRequest } from "./ui/menu/pageRegistry.js";
import { searchHits } from "./ui/menu/pageSearch.js";

const main = document.getElementById("main");
const screen = document.getElementById("screen");
// Account, Classes, then the worlds in their order, whatever order the pages came in.
const rank = (where) => (where === "Account" ? -2 : where === "Classes" ? -1 : Number(where.replace(/\D/g, "")) || 99);
const WORLDS = [...new Set(pages.map((page) => page.where))].sort((a, b) => rank(a) - rank(b));
const NO_MATCH = "Nothing here matches.";

let update = () => {};
onChange(() => {
    drawPlaces();
    update();
    updateDock();
});
const countAll = () => changedLines().length + changedOthers().length + loosePaths().length;

/* ---------- Shared screen parts ---------- */
/* A screen with one thing to say: the mark in the open space, the words and buttons down at the thumb. */
const quiet = (art, ...said) =>
    h("div.quiet", {}, h("div.quiet__art", {}, art), h("div.quiet__in", { role: "status" }, said));
const brand = () =>
    h("div.brand", {}, icon("mark"), h("span.brand__words", {}, h("b", {}, "IDLEON"), h("span", {}, "EDITOR")));
/* The injector's Discord and this site's own code: their marks alone, with their names at the bottom left of a wide screen,
   as in the injector's menu. */
const outsideLink = (name, mark, href) =>
    h("a.discord", { href, target: "_blank", rel: "noopener", "aria-label": name, title: name }, icon(mark), h("span.discord__name", {}, name));
const discord = () => outsideLink("Discord", "discord", "https://discord.gg/ySH2Rfk7SN");
const outside = () =>
    h("div.outside", {}, discord(), outsideLink("GitHub", "github", "https://github.com/Idleon-Injector/idleon-editor"));

/* A page's top: its way back wears its world's code, as the injector's sidebar does. */
function pageTop(page) {
    const leave = () => {
        state.world = page.where;
        keep();
        go("");
    };
    return h(
        "header.top",
        {},
        h(
            "button.back",
            { type: "button", "aria-label": `Back to ${page.where}`, onclick: leave },
            icon("chevron"),
            codeMark(page.where),
        ),
        h("h1", {}, page.part ?? page.name),
        discord(),
    );
}

/* The parts of one system (Cooking: Tables, Meals, ...), side by side. */
function partsOf(page) {
    const parts = pages.filter((other) => other.name === page.name && other.where === page.where);
    if (parts.length < 2) return undefined;
    return h(
        "nav.words",
        { "aria-label": page.name },
        parts.map((part) =>
            h(
                "button.word",
                { type: "button", "aria-current": part === page ? "page" : undefined, onclick: () => part !== page && location.replace(`#/${part.route}`) },
                part.part,
            ),
        ),
    );
}

/* ---------- Whose values a page shows ---------- */
let classNames = [];
const jobOf = (name) => {
    const job = normalCase(String(classNames[Number(readValue(`PlayerDATABASE.h[${name}].h.CharacterClass`))] ?? "").replace(/_/g, " "));
    const level = readValue(`PlayerDATABASE.h[${name}].h.Lv0`)?.[0];
    return [job.length > 1 && job, level && `level ${level}`].filter(Boolean).join(", ");
};
function whoBar(page) {
    const everyone = () => state.everyone;
    const goTo = (who, all) => {
        Object.assign(state, { who, everyone: all });
        keep();
        render();
    };
    const pick = () =>
        sheet(
            "Character",
            names().map((name, who) => ({
                label: name,
                note: jobOf(name),
                side: countFor(page, who) ? `${number(countFor(page, who))} changed` : "",
                picked: !everyone() && state.who === who,
                pick: () => goTo(who, false),
            })),
        );
    const picker = opener(pick);
    if (everyone()) picker.say("All characters", "A change goes to all of them");
    else picker.say(names()[state.who], jobOf(names()[state.who]));
    const all = h(
        "button.who__all",
        { type: "button", "aria-pressed": String(everyone()), onclick: () => goTo(state.who, !everyone()) },
        `All ${names().length}`,
    );
    return h("div.panel.who", {}, picker.el, names().length > 1 && all);
}

/* ---------- Search ---------- */
/** A page's rows with their words. */
const rowsOf = (page) =>
    [...page.el.querySelectorAll(ROWS)].filter((node) => !node.closest(".press-side")).map((node) => {
        const line = lineOf(node);
        const { title, sub } = node.dataset.search
            ? { title: node.querySelector(".press-tile__name")?.textContent.replace(/\u00ad/g, "").trim() ?? "", sub: node.dataset.search }
            : line
              ? { title: line.title(), sub: line.sub() }
              : rowWords(node);
        return { node, title, sub, page: page.entry };
    });
const fits = ({ title, sub }, words) => {
    const text = `${title} ${sub}`.toLowerCase();
    return words.every((word) => text.includes(word));
};
/* On the open page the rows that don't match step aside, and its tools act on the ones left. */
function searchHere(text) {
    const page = openPage();
    if (!page) return 0;
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = rowsOf(page);
    const hits = new Set(rows.filter((row) => fits(row, words)).map((row) => row.node));
    searchHits.val = text ? hits : null;
    rows.forEach(({ node }) => node.classList.toggle("is-out", Boolean(text) && !hits.has(node)));
    page.el.classList.toggle("is-searched", Boolean(text));
    changed();
    return hits.size;
}
/* Then the answers from everywhere, under what is left of the page: a name and where it is, the best first. */
let finds;
let pending;
let more = false;
let asked = "";
function find(text) {
    more = false;
    asked = text;
    const found = text ? searchHere(text) : searchHere("");
    // With nothing on the page that matches, the answers stand alone.
    main.classList.toggle("is-searching", Boolean(text) && !found);
    if (!text) {
        finds?.remove();
        finds = undefined;
        return;
    }
    closeEditor();
    if (!finds) main.append((finds = h("section.finds", { "aria-live": "polite" })));
    document.body.scrollTo(0, 0);
    drawFinds();
    readEverything(rowsOf, () => asked === text && drawFinds());
}
function drawFinds() {
    if (!finds) return;
    const here = openPage()?.entry;
    const isOpenPage = (answer) => answer.page === here && answer.target.part;
    const all = answersTo(asked, 60).filter((answer) => main.classList.contains("is-searching") || !isOpenPage(answer));
    const line = ({ name, where, page, target }) => {
        const press = () => {
            pending = target;
            closeSearch();
            if (location.hash === `#/${page.route}`) render();
            else go(page.route);
        };
        return h("button.entry", { type: "button", onclick: press }, h("span.entry__name", {}, name, h("small", {}, where)), icon("arrow"));
    };
    finds.replaceChildren(
        ...(main.classList.contains("is-searching") ? [] : [h("h2.band", {}, "Everywhere")]),
        ...all.slice(0, more ? 60 : ENOUGH).map(line),
        all.length > ENOUGH && !more ? h("button.plain", { type: "button", onclick: () => ((more = true), drawFinds()) }, "Show more") : "",
        all.length ? "" : isReady() ? empty(NO_MATCH) : h("p.empty", { role: "status" }, "Searching"),
    );
}
const nameOf = (page) => (page.part ? `${page.name}: ${page.part}` : page.name);
/* What was opened from the search: its tab, then the thing itself, pressed. */
async function showFound({ page, tab, part, bonus }) {
    if (tab && tab !== page) {
        tabRequest.val = { page, tab, pick: tab };
        await redrawSoon();
        const pane = openPage()?.el.querySelector(`[data-tab="${CSS.escape(String(tab))}"]`);
        pane?.openTab?.();
    }
    if (!part) return;
    const rows = rowsOf(openPage()).filter((row) => row.title.toLowerCase() === part.toLowerCase());
    const row = rows.find(({ sub }) => bonus && sub.toLowerCase().includes(bonus.toLowerCase())) ?? rows[0];
    if (!row) return;
    row.node.closest(".rows")?.openTab?.();
    await redrawSoon();
    row.node.scrollIntoView({ block: "center" });
    if (row.node.matches(".press-tile")) return row.node.click();
    const press = row.node.querySelector("button.row__main, button.cell");
    if (press) edit(rowTargets.get(press), press);
}

/* The systems of a world, by their first page. */
const systemsOf = (where) =>
    pages.filter((page, i) => page.where === where && pages.findIndex((other) => other.name === page.name && other.where === page.where) === i);
const countIn = (system) =>
    pages.filter((other) => other.name === system.name && other.where === system.where).reduce((sum, part) => sum + countOn(part), 0);

/* ---------- A wide window's list of places, always there: the open world's pages under it ---------- */
const placesBar = document.getElementById("places");
let openWhere;
function drawPlaces() {
    const isIn = Boolean(save) && !["login", "opening"].includes(route);
    placesBar.hidden = !isIn;
    if (!isIn || !wide.matches) return;
    const at = pages.find((page) => page.route === route);
    const line = (tag, words, press, props = {}, count = "") => h(tag, { type: "button", onclick: press, ...props }, h("span", {}, words), h("small", {}, count));
    const place = (words, to) => line("button.entry", words, () => go(to), { "aria-current": route === to ? "page" : undefined });
    placesBar.replaceChildren(
        brand(),
        place("Home", ""),
        ...WORLDS.flatMap((where) => {
            const isOpen = openWhere === where;
            const toggle = () => {
                openWhere = isOpen ? undefined : where;
                drawPlaces();
            };
            const count = pages.filter((page) => page.where === where).reduce((sum, page) => sum + countOn(page), 0);
            return [
                line("button.entry", where, toggle, { "aria-expanded": String(isOpen) }, count && !isOpen ? number(count) : ""),
                ...(isOpen
                    ? systemsOf(where).map((page) => {
                          const isHere = at?.name === page.name && at.where === where;
                          return line("button.entry.entry--in", page.name, () => go(page.route), { "aria-current": isHere ? "page" : undefined }, countIn(page) ? number(countIn(page)) : "");
                      })
                    : []),
            ];
        }),
        h("div.places__foot", {}, place("Backups", "backups"), place("What's new", "news"), line("button.entry", "Log out", leave)),
        outside(),
    );
}
const leave = () => {
    logOut();
    go("login");
};
wide.addEventListener("change", () => render());

/* ---------- Home: the injector's codes as a rail, the open world's pages beside them ---------- */
function homeScreen() {
    if (!WORLDS.includes(state.world)) state.world = WORLDS[0];
    const rail = h("nav.rail", { "aria-label": "Worlds" });
    const list = h("div.places");
    const lines = new Map();
    const codes = WORLDS.map((where) => {
        const pick = () => {
            state.world = where;
            keep();
            openWorld();
        };
        return h("button.rail__go", { type: "button", "aria-label": where, onclick: pick }, codeMark(where), h("i"));
    });
    rail.append(...codes);

    function openWorld() {
        const at = WORLDS.indexOf(state.world);
        codes.forEach((code, i) => code.setAttribute("aria-current", i === at));
        lines.clear();
        const systems = systemsOf(state.world);
        list.replaceChildren(
            h("h2", {}, state.world),
            ...systems.map((page) => {
                    const count = h("small");
                    lines.set(page, count);
                    return h(
                        "button.entry",
                        { type: "button", onclick: () => go(page.route) },
                        h("span.entry__name", {}, page.name),
                        count,
                    );
                }),
        );
        update();
    }
    update = () => {
        for (const [page, el] of lines) {
            const count = countIn(page);
            el.textContent = count ? `${number(count)} changed` : "";
        }
        WORLDS.forEach((where, i) =>
            codes[i].classList.toggle("has-changes", pages.some((page) => page.where === where && countOn(page))),
        );
    };
    const gems = numberIn(save, "GemsOwned");
    screen.append(
        h("header.bar", {}, brand(), h("div.bar__end", {}, outside(), h("button.plain", { type: "button", onclick: leave }, "Log out"))),
        h(
            "div.account",
            {},
            h("h1", {}, save.names[0]),
            h("p", {}, plural(save.names.length, "character") + (Number.isFinite(gems) ? `, ${number(gems)} gems` : "")),
            // After an update: its name, one tap from What's new, until What's new is opened (at most a week).
            showNew() &&
                h("button.news-line", { type: "button", onclick: () => go("news") }, h("b", {}, "New"), h("span.news-line__words", {}, NEWS[0].title), icon("arrow")),
        ),
        h("div.panel.index", {}, rail, list),
        h(
            "div.panel.rows",
            {},
            h("button.entry", { type: "button", onclick: () => go("backups") }, h("span.entry__name", {}, "Backups")),
            h("button.entry", { type: "button", onclick: () => go("news") }, h("span.entry__name", {}, "What's new"), h("small", {}, shortDate(NEWS[0].date))),
        ),
        // Most phone players have a PC too (Lumi, 2026-12-18): one quiet line about the injector.
        h(
            "p.promo",
            {},
            "On PC too? The Idleon Injector changes all this live in the game, with more tools. ",
            h("a", { href: "https://github.com/Idleon-Injector/Idleon-Injector/releases/latest", target: "_blank", rel: "noopener" }, "Get it"),
        ),
    );
    openWorld();
    setDock({ find, at: "home" });
}

/* ---------- Backups ---------- */
const when = (at) =>
    new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
async function backupsScreen(isHere) {
    // A backup goes back in as changes: one line on the list of changes, saved (and backed up first) like any other.
    const putIn = async (backup, title, from) => {
        try {
            const { count, note } = await restoreBackup(backup, title);
            if (!count) return tell(note ? `Nothing to put back. ${note}` : "Same as your save now.", from);
            go("changes");
        } catch (error) {
            tell(error.message, from);
        }
    };
    let list = [];
    let failed = false;
    try {
        const backups = await readBackups(save.uid);
        list = backups.map((backup, i) => {
            const word = (text, press) => h("button.row__act.row__act--max.row__act--word", { type: "button", onclick: press }, h("span", {}, text));
            const restore = word("Restore", () => putIn(backup, `Backup from ${when(backup.at)}`, restore));
            return h(
                "div.row",
                {},
                h(
                    "div.row__main",
                    {},
                    h(
                        "span.row__names",
                        {},
                        h("span.row__title", {}, when(backup.at)),
                        i === backups.length - 1 && h("span.row__sub", {}, "The first one stays"),
                    ),
                ),
                word("Download", () => download(backup)),
                restore,
            );
        });
    } catch {
        failed = true;
    }
    if (!isHere()) return;
    const file = h("input", { type: "file", accept: ".json,application/json", hidden: true });
    const importRow = h("div.row", {}, h("button.row__main", { type: "button", onclick: () => file.click() },
        h("span.row__names", {}, h("span.row__title", {}, "Import a backup file"), h("span.row__sub", {}, "One you downloaded before"))));
    file.onchange = async () => {
        const [picked] = file.files;
        file.value = "";
        if (!picked) return;
        let backup;
        try {
            backup = { at: picked.lastModified, save: JSON.parse(await picked.text()) };
        } catch {
            return tell("This file isn't a backup.", importRow);
        }
        putIn(backup, `Backup file ${picked.name}`, importRow);
    };
    screen.append(
        h(
            "header.top.top--plain",
            {},
            h("h1", {}, "Backups"),
            h("p", {}, "Your save as it was before each change. The first and the last five stay here."),
        ),
        h("div.panel", {}, h(list.length ? "div.rows" : "div", {}, list.length ? list : empty(failed ? "This browser can't keep backups." : "None yet."))),
        h("div.panel", {}, h("div.rows", {}, importRow, file)),
    );
    setDock({ buttons: [button("Back", back, true)] });
}

/* ---------- What's new ---------- */
/* A day's lines under their place, said once. `cap` shows that many lines (whole places), the rest wait under "N more". */
function newsDay(day, cap = Infinity) {
    const places = new Map();
    for (const text of day.lines) {
        const [place, ...said] = text.split(": ");
        const words = said.join(": ");
        places.set(place, [...(places.get(place) ?? []), words.charAt(0).toUpperCase() + words.slice(1)]);
    }
    const group = ([place, lines]) => h("div.news-place", {}, h("h3", {}, place), h("ul", {}, lines.map((line) => h("li", {}, line))));
    let shown = 0;
    const first = [];
    const rest = [];
    for (const entry of places) {
        const fits = !rest.length && (shown === 0 || shown + entry[1].length <= cap);
        (fits ? first : rest).push(entry);
        if (fits) shown += entry[1].length;
    }
    if (!rest.length) return h("div.news-places", {}, first.map(group));
    const more = h("div.news-rest", { hidden: true }, rest.map(group));
    const count = rest.reduce((sum, [, lines]) => sum + lines.length, 0);
    // One way: the rest opens where the button was, so nothing above it moves.
    const open = h("button.news-more", { type: "button", onclick: () => ((more.hidden = false), open.remove()) }, icon("chevron"), `${count} more`);
    return h("div.news-places", {}, first.map(group), more, open);
}
/* The newest day open, older ones folded by day. Days this phone hadn't seen say New; opening the screen sees them. */
function newsScreen() {
    const fresh = new Set(unseen().map((day) => day.date));
    markSeen();
    const fold = (day) => {
        const inner = h("div.rows--in.news-in", { hidden: true }, newsDay(day));
        const open = h(
            "button.row__main",
            {
                type: "button",
                "aria-expanded": "false",
                onclick: () => {
                    inner.hidden = !inner.hidden;
                    open.setAttribute("aria-expanded", !inner.hidden);
                },
            },
            icon("chevron"),
            h("span.row__names", {}, h("span.row__title", {}, longDate(day.date)), h("span.row__sub", {}, day.title)),
            h("span.row__value", {}, fresh.has(day.date) ? h("b.news-new", {}, "New") : h("span.span", {}, plural(day.lines.length, "change"))),
        );
        return h("div.bulk", {}, h("div.row.row--bulk.news-fold", {}, open), inner);
    };
    const [newest, ...older] = NEWS;
    screen.append(
        h("header.top.top--plain", {}, h("h1", {}, "What's new"), h("p", {}, "Updates to the editor, newest first.")),
        h(
            "section.panel.news-day",
            {},
            h("h2.band", {}, longDate(newest.date), fresh.has(newest.date) ? h("small.news-new", {}, "New") : h("small", {}, ago(newest.date))),
            h("p.news-sum", {}, newest.title),
            newsDay(newest, 6),
        ),
        older.length && h("section.panel", {}, h("h2.band", {}, "Earlier"), h("div.rows", {}, older.map(fold))),
    );
    setDock({ buttons: [button("Back", back, true)] });
}

/* ---------- A page ---------- */
async function pageScreen(page, isHere) {
    // The page's top shows at once; its rows follow when they're read (a "Reading" line only if that takes a while).
    const top = pageTop(page);
    const wait = h("p.page__wait", { role: "status" }, "Reading");
    screen.append(top, wait);
    for (const other of document.getElementById("pages").children) other.hidden = true;
    document.body.scrollTo(0, 0);
    const shown = await showPage(page);
    if (!isHere()) return;
    wait.remove();
    top.after(...[partsOf(page), page.who && whoBar(page)].filter(Boolean));
    shown?.el.classList.remove("is-arriving");
    void shown?.el.offsetWidth; // so it fades in again on each visit
    shown?.el.classList.add("is-arriving");
    setDock({ find });
    const found = pending;
    if (found) return () => showFound(found);
}

/* ---------- The list of changes ---------- */
/* A line away from its page says whose it is. */
const listTarget = (line, short = false) => {
    const target = lineTarget(line);
    const [id, who] = line.page.split("#");
    if (!pages.find((page) => page.id === id)?.who) return target;
    const whose = names()[Number(who)];
    return Object.defineProperties(target, {
        keys: { get: () => [line] },
        title: { get: () => (short ? whose : line.title()) },
        sub: { get: () => [!short && whose, line.sub()].filter(Boolean).join(", ") },
    });
};
/* One press that set many is one line. It opens in place to change single ones, and goes or comes back as a whole. */
function bulkRow(bulk, lines) {
    const held = () => lines.filter(isChanged);
    const name = h("span.row__title");
    const what = h("span.row__sub");
    const value = h("span.row__value");
    const inner = h("div.rows.rows--in", { hidden: true });
    let rows = [];
    const toggle = () => {
        closeEditor();
        if (!rows.length) {
            rows = lines.map((line) => valueRow(listTarget(line, Boolean(bulk.title)), { edit, list: true }));
            inner.append(...rows.map((row) => row.el));
        }
        inner.hidden = !inner.hidden;
        open.setAttribute("aria-expanded", !inner.hidden);
    };
    const open = h(
        "button.row__main",
        { type: "button", "aria-expanded": "false", onclick: toggle },
        icon("chevron"),
        h("span.row__names", {}, name, what),
        value,
    );
    const act = h("button.row__act", { type: "button" });
    const row = h("div.row.row--bulk", {}, open, act);
    let last = copyChanges(lines);
    act.addEventListener("click", () => (held().length ? takeBack(lines) : putBack(last)));
    function refresh() {
        const mine = held();
        const gone = !mine.length;
        if (!gone) last = copyChanges(lines);
        const count = mine.length || lines.length;
        name.textContent = `${bulk.title ? `${bulk.title}, ` : ""}${number(count)} ${count === 1 ? bulk.one : bulk.many}`;
        const subs = new Set(lines.map((line) => line.sub()));
        what.textContent = subs.size === 1 ? [...subs][0] : "";
        row.classList.toggle("is-gone", gone);
        value.replaceChildren();
        value.classList.toggle("is-changed", !gone);
        if (!gone) {
            const look = read(mine);
            if (mine[0].kind !== "number") value.append(h("b", {}, look.same ? wordFor(mine[0], look.value) : look.now));
            else if (look.same) value.append(icon("arrow"), h("b", {}, look.now));
            else if (look.each) value.append(h("b", {}, plus(look.each)), h("span.cap", {}, "each"));
            else value.append(h("span.span", {}, look.now));
        }
        rows.forEach((line) => line.update());
        act.className = `row__act row__act--${gone ? "back" : "remove"}`;
        act.replaceChildren(icon(gone ? "undo" : "close"));
        act.setAttribute("aria-label", `${gone ? "Put back" : "Remove"} ${name.textContent}`);
    }
    refresh();
    return { el: h("div.bulk", {}, row, inner), update: refresh };
}
/* What a page's button changed that isn't a number, a switch or a pick of a row. */
function otherRow(other) {
    const act = h("button.row__act.row__act--remove", { type: "button", "aria-label": `Remove ${other.title}` }, icon("close"));
    const who = other.page.split("#")[1];
    const el = h(
        "div.row",
        {},
        h(
            "div.row__main",
            {},
            h("span.row__names", {}, h("span.row__title", {}, other.title), h("span.row__sub", {}, other.note ?? (who ? names()[Number(who)] : ""))),
            h("span.row__value.is-changed", {}, h("b", {}, other.sub)),
        ),
        act,
    );
    act.addEventListener("click", async () => {
        await dropPaths(other.paths);
        el.remove();
    });
    return { el, update() {} };
}
const plus = (step) => `${step > 0 ? "+" : "−"}${number(Math.abs(step))}`;

const back = () => (history.length > 1 ? history.back() : go(""));
async function changesScreen(isHere) {
    await readAgain();
    if (!isHere()) return;
    const groups = pages
        .map((page) => {
            const bulks = new Map();
            const rows = [];
            for (const line of changedLines().filter((each) => each.page.split("#")[0] === page.id)) {
                const bulk = bulkOf(line);
                if (!bulk) rows.push(line);
                else if (bulks.has(bulk.id)) bulks.get(bulk.id).lines.push(line);
                else bulks.set(bulk.id, { bulk, lines: [line] });
            }
            for (const [id, { lines }] of bulks) if (lines.length === 1) rows.push(...lines) && bulks.delete(id);
            return {
                page,
                count: h("small"),
                rows: [
                    ...[...bulks.values()].map(({ bulk, lines }) => bulkRow(bulk, lines)),
                    ...rows.map((line) => valueRow(listTarget(line), { edit, list: true })),
                    ...changedOthers()
                        .filter((other) => other.page.split("#")[0] === page.id)
                        .map(otherRow),
                ],
            };
        })
        .filter((group) => group.rows.length);
    // A backup put back in belongs to no page: its own group, first.
    const restored = () => changedOthers().filter((other) => !pages.some((page) => page.id === other.page.split("#")[0]));
    if (restored().length) groups.unshift({ name: "Backups", count: h("small"), counted: () => restored().length, rows: restored().map(otherRow) });
    // Nothing is ever saved without a line here, even if no page shows it any more.
    const loose = loosePaths();
    const title = h("h1");
    const words = h("p");
    const next = button("Continue", () => go("save"), true);
    update = () => {
        const count = countAll();
        title.textContent = count ? plural(count, "change") : "No changes";
        words.textContent = [count ? "Nothing is saved yet." : "Change something on a page first.", notice].filter(Boolean).join(" ");
        next.disabled = !count;
        for (const group of groups) {
            group.rows.forEach((row) => row.update());
            group.count.textContent = number(group.counted?.() ?? countOn(group.page));
        }
    };
    const panels = groups.map((group) =>
        h(
            "section.panel",
            {},
            h("h2.band", {}, group.name ?? nameOf(group.page), group.count),
            h("div.rows", {}, group.rows.map((row) => row.el)),
        ),
    );
    if (loose.length) {
        const drop = async () => {
            await dropPaths(loose);
            panel.remove();
        };
        const panel = h(
            "section.panel",
            {},
            h("h2.band", {}, "Other", h("small", {}, number(loose.length))),
            h("div.rows", {}, h("button.entry", { type: "button", onclick: drop }, plural(loose.length, "value"), h("small", {}, "Remove"))),
        );
        panels.push(panel);
    }
    if (!panels.length) screen.append(quiet(mark("still"), title, words));
    else screen.append(h("header.top.top--plain", {}, title, words), ...panels);
    setDock({ buttons: panels.length ? [button("Back", back), next] : [button("Home", () => go(""), true)] });
    update();
}

/* ---------- Saving ---------- */
let step = "close";
let why = "";
let savedCount = 0;
let withoutBackup = false;
/* One line of the panel: a mark that says how far it is, then what. */
const part = (look, words, note) =>
    h(
        `li.part.part--${look}`,
        {},
        h("span.part__mark", {}, { done: icon("check"), wrong: icon("warning"), now: h("i"), wait: h("i") }[look]),
        h("span.part__words", {}, words),
        h("small", {}, note),
    );
const numbered = (n, words, note) =>
    h("li.part", {}, h("span.part__number", {}, n), h("span.part__words", {}, words, note && h("small", {}, note)));

let progress = () => {};
async function runSave() {
    const count = countAll();
    const turn = (next) => {
        step = next;
        if (route === "save") saveScreen();
    };
    try {
        const newest = await readSave();
        if (newest.savedAt !== save.savedAt) {
            await openSave(newest);
            // Already in there: an earlier try landed, only its answer got lost.
            if (hasChanges()) return turn("open");
            savedCount = count;
            return turn("done");
        }
        try {
            await keepBackup(save);
        } catch {
            if (!withoutBackup) return turn("backup");
        }
        progress();
        const after = await writeFields(save, fieldsToWrite());
        savedCount = count;
        await openSaved(after);
        turn("done");
    } catch (error) {
        why = error.message;
        if (error.code === "changed") await readSave().then(openSave, () => {});
        turn({ changed: "open", offline: "offline", login: "login", unsure: "unsure" }[error.code] ?? "wrong");
    } finally {
        withoutBackup = false;
    }
}
function saveScreen() {
    update = () => {};
    const waiting = countAll();
    if (step === "close" && !waiting) return go("");
    const what = plural(waiting || savedCount, "change");
    const start = () => {
        step = "run";
        saveScreen();
        runSave();
    };
    const toChanges = () => button("Changes", () => go("changes"));
    const again = () => button("Try again", start, true);
    const nothingSaved = () => [part("wrong", "Nothing was saved"), part("done", `${what} kept here`)];
    const looks = {
        close: () => ({
            title: "Close Idleon first",
            text: "On every device, or you lose what you play after this.",
            list: [
                numbered("1", "Go to character select", "This uploads your newest progress."),
                numbered("2", "Close the game"),
            ],
            buttons: [button("Back", back), button("It's closed, save", start, true)],
        }),
        run: () => ({
            title: "Saving",
            text: "Keep this page open.",
            list: [part("now", "Backup"), part("wait", what), part("wait", "Final check")],
            buttons: [button("Saving", undefined, true)],
        }),
        done: () => ({
            title: "Saved",
            text: "Open Idleon now to see your changes.",
            list: [part("done", "Backup"), part("done", what), part("done", "Final check")],
            buttons: [button("Home", () => go(""), true)],
        }),
        open: () => ({
            title: "Idleon saved in between",
            text: "Your changes now sit on that newer save. Make sure the game is closed, then try again.",
            // Something bought in between changes what a waiting restore does.
            list: [...nothingSaved(), ...[notice, ...changedOthers().map((other) => other.note)].filter(Boolean).map((words) => part("wrong", words))],
            buttons: [toChanges(), again()],
        }),
        offline: () => ({
            title: "No connection",
            text: "Check your internet, then try again.",
            list: nothingSaved(),
            buttons: [toChanges(), again()],
        }),
        unsure: () => ({
            title: "The connection dropped",
            text: "It may have saved already. Try again to check.",
            list: [part("wrong", "Not sure if it saved"), part("done", `${what} kept here`)],
            buttons: [toChanges(), again()],
        }),
        backup: () => ({
            title: "No room for a backup",
            text: "This browser can't keep one. Download it, then save.",
            list: nothingSaved(),
            buttons: [
                toChanges(),
                button(
                    "Download and save",
                    () => {
                        download({ at: Date.now(), save });
                        withoutBackup = true;
                        start();
                    },
                    true,
                ),
            ],
        }),
        wrong: () => ({ title: "Couldn't save", text: why, list: nothingSaved(), buttons: [toChanges(), again()] }),
        login: () => ({
            title: "Log in again",
            text: "Your login ran out.",
            list: nothingSaved(),
            buttons: [toChanges(), button("Log in", () => go("login"), true)],
        }),
    };
    const look = looks[step]();
    const list = h(step === "close" ? "ol.parts" : "ul.parts", {}, look.list);
    progress = () => list.replaceChildren(part("done", "Backup"), part("now", what), part("wait", "Final check"));
    screen.replaceChildren(
        quiet(
            mark({ run: "run", done: "done" }[step] || "still"),
            h("h1", {}, look.title),
            h("p", {}, look.text),
            list,
        ),
    );
    setDock({ buttons: look.buttons });
    if (step === "run") look.buttons[0].disabled = true;
    // A phone's first save: a copy to keep, one press, as a browser may clear the backups it keeps (Safari after a week).
    if (step === "close")
        readBackups(save.uid).then((kept) => {
            if (kept.length || step !== "close" || !list.isConnected) return;
            const offer = h(
                "p.small.first-copy",
                {},
                "First save here. ",
                h("button.plain", { type: "button", onclick: () => (download({ at: Date.now(), save }), offer.replaceChildren("Copy downloaded.")) }, "Download a copy first"),
            );
            list.after(offer);
        }, () => {});
    document.body.scrollTo(0, 0);
}

/* ---------- Login ---------- */
const LOGIN = "pending-login";
const started = () => JSON.parse(sessionStorage.getItem(LOGIN));
let loginWords = "";
let loginWay = null; // "email" or "steam" while that login is open; Google and Apple wait in sessionStorage
let nextCheck;
let checking = false;
let unreached = 0;
async function checkLogin() {
    clearTimeout(nextCheck);
    const login = started();
    if (!login || checking || route !== "login") return;
    checking = true;
    try {
        const answer = await (login.way === "apple" ? checkAppleLogin : checkGoogleLogin)(login);
        if (answer === "done") {
            sessionStorage.removeItem(LOGIN);
            return openAccount();
        }
        if (answer === "slower") {
            login.interval += 5;
            sessionStorage.setItem(LOGIN, JSON.stringify(login));
        }
        unreached = 0;
    } catch (error) {
        // A lost connection passes, said after a few tries; any other answer ends this code.
        if (error.code !== "offline") {
            sessionStorage.removeItem(LOGIN);
            loginWords = error.message;
            return render();
        }
        if (++unreached === 3) {
            loginWords = `Can't reach ${login.way === "apple" ? "Apple" : "Google"}. Check your connection, or allow this site in your blocker.`;
            return render();
        }
    } finally {
        checking = false;
    }
    nextCheck = setTimeout(checkLogin, login.interval * 1000);
}
// Phones pause a page in the background, so a waiting login is checked as soon as the player is back.
document.addEventListener("visibilitychange", () => document.hidden || checkLogin());

function loginScreen() {
    const login = started();
    const words = h("p.small", { role: "alert" }, loginWords);
    loginWords = "";
    // A tap can land on the button's mark or name: the button is the one it was set on.
    const begin = (start) => async (event) => {
        const tapped = event.currentTarget;
        tapped.disabled = true;
        words.textContent = "";
        try {
            sessionStorage.setItem(LOGIN, JSON.stringify(await start()));
            render();
        } catch (error) {
            tapped.disabled = false;
            words.textContent = error.message;
        }
    };
    const copy = async (event) => {
        try {
            await navigator.clipboard.writeText(login.userCode);
            event.target.textContent = "Copied";
        } catch {
            words.textContent = "Couldn't copy. Hold the code to copy it.";
        }
    };
    const restart = () => {
        sessionStorage.removeItem(LOGIN);
        render();
    };
    const open = (way) => () => {
        loginWay = way;
        render();
    };
    // Email and Steam end in one tap on Log in; the fields stay as typed when the server says no.
    const send = (fields, logIn) => {
        const form = h("form.login-form", {}, fields, h("button.btn.btn--main", { type: "submit" }, "Log in"));
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const submit = form.querySelector("[type=submit]");
            if (submit.disabled) return;
            submit.disabled = true;
            submit.textContent = "Logging in…";
            words.textContent = "";
            try {
                await logIn(...[...form.elements].filter((el) => el.tagName === "INPUT").map((el) => el.value));
                loginWay = null;
                return openAccount();
            } catch (error) {
                words.textContent = error.message;
            }
            submit.disabled = false;
            submit.textContent = "Log in";
        });
        return form;
    };
    const field = (props) => h("input.login-field", { required: true, spellcheck: false, autocapitalize: "off", ...props });
    const back = h("button.plain", { type: "button", onclick: open(null) }, "Other logins");
    screen.append(
        !login && loginWay === "email"
            ? quiet(
                  brand(),
                  h("h1", {}, "Email login"),
                  h("p", {}, "The email and password you use in the game."),
                  send(
                      [
                          field({ type: "email", name: "email", autocomplete: "username", placeholder: "Email", "aria-label": "Email" }),
                          field({ type: "password", name: "password", autocomplete: "current-password", placeholder: "Password", "aria-label": "Password" }),
                      ],
                      emailLogin,
                  ),
                  back,
                  words,
              )
            : !login && loginWay === "steam"
            ? quiet(
                  brand(),
                  h("h1", {}, "Steam login"),
                  h("p", {}, "Log in on Steam. It sends you to a legendsofidleon.com page: copy that page's whole address, come back and paste it here."),
                  h("div.ways", {}, h("a.btn", { href: STEAM_LOGIN, target: "_blank", rel: "noopener" }, "Open Steam")),
                  send([field({ type: "text", inputmode: "url", name: "address", autocomplete: "off", placeholder: "Paste the address", "aria-label": "The address Steam sent you to" })], steamLogin),
                  back,
                  words,
              )
            : login?.way === "apple"
            ? quiet(
                  brand(),
                  h("h1", {}, "Apple login"),
                  h("p", {}, "Open Apple and log in there. Then come back here."),
                  h("div.ways", {}, h("a.btn.btn--main", { href: login.url, target: "_blank", rel: "noopener" }, "Open Apple")),
                  h("button.plain", { type: "button", onclick: restart }, "Other logins"),
                  words,
              )
            : login
            ? quiet(
                  brand(),
                  h("h1", {}, "Your code"),
                  h("p", {}, "Copy it, open Google and paste it there. Then come back here."),
                  h("div.login-code", {}, h("b", {}, login.userCode), h("button.tool", { type: "button", onclick: copy }, "Copy")),
                  h("div.ways", {}, h("a.btn.btn--main", { href: login.url, target: "_blank", rel: "noopener" }, "Open Google")),
                  h("button.plain", { type: "button", onclick: restart }, "New code"),
                  words,
              )
            : quiet(
                  brand(),
                  h("h1", {}, "Log in"),
                  h("p", {}, "Use the same login as in the game."),
                  h(
                      "div.ways",
                      {},
                      [
                          ["google", "Google", begin(startGoogleLogin)],
                          ["apple", "Apple", begin(startAppleLogin)],
                          ["mail", "Email", open("email")],
                          ["steam", "Steam", open("steam")],
                      ].map(([mark, name, press]) => h("button.btn.way", { type: "button", onclick: press }, icon(mark), h("span", {}, name))),
                  ),
                  words,
                  h(
                      "div.login-foot",
                      {},
                      h(
                          "div.login-foot__words",
                          {},
                          // Before logging in: when the site last changed, so a first visit sees it's looked after.
                          h("p.small", {}, `Updated ${ago(NEWS[0].date).toLowerCase() || shortDate(NEWS[0].date)}. `, h("a.news-link", { href: "#/news" }, "What's new")),
                          h("p.small", {}, "Not made by or connected to the game's developer."),
                      ),
                      outside(),
                  ),
              ),
    );
    setDock({ none: true });
    if (login) nextCheck = setTimeout(checkLogin, login.interval * 1000);
}

/* Reads the account's save, then shows where the player was. */
/*
 * Fetches every page's code and the game's lists while the player looks around, so a page opens without waiting on
 * them one by one. ponytail: about 2.7 MB once a visit (the browser keeps them); only what a page asks for, if data
 * ever matters more than speed.
 */
let warmed = false;
function warmUp() {
    if (warmed) return;
    warmed = true;
    (window.requestIdleCallback ?? setTimeout)(async () => {
        const lists = (await import("./game/index.js")).default.map((name) => `./game/${name}`);
        const queue = [...new Set(pages.map((page) => page.file)), ...lists];
        const next = async () => {
            for (let file; (file = queue.shift()); ) await import(file).catch(() => {});
        };
        await Promise.all([next(), next(), next()]);
    });
}
async function openAccount() {
    route = "opening";
    screen.replaceChildren(quiet(mark("run"), h("h1", {}, "Reading your save")));
    showPage();
    setDock({ none: true });
    try {
        const newest = await readSave();
        classNames = (await import("./game/ClassNames.js")).default;
        await openSave(newest);
        warmUp();
    } catch (error) {
        console.error(error);
        if (error.code === "login") loginWords = error.message;
        else {
            const out = () => {
                logOut();
                render();
            };
            screen.replaceChildren(
                quiet(mark("still"), h("h1", {}, "Couldn't open your save"), h("p", {}, error.message)),
            );
            setDock({ buttons: [button("Log out", out), button("Try again", openAccount, true)] });
            return;
        }
    }
    render();
}

/* ---------- Where you are ---------- */
history.scrollRestoration = "manual";
const spots = {};
let route;
let lastY = 0;
let turn = 0;
document.body.addEventListener("scroll", () => (lastY = document.body.scrollTop), { passive: true });
async function render() {
    const next = decodeURIComponent(location.hash.slice(2));
    if (!isLoggedIn() && next !== "login" && next !== "news") return location.replace("#/login");
    if (isLoggedIn() && !save) return openAccount();
    if (isLoggedIn() && next === "login") return location.replace(hasChanges() ? "#/changes" : "#/");
    if (route !== undefined) spots[route] = lastY;
    const mine = ++turn;
    const isHere = () => mine === turn;
    clearTimeout(nextCheck);
    closeEditor();
    closeSearch();
    update = () => {};
    finds?.remove();
    finds = undefined;
    main.classList.remove("is-searching");
    if (next !== "save") step = "close";
    route = next;
    const page = pages.find((entry) => entry.route === route);
    if (page) openWhere = page.where;
    drawPlaces();
    if (!page) await showPage();
    if (!isHere()) return;
    screen.replaceChildren();
    const screens = { changes: changesScreen, save: saveScreen, login: loginScreen, backups: backupsScreen, news: newsScreen };
    const after = await (page ? pageScreen(page, isHere) : (screens[route] ?? homeScreen)(isHere));
    if (!isHere()) return;
    document.title = page ? `${nameOf(page)} - Idleon Editor` : "Idleon Editor";
    document.body.scrollTo(0, pending || ["changes", "save"].includes(route) ? 0 : (spots[route] ?? 0));
    if (typeof after === "function") after();
    pending = undefined;
    main.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
}
addEventListener("hashchange", render);
addEventListener("keydown", () => document.body.classList.add("by-key"), true);
addEventListener("pointerdown", () => document.body.classList.remove("by-key"), true);
render();
