import {
    changedKeys,
    characters,
    commit,
    copyChanges,
    countOn,
    gems,
    isChanged,
    items,
    keep,
    now,
    onChange,
    packItems,
    pages,
    putBack,
    reset,
    set,
    stampItems,
    state,
    statueItems,
    statueKey,
    takeBack,
} from "./store.js";
import { codeMark, codeOf, h, icon, mark, number, plural, read, switchRow, tabs, tool, tray, valueRow, wave } from "./pieces.js";
import { button, closeEditor, closeSearch, edit, go, setDock, updateDock } from "./dock.js";

const screen = document.getElementById("screen");
const WORLDS = [...new Set(pages.map((page) => page.where))];
const READY = { Stamps: "stamps", Statues: "statues", Bundles: "bundles" };
const routeOf = (page) => READY[page] || `page/${encodeURIComponent(page)}`;
const whereOf = (page) => pages.find((entry) => entry.name === page).where;
const fits = (target, text) => `${target.title} ${target.sub}`.toLowerCase().includes(text);
const oneRow = (item) => ({ ...item, keys: [item.key] });
const NO_MATCH = "Nothing here matches.";

let update = () => {};
onChange(() => {
    update();
    updateDock();
});

/* ---------- Shared screen parts ---------- */
const empty = (text) => h("p.empty", {}, text);
/* A screen with one thing to say: the mark in the open space, the words and buttons down at the thumb. */
const quiet = (art, ...said) =>
    h("div.quiet", {}, h("div.quiet__art", {}, art), h("div.quiet__in", { role: "status" }, said));
const brand = () =>
    h("div.brand", {}, icon("mark"), h("span.brand__words", {}, h("b", {}, "IDLEON"), h("span", {}, "EDITOR")));

/* A page's top: its way back wears its world's code, as the injector's sidebar does. */
function pageTop(page) {
    const where = whereOf(page);
    const leave = () => {
        state.world = where;
        keep();
        go("");
    };
    return h(
        "header.top",
        {},
        h("button.back", { type: "button", "aria-label": `Back to ${where}`, onclick: leave }, icon("chevron"), codeMark(where)),
        h("h1", {}, page),
    );
}

/* Search everywhere: pages first, then the rows of each page. It covers the page while there are words in the field. */
let finds;
let pending;
function everywhere(text) {
    finds?.remove();
    finds = undefined;
    screen.classList.toggle("is-searching", Boolean(text));
    if (!text) return;
    closeEditor();
    const open = (route, then) => () => {
        pending = then;
        closeSearch();
        if (location.hash === `#/${route}`) render();
        else go(route);
    };
    const line = (name, sub, press) =>
        h("button.entry", { type: "button", onclick: press }, h("span.entry__name", {}, name), h("small", {}, sub));
    const starts = (page) => page.name.toLowerCase().startsWith(text);
    const groups = [
        [
            "Pages",
            pages
                .filter((page) => `${page.name} ${page.where}`.toLowerCase().includes(text))
                .sort((a, b) => starts(b) - starts(a))
                .map((page) => line(page.name, page.where, open(routeOf(page.name)))),
        ],
        [
            "Stamps",
            stampItems
                .filter((item) => fits(item, text))
                .map((item) => line(item.title, item.sub, open("stamps", { group: item.group, key: item.key }))),
        ],
        [
            "Statues",
            statueItems
                .filter((item) => fits(item, text))
                .map((item) => line(item.title, item.sub, open("statues", { statue: item.id }))),
        ],
        [
            "Bundles",
            packItems
                .filter((item) => fits(item, text))
                .map((item) => line(item.title, "", open("bundles", { key: item.key }))),
        ],
    ].filter(([, lines]) => lines.length);
    finds = h(
        "div.finds",
        {},
        groups.map(([name, lines]) =>
            h("section.panel", {}, h("h2.band", {}, name, h("small", {}, number(lines.length))), lines.slice(0, 12)),
        ),
        !groups.length && empty(NO_MATCH),
    );
    screen.append(finds);
    scrollTo(0, 0);
}
/* A row opened from the search: bring it up and hand it to the number editor. */
function showFound(row) {
    if (!row) return;
    row.el.scrollIntoView({ block: "center" });
    const main = row.el.querySelector("button.row__main");
    if (main) edit(row.target, main);
}

