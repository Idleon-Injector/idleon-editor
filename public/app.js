// The screens: login, home, a page, the list of changes, and saving.
import { download, keepBackup, readBackups } from "./backups.js";
import { button, closeEditor, closeSearch, edit, go, setDock, updateDock } from "./dock.js";
import { checkGoogleLogin, isLoggedIn, logOut, numberIn, readSave, startGoogleLogin, writeFields } from "./idleon.js";
import { pages } from "./pages.js";
import { codeMark, empty, h, icon, lineTarget, mark, number, plural, read, rowTargets, valueRow } from "./pieces.js";
import {
    allLines,
    bulkOf,
    changed,
    changedLines,
    copyChanges,
    countOn,
    dropPaths,
    fieldsToWrite,
    hasChanges,
    isChanged,
    keep,
    loosePaths,
    mountAll,
    onChange,
    openLines,
    openSave,
    openSaved,
    putBack,
    save,
    showPage,
    state,
    takeBack,
} from "./store.js";
import { searchHits } from "./ui/menu/pageSearch.js";

const main = document.getElementById("main");
const screen = document.getElementById("screen");
const WORLDS = [...new Set(pages.map((page) => page.where))];
const NO_MATCH = "Nothing here matches.";
// Until opening day the editor only opens the test account.
const isTestAccount = (names) => names.length > 0 && names.every((name) => /^SchiKrom/i.test(name));

let update = () => {};
onChange(() => {
    update();
    updateDock();
});
const countAll = () => changedLines().length + loosePaths().length;

/* ---------- Shared screen parts ---------- */
/* A screen with one thing to say: the mark in the open space, the words and buttons down at the thumb. */
const quiet = (art, ...said) =>
    h("div.quiet", {}, h("div.quiet__art", {}, art), h("div.quiet__in", { role: "status" }, said));
const brand = () =>
    h("div.brand", {}, icon("mark"), h("span.brand__words", {}, h("b", {}, "IDLEON"), h("span", {}, "EDITOR")));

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
        h("h1", {}, page.name),
    );
}

/* ---------- Search ---------- */
const fits = (line, text) => `${line.title()} ${line.sub()}`.toLowerCase().includes(text);
const rowLines = (lines) => lines.filter((line) => line.kind === "number");