/* ---------- Home: the injector's codes as a rail, the open world's pages beside them ---------- */
function homeScreen() {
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
    rail.append(h("span.rail__open"), ...codes);

    function openWorld() {
        const at = WORLDS.indexOf(state.world);
        codes.forEach((code, i) => code.setAttribute("aria-current", i === at));
        rail.style.setProperty("--i", at);
        rail.classList.toggle("is-first", at === 0);
        lines.clear();
        const places = pages.filter((page) => page.where === state.world);
        list.replaceChildren(
            h("h2", {}, state.world),
            ...places.map((page) => {
                const count = h("small");
                lines.set(page.name, count);
                return h(
                    "button.entry",
                    { type: "button", onclick: () => go(routeOf(page.name)) },
                    h("span.entry__name", {}, page.name),
                    count,
                );
            }),
        );
        update();
    }
    update = () => {
        for (const [page, el] of lines) {
            const count = READY[page] ? countOn(page) : 0;
            el.textContent = count ? `${number(count)} changed` : "";
        }
        WORLDS.forEach((where, i) => {
            const has = Object.keys(READY).some((page) => whereOf(page) === where && countOn(page));
            codes[i].classList.toggle("has-changes", has);
        });
    };
    const leave = () => {
        state.in = false;
        keep();
        go("login");
    };
    screen.append(
        h("header.bar", {}, brand(), h("button.plain", { type: "button", onclick: leave }, "Log out")),
        h(
            "div.account",
            {},
            h("h1", {}, characters[0].name),
            h("p", {}, `${characters.length} characters, ${number(gems)} gems`),
        ),
        h("div.panel.index", {}, rail, list),
    );
    openWorld();
    setDock({ everywhere, at: "home" });
}

/* ---------- A page with one list: panel, sticky head, tray, rows, search ---------- */
const listPanel = (head, lists) => h("div.panel", {}, h("div.head", {}, h("div.head__in", {}, head)), lists);
const hideOthers = (rows, words) => rows.forEach((row) => (row.el.hidden = Boolean(words) && !fits(row.target, words)));
const shownOf = (rows) => rows.filter((row) => !row.el.hidden);
const keysOf = (rows) => rows.flatMap((row) => row.target.keys);

/* ---------- Stamps ---------- */
function stampsScreen() {
    if (pending?.group) state.group = pending.group;
    const names = ["Combat", "Skills", "Misc"];
    const rows = stampItems.map((item) =>
        valueRow({ ...oneRow(item), locked: () => !item.owned && now(item.key) === 0 }, { edit }),
    );
    const inTab = (name) => shownOf(rows).filter((row) => row.target.group === name);
    const lists = names.map((name) =>
        h("div.rows", {}, rows.filter((row) => row.target.group === name).map((row) => row.el), empty(NO_MATCH)),
    );
    const capOf = (key) => items.get(key).cap;
    const below = (key) => now(key) !== capOf(key);
    const max = (which) => (event) => {
        set(keysOf(which()).filter(below), capOf, "stamps/max");
        wave(event.target);
    };
    const maxTab = tool("", max(() => inTab(state.group)));
    const maxAll = tool(`Max all ${rows.length}`, max(() => rows));
    const tools = tray([maxTab, maxAll]);
    const openGroup = () => lists.forEach((list, i) => (list.hidden = names[i] !== state.group));
    const bar = tabs(names, state.group, (name) => {
        closeEditor();
        state.group = name;
        keep();
        openGroup();
        update();
        const panel = screen.querySelector(".panel");
        if (panel.getBoundingClientRect().top < 0) scrollTo(0, panel.offsetTop);
    });
    let text = "";
    const here = (words) => {
        text = words;
        hideOthers(rows, words);
        names.forEach((name, i) => {
            const count = inTab(name).length;
            bar.count(name, words ? ` ${count}` : "");
            lists[i].classList.toggle("is-empty", !count);
        });
        update();
    };
    update = () => {
        rows.forEach((row) => row.update());
        const keys = keysOf(inTab(state.group));
        tools.update(text ? `${keys.length} matching` : `${state.group} stamps`, keys);
        maxTab.textContent = `Max ${keys.length}`;
        maxTab.disabled = !keys.some(below);
        maxAll.hidden = Boolean(text);
        maxAll.disabled = !keysOf(rows).some(below);
    };
    openGroup();
    screen.append(pageTop("Stamps"), listPanel([bar.el, tools.el], lists));
    setDock({ here, everywhere, label: "Stamps" });
    update();
    return () => showFound(rows.find((row) => row.target.key === pending?.key));
}

/* ---------- Statues ---------- */
const ALL = "all";
const job = (character) => `${character.cls}, level ${character.level}`;
function statuesScreen() {
    const everyone = () => state.who === ALL;
    const list = h("div.rows");
    let rows = [];
    let text = "";
    const name = h("b");
    const about = h("small");
    const picker = h(
        "button.who__pick",
        { type: "button", "aria-haspopup": "dialog", onclick: () => pickCharacter() },
        h("span.who__names", {}, name, about),
        icon("chevron"),
    );
    const goTo = (who) => {
        if (!everyone()) state.lastWho = state.who;
        state.who = who;
        keep();
        build();
    };
    const all = h(
        "button.who__all",
        { type: "button", onclick: () => goTo(everyone() ? (state.lastWho ?? 0) : ALL) },
        `All ${characters.length}`,
    );
    const setAll = tool("", () => {
        const some = shownOf(rows);
        edit(
            {
                keys: keysOf(some),
                title: plural(some.length, "statue"),
                sub: everyone() ? "All characters" : characters[state.who].name,
                bulk: `statues/many/${state.who}`,
            },
            setAll,
        );
    });
    const tools = tray([setAll]);

    function build() {
        closeEditor();
        const character = characters[state.who];
        const who = everyone() ? "all characters" : character.name;
        const whos = everyone() ? characters.map((each) => each.id) : [state.who];
        name.textContent = everyone() ? "All characters" : character.name;
        about.textContent = everyone() ? "A number goes to all of them" : job(character);
        all.setAttribute("aria-pressed", everyone());
        rows = statueItems.map((statue) =>
            valueRow(
                {
                    ...statue,
                    keys: whos.map((id) => statueKey(id, statue.id)),
                    note: `${statue.sub}, ${who}`,
                    bulk: everyone() ? `statues/one/${statue.id}` : undefined,
                },
                { edit },
            ),
        );
        list.replaceChildren(...rows.map((row) => row.el), empty(NO_MATCH));
        here(text);
    }
    function pickCharacter() {
        closeEditor();
        const sheet = h("dialog.sheet", { "aria-label": "Character" });
        const lines = characters.map((character) => {
            const count = changedKeys().filter((key) => key.startsWith(`statues/${character.id}/`)).length;
            const pick = () => {
                sheet.close();
                goTo(character.id);
            };
            return h(
                "button.entry",
                { type: "button", "aria-current": state.who === character.id ? "true" : undefined, onclick: pick },
                h("span.entry__name", {}, character.name, h("small", {}, job(character))),
                h("small", {}, count ? `${count} changed` : ""),
            );
        });
        sheet.append(h("h2", {}, "Character"), h("div.sheet__list", {}, lines));
        sheet.addEventListener("click", (event) => event.target === sheet && sheet.close());
        sheet.addEventListener("close", () => {
            sheet.remove();
            if (!document.body.classList.contains("by-key")) document.activeElement?.blur();
        });
        document.body.append(sheet);
        sheet.showModal();
    }
    const here = (words) => {
        text = words;
        hideOthers(rows, words);
        list.classList.toggle("is-empty", !shownOf(rows).length);
        update();
    };
    update = () => {
        rows.forEach((row) => row.update());
        const some = shownOf(rows);
        tools.update(text ? `${some.length} matching` : "Statue levels", keysOf(some));
        setAll.textContent = `Set all ${some.length}`;
        setAll.disabled = !some.length;
    };
    screen.append(pageTop("Statues"), listPanel([h("div.who", {}, picker, all), tools.el], list));
    setDock({ here, everywhere, label: "Statues" });
    build();
    return () => showFound(rows.find((row) => row.target.id === pending?.statue));
}