/* On the open page: its rows that don't match step aside, and its tools act on the ones left. */
function here(text) {
    const lines = rowLines(openLines());
    const hits = lines.filter((line) => fits(line, text));
    searchHits.val = text ? new Set(hits.map((line) => line.node)) : null;
    lines.forEach((line) => (line.node.hidden = Boolean(text) && !hits.includes(line)));
    changed();
}
/* Everywhere: pages first, then the rows of each page. It covers the page while there are words in the field. */
let finds;
let pending;
let asked = "";
async function everywhere(text) {
    asked = text;
    if (text) await mountAll();
    if (asked !== text) return;
    finds?.remove();
    finds = undefined;
    main.classList.toggle("is-searching", Boolean(text));
    if (!text) return;
    closeEditor();
    const line = (name, sub, route, then) => {
        const press = () => {
            pending = then;
            closeSearch();
            if (location.hash === `#/${route}`) render();
            else go(route);
        };
        return h("button.entry", { type: "button", onclick: press }, h("span.entry__name", {}, name), h("small", {}, sub));
    };
    const groups = [
        [
            "Pages",
            pages
                .filter((page) => `${page.name} ${page.where}`.toLowerCase().includes(text))
                .map((page) => line(page.name, page.where, page.route)),
        ],
        ...pages.map((page) => [
            page.name,
            rowLines(allLines())
                .filter((each) => each.page === page.id && fits(each, text))
                .map((each) => line(each.title(), each.sub(), page.route, each)),
        ]),
    ].filter(([, lines]) => lines.length);
    finds = h(
        "div.finds",
        {},
        groups.map(([name, lines]) =>
            h("section.panel", {}, h("h2.band", {}, name, h("small", {}, number(lines.length))), lines.slice(0, 12)),
        ),
        !groups.length && empty(NO_MATCH),
    );
    main.append(finds);
    scrollTo(0, 0);
}
/* A row opened from the search: bring it up and hand it to the number editor. */
function showFound(line) {
    line.node.closest(".rows")?.openTab?.();
    line.node.scrollIntoView({ block: "center" });
    const press = line.node.querySelector("button.row__main");
    if (press) edit(rowTargets.get(press), press);
}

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
    rail.append(h("span.rail__open"), ...codes);

    function openWorld() {
        const at = WORLDS.indexOf(state.world);
        codes.forEach((code, i) => code.setAttribute("aria-current", i === at));
        rail.style.setProperty("--i", at);
        rail.classList.toggle("is-first", at === 0);
        lines.clear();
        list.replaceChildren(
            h("h2", {}, state.world),
            ...pages
                .filter((page) => page.where === state.world)
                .map((page) => {
                    const count = h("small");
                    lines.set(page.id, count);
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
        for (const [id, el] of lines) {
            const count = countOn(id);
            el.textContent = count ? `${number(count)} changed` : "";
        }
        WORLDS.forEach((where, i) =>
            codes[i].classList.toggle("has-changes", pages.some((page) => page.where === where && countOn(page.id))),
        );
    };
    const leave = () => {
        logOut();
        go("login");
    };
    const gems = numberIn(save, "GemsOwned");
    screen.append(
        h("header.bar", {}, brand(), h("button.plain", { type: "button", onclick: leave }, "Log out")),
        h(
            "div.account",
            {},
            h("h1", {}, save.names[0]),
            h("p", {}, plural(save.names.length, "character") + (Number.isFinite(gems) ? `, ${number(gems)} gems` : "")),
        ),
        h("div.panel.index", {}, rail, list),
        h(
            "div.panel.rows",
            {},
            h("button.entry", { type: "button", onclick: () => go("backups") }, h("span.entry__name", {}, "Backups")),
        ),
    );
    openWorld();
    setDock({ everywhere, at: "home" });
}

/* ---------- Backups ---------- */
const when = (at) =>
    new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
async function backupsScreen(isHere) {
    let list = [];
    let failed = false;
    try {
        const backups = await readBackups(save.uid);
        list = backups.map((backup) =>
            h(
                "button.entry",
                { type: "button", onclick: () => download(backup) },
                h("span.entry__name", {}, when(backup.at)),
                h("small", {}, "Download"),
            ),
        );
    } catch {
        failed = true;
    }
    if (!isHere()) return;
    screen.append(
        h(
            "header.top.top--plain",
            {},
            h("h1", {}, "Backups"),
            h("p", {}, "Your save as it was before each change. The last five stay on this phone."),
        ),
        h("div.panel", {}, h(list.length ? "div.rows" : "div", {}, list.length ? list : empty(failed ? "This browser can't keep backups." : "None yet."))),
    );
    setDock({ buttons: [button("Back", back, true)] });
}

/* ---------- A page ---------- */
async function pageScreen(page, isHere) {
    const shown = await showPage(page.id);
    if (!isHere()) return;
    screen.append(pageTop(page));
    if (shown.error) return setDock({ everywhere });
    setDock({ here, everywhere, label: page.name });
    const found = pending;
    if (found) return () => showFound(found);
}

/* ---------- The list of changes ---------- */
/* One press that set many is one line. It opens in place to change single ones, and goes or comes back as a whole. */
function bulkRow(bulk, lines) {
    const held = () => lines.filter(isChanged);
    const name = h("span.row__title");
    const value = h("span.row__value");
    const inner = h("div.rows.rows--in", { hidden: true });
    let rows = [];
    const toggle = () => {
        closeEditor();
        if (!rows.length) {
            rows = lines.map((line) => valueRow(lineTarget(line), { edit, list: true }));
            inner.append(...rows.map((row) => row.el));
        }
        inner.hidden = !inner.hidden;
        open.setAttribute("aria-expanded", !inner.hidden);
    };
    const open = h(
        "button.row__main",
        { type: "button", "aria-expanded": "false", onclick: toggle },
        icon("chevron"),
        h("span.row__names", {}, name),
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
        name.textContent = `${number(count)} ${count === 1 ? bulk.one : bulk.many}`;
        row.classList.toggle("is-gone", gone);
        value.replaceChildren();
        value.classList.toggle("is-changed", !gone);
        if (!gone) {
            const look = read(mine);
            if (mine[0].kind === "switch") value.append(h("b", {}, mine[0].words[look.value ? 0 : 1]));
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
const plus = (step) => `${step > 0 ? "+" : "−"}${number(Math.abs(step))}`;

const back = () => (history.length > 1 ? history.back() : go(""));
function changesScreen() {
    const groups = pages
        .map((page) => {
            const bulks = new Map();
            const rows = [];
            for (const line of changedLines().filter((each) => each.page === page.id)) {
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
                    ...rows.map((line) => valueRow(lineTarget(line), { edit, list: true })),
                ],
            };
        })
        .filter((group) => group.rows.length);
    // Nothing is ever saved without a line here, even if no page shows it any more.
    const loose = loosePaths();
    const title = h("h1");
    const words = h("p");
    const next = button("Continue", () => go("save"), true);
    update = () => {
        const count = countAll();
        title.textContent = count ? plural(count, "change") : "No changes";
        words.textContent = count ? "Nothing is saved yet." : "Change something on a page first.";
        next.disabled = !count;
        for (const group of groups) {
            group.rows.forEach((row) => row.update());
            group.count.textContent = number(countOn(group.page.id));
        }
    };
    const panels = groups.map((group) =>
        h(
            "section.panel",
            {},
            h("h2.band", {}, group.page.name, group.count),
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
            list: nothingSaved(),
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
    scrollTo(0, 0);
}

/* ---------- Login ---------- */
const LOGIN = "pending-login";
const started = () => JSON.parse(sessionStorage.getItem(LOGIN));
let loginWords = "";
let nextCheck;
let checking = false;
async function checkLogin() {
    clearTimeout(nextCheck);
    const login = started();
    if (!login || checking || route !== "login") return;
    checking = true;
    try {
        const answer = await checkGoogleLogin(login);
        if (answer === "done") {
            sessionStorage.removeItem(LOGIN);
            return openAccount();
        }
        if (answer === "slower") {
            login.interval += 5;
            sessionStorage.setItem(LOGIN, JSON.stringify(login));
        }
    } catch (error) {
        // A lost connection passes; any other answer ends this code.
        if (error.code !== "offline") {
            sessionStorage.removeItem(LOGIN);
            loginWords = error.message;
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
    const begin = async (event) => {
        event.target.disabled = true;
        words.textContent = "";
        try {
            sessionStorage.setItem(LOGIN, JSON.stringify(await startGoogleLogin()));
            render();
        } catch (error) {
            event.target.disabled = false;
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
    screen.append(
        login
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
                  h("div.ways", {}, button("Google", begin, true)),
                  words,
                  h("p.small", {}, "Not made by or connected to the game's developer."),
              ),
    );
    setDock({ none: true });
    if (login) nextCheck = setTimeout(checkLogin, login.interval * 1000);
}

/* Reads the account's save, then shows where the player was. */
async function openAccount() {
    route = "opening";
    screen.replaceChildren(quiet(mark("run"), h("h1", {}, "Reading your save")));
    showPage();
    setDock({ none: true });
    try {
        const newest = await readSave();
        if (!isTestAccount(newest.names)) {
            logOut();
            loginWords = "This test version only opens the SchiKrom account.";
        } else await openSave(newest);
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
addEventListener("scroll", () => (lastY = scrollY), { passive: true });
async function render() {
    const next = decodeURIComponent(location.hash.slice(2));
    if (!isLoggedIn() && next !== "login") return location.replace("#/login");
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
    if (!page) await showPage();
    if (!isHere()) return;
    screen.replaceChildren();
    const screens = { changes: changesScreen, save: saveScreen, login: loginScreen, backups: backupsScreen };
    const after = await (page ? pageScreen(page, isHere) : (screens[route] ?? homeScreen)(isHere));
    if (!isHere()) return;
    document.title = page ? `${page.name} - Idleon Editor` : "Idleon Editor";
    scrollTo(0, pending || ["changes", "save"].includes(route) ? 0 : (spots[route] ?? 0));
    if (typeof after === "function") after();
    pending = undefined;
    main.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
}
addEventListener("hashchange", render);
addEventListener("keydown", () => document.body.classList.add("by-key"), true);
addEventListener("pointerdown", () => document.body.classList.remove("by-key"), true);
render();