/* ---------- Bundles ---------- */
function bundlesScreen() {
    const rows = packItems.map(switchRow);
    const list = h("div.rows", {}, rows.map((row) => row.el), empty(NO_MATCH));
    let text = "";
    const allOn = tool("", (event) => {
        set(
            keysOf(shownOf(rows)).filter((key) => !now(key)),
            true,
            "bundles/all",
        );
        wave(event.target);
    });
    const tools = tray([allOn]);
    const here = (words) => {
        text = words;
        hideOthers(rows, words);
        list.classList.toggle("is-empty", !shownOf(rows).length);
        update();
    };
    update = () => {
        rows.forEach((row) => row.update());
        const keys = keysOf(shownOf(rows));
        const owned = keys.filter(now).length;
        tools.update(text ? `${keys.length} matching` : `${owned} of ${keys.length} owned`, keys);
        allOn.textContent = text ? "Turn these on" : "Turn all on";
        allOn.disabled = owned === keys.length;
    };
    screen.append(pageTop("Bundles"), listPanel([tools.el], list));
    setDock({ here, everywhere, label: "Bundles" });
    update();
    return () => showFound(rows.find((row) => row.target.key === pending?.key));
}

/* ---------- The list of changes ---------- */
/* One press that set many is one line. It opens in place to change single ones, and goes or comes back as a whole. */
function bulkWords(id, count) {
    const [page, what, which] = id.split("/");
    if (page === "stamps") return [`${count} set to max`, ""];
    if (page === "bundles") return [`${count} turned on`, ""];
    if (what === "one") return [statueItems[which].title, `${statueItems[which].sub}, all characters`];
    return [plural(count, "statue"), which === ALL ? "All characters" : characters[which].name];
}
function bulkRow(id, keys) {
    const held = () => keys.filter(isChanged);
    const name = h("span.row__title");
    const sub = h("span.row__sub");
    const value = h("span.row__value");
    const inner = h("div.rows.rows--in", { hidden: true });
    let lines = [];
    const toggle = () => {
        closeEditor();
        if (!lines.length) {
            lines = keys.map((key) => valueRow(oneRow(items.get(key)), { edit, list: true }));
            inner.append(...lines.map((line) => line.el));
        }
        inner.hidden = !inner.hidden;
        open.setAttribute("aria-expanded", !inner.hidden);
    };
    const open = h(
        "button.row__main",
        { type: "button", "aria-expanded": "false", onclick: toggle },
        icon("chevron"),
        h("span.row__names", {}, name, sub),
        value,
    );
    const act = h("button.row__act", { type: "button" });
    const row = h("div.row.row--bulk", {}, open, act);
    let last = copyChanges(keys);
    act.addEventListener("click", () => (held().length ? takeBack(keys) : putBack(last)));
    function refresh() {
        const mine = held();
        const gone = !mine.length;
        if (!gone) last = copyChanges(keys);
        [name.textContent, sub.textContent] = bulkWords(id, mine.length || keys.length);
        row.classList.toggle("is-gone", gone);
        value.replaceChildren();
        if (!gone && id.startsWith("statues")) {
            const look = read(mine);
            value.classList.add("is-changed");
            if (look.same) value.append(icon("arrow"), h("b", {}, look.now));
            else if (look.each) value.append(h("b", {}, plus(look.each)), h("span.cap", {}, "each"));
            else value.append(h("span.span", {}, look.now));
        }
        lines.forEach((line) => line.update());
        act.className = `row__act row__act--${gone ? "back" : "remove"}`;
        act.replaceChildren(icon(gone ? "undo" : "close"));
        act.setAttribute("aria-label", `${gone ? "Put back" : "Remove"} ${name.textContent}`);
    }
    refresh();
    return { el: h("div.bulk", {}, row, inner), update: refresh };
}
const plus = (step) => `${step > 0 ? "+" : "−"}${number(Math.abs(step))}`;

const back = () => (history.length > 1 ? history.back() : go(""));
function changesScreen() {
    const groups = Object.keys(READY)
        .map((page) => {
            const bulks = new Map();
            const rows = [];
            for (const key of changedKeys().filter((each) => items.get(each).page === page)) {
                const id = state.changes[key].bulk;
                if (id) bulks.set(id, [...(bulks.get(id) || []), key]);
                else rows.push(key);
            }
            for (const [id, keys] of bulks) if (keys.length === 1) rows.push(...keys) && bulks.delete(id);
            return {
                page,
                count: h("small"),
                rows: [
                    ...[...bulks].map(([id, keys]) => bulkRow(id, keys)),
                    ...rows.map((key) => valueRow(oneRow(items.get(key)), { edit, list: true })),
                ],
            };
        })
        .filter((group) => group.rows.length);
    const title = h("h1");
    const line = h("p");
    const next = button("Continue", () => go("save"), true);
    update = () => {
        const count = changedKeys().length;
        title.textContent = count ? plural(count, "change") : "No changes";
        line.textContent = count ? "Nothing is saved yet." : "Change something on a page first.";
        next.disabled = !count;
        for (const group of groups) {
            group.rows.forEach((row) => row.update());
            group.count.textContent = number(countOn(group.page));
        }
    };
    const panels = groups.map((group) => {
        const list = group.rows.map((row) => row.el);
        return h("section.panel", {}, h("h2.band", {}, group.page, group.count), h("div.rows", {}, list));
    });
    if (!panels.length) screen.append(quiet(mark("still"), title, line));
    else screen.append(h("header.top.top--plain", {}, title, line), ...panels);
    setDock({ buttons: groups.length ? [button("Back", back), next] : [button("Home", () => go(""), true)] });
    update();
}

/* ---------- Saving ---------- */
let step = "close";
let timers = [];
let savedCount = 0;
const stopTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
};
const later = (wait, run) => timers.push(setTimeout(run, wait));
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

function saveScreen() {
    stopTimers();
    update = () => {};
    const waiting = changedKeys().length;
    const count = waiting || savedCount;
    const what = count ? plural(count, "change") : "Your changes";
    const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const start = () => {
        step = "run";
        saveScreen();
    };
    const toChanges = () => button("Changes", () => go("changes"));
    const nothingSaved = () => [
        part("wrong", "Nothing was saved"),
        part("done", waiting ? `${what} kept here` : "Your changes are kept here"),
    ];
    const logIn = () => {
        state.in = false;
        state.next = "save";
        keep();
        go("login");
    };
    const looks = {
        close: () => ({
            title: "Close Idleon first",
            text: "On every device, or it writes over your changes.",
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
            text: "Your account has the changes now.",
            list: [part("done", "Backup", `Today, ${time}`), part("done", what), part("done", "Final check")],
            buttons: [button("Home", () => go("")), button("Open Idleon now", openGame, true)],
        }),
        open: () => ({
            title: "Idleon looks open",
            text: "Your save changed while you were here. Close the game, then try again.",
            list: nothingSaved(),
            buttons: [toChanges(), button("Try again", start, true)],
        }),
        offline: () => ({
            title: "No connection",
            text: "Check your internet, then try again.",
            list: nothingSaved(),
            buttons: [toChanges(), button("Try again", start, true)],
        }),
        login: () => ({
            title: "Log in again",
            text: "Your login ran out.",
            list: nothingSaved(),
            buttons: [toChanges(), button("Log in", logIn, true)],
        }),
    };
    const look = looks[step]();
    const list = h(step === "close" ? "ol.parts" : "ul.parts", {}, look.list);
    const text = h("p", {}, look.text);
    screen.replaceChildren(
        quiet(mark({ run: "run", done: "done" }[step] || "still"), h("h1", {}, look.title), text, list),
    );
    setDock({ buttons: look.buttons });
    if (step === "run") look.buttons[0].disabled = true;
    scrollTo(0, 0);

    function openGame(event) {
        text.textContent = "The real site opens the game here.";
        event.target.blur();
    }
    if (step !== "run") return;
    const saved = part("done", "Backup", `Today, ${time}`);
    later(1200, () => list.replaceChildren(saved, part("now", what), part("wait", "Final check")));
    later(2600, () => list.replaceChildren(saved, part("done", what), part("now", "Final check")));
    later(3400, () => {
        savedCount = changedKeys().length;
        commit();
        step = "done";
        saveScreen();
    });
}

/* ---------- Login, and the pages the concept leaves out ---------- */
function loginScreen() {
    const logIn = (event) => {
        ways.forEach((way) => (way.disabled = true));
        event.target.textContent = "Logging in";
        later(700, () => {
            const next = state.next || "";
            delete state.next;
            state.in = true;
            keep();
            go(next);
        });
    };
    const ways = ["Google", "Apple", "Email", "Steam"].map((way) => button(way, logIn));
    screen.append(
        quiet(
            brand(),
            h("h1", {}, "Log in"),
            h("p", {}, "Use the same login as in the game."),
            h("div.ways", {}, ways),
            h("p.small", {}, "Not made by or connected to the game's developer."),
        ),
    );
    setDock({ none: true });
}
function leftOutScreen(page) {
    const ready = Object.keys(READY).map((name) =>
        h(
            "button.entry",
            { type: "button", onclick: () => go(READY[name]) },
            h("span.entry__name", {}, name),
            h("small", {}, whereOf(name)),
        ),
    );
    screen.append(pageTop(page), h("div.panel", {}, h("h2.band", {}, "Not in the concept. Open one of these."), ready));
    setDock({ everywhere });
}

/* ---------- Where you are ---------- */
history.scrollRestoration = "manual";
const spots = {};
let route;
let lastY = 0;
addEventListener("scroll", () => (lastY = scrollY), { passive: true });
function render() {
    const next = decodeURIComponent(location.hash.slice(2));
    if (!state.in && next !== "login") return location.replace("#/login");
    if (state.in && next === "login") return location.replace("#/");
    if (route !== undefined) spots[route] = lastY;
    document.querySelectorAll("dialog[open]").forEach((sheet) => sheet.close());
    stopTimers();
    closeEditor();
    closeSearch();
    update = () => {};
    finds = undefined;
    screen.className = "";
    screen.replaceChildren();
    if (next !== "save") step = "close";
    route = next;
    const [kind, name] = route.split("/");
    const screens = {
        stamps: stampsScreen,
        statues: statuesScreen,
        bundles: bundlesScreen,
        changes: changesScreen,
        save: saveScreen,
        login: loginScreen,
        page: () => (pages.some((page) => page.name === name) ? leftOutScreen(name) : homeScreen()),
    };
    const after = (screens[kind] || homeScreen)();
    const known = name || Object.keys(READY).find((page) => READY[page] === kind);
    document.title = known ? `${known} - Idleon Editor` : "Idleon Editor";
    scrollTo(0, pending || ["changes", "save"].includes(route) ? 0 : (spots[route] ?? 0));
    if (pending) after?.();
    pending = undefined;
    screen.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
}
addEventListener("hashchange", render);
addEventListener("keydown", () => document.body.classList.add("by-key"), true);
addEventListener("pointerdown", () => document.body.classList.remove("by-key"), true);

/* ---------- The concept's own control ---------- */
const concept = document.getElementById("concept");
const control = (label, run) =>
    h(
        "button",
        {
            type: "button",
            onclick: () => {
                concept.open = false;
                state.in = true;
                run();
            },
        },
        label,
    );
const jump = (label, to) =>
    control(label, () => {
        if (location.hash !== "#/save") history.pushState(null, "", "#/save");
        route = "save";
        render();
        step = to;
        saveScreen();
    });
document.getElementById("concept-list").append(
    jump("Close the game first", "close"),
    jump("Saving", "run"),
    jump("Saved", "done"),
    jump("The game looks open", "open"),
    jump("No connection", "offline"),
    jump("Login ran out", "login"),
    control("Reset the data", () => {
        reset();
        savedCount = 0;
        for (const spot of Object.keys(spots)) delete spots[spot];
        route = undefined;
        history.pushState(null, "", "#/");
        render();
    }),
);
render();
