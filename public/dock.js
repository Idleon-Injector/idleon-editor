// The bar under the thumb. It holds the way around (Home, Search, Save) and grows a number editor over it when a row
// is pressed, so a list stays quiet and still and every control sits in one place.
import { changedLines, changedOthers, copyChanges, isChanged, lineOf, loosePaths, now, putBack, set, takeBack } from "./store.js";
import { bulkFor, h, icon, number, plural, read, rowTargets, sheet } from "./pieces.js";
import { formatNumber, formattedStep, parseNumber } from "./ui/utils/numberFormat.js";

const dock = document.getElementById("dock");
const main = document.getElementById("main");
export const go = (route) => (location.hash = `#/${route}`);

/* Android's Back closes what is open before it leaves the page, where the browser can do that. */
let backWatch;
function watchBack(close) {
    backWatch?.destroy();
    backWatch = undefined;
    if (!close || !("CloseWatcher" in window)) return;
    backWatch = new CloseWatcher();
    backWatch.onclose = () => {
        backWatch = undefined;
        close();
    };
}

/* ---------- The way around ---------- */
const place = (name, word, press) =>
    h("button.dock__go", { type: "button", onclick: press }, icon(name), h("span", {}, word));
const home = place("home", "Home", () => go(""));
const find = place("search", "Search", () => openSearch());
const save = h("button.btn", { type: "button", onclick: () => go("changes") });
const nav = h("div.dock__line", {}, home, find, save);
const actions = h("div.dock__line", { hidden: true });

function updateSave() {
    const count = changedLines().length + changedOthers().length + loosePaths().length;
    save.textContent = count ? `Save ${plural(count, "change")}` : "No changes";
    save.classList.toggle("btn--main", count > 0);
}

/* ---------- Search ---------- */
let search = { here: undefined, everywhere: () => {}, label: "" };
let scope = "page";
const query = h("input.search__field", {
    type: "text",
    enterkeyhint: "search",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: false,
    oninput: () => runSearch(),
    onkeydown: (event) => event.key === "Enter" && query.blur(),
});
const scopeButtons = ["page", "everywhere"].map((name) =>
    h(
        "button",
        {
            type: "button",
            onclick: () => {
                setScope(name);
                query.focus();
            },
        },
        name === "page" ? "This page" : "Everywhere",
    ),
);
const scopes = h("div.steps", { role: "group", "aria-label": "Search in" }, scopeButtons);
const closeFind = h("button.round", { type: "button", "aria-label": "Close search" }, icon("close"));
closeFind.addEventListener("click", () => closeSearch());
const searchLine = h(
    "div.search",
    { hidden: true, role: "search" },
    scopes,
    h("div.dock__line", {}, h("label.search__box", {}, icon("search"), query), closeFind),
);

function setScope(name) {
    scope = search.here ? name : "everywhere";
    scopeButtons.forEach((button, i) => button.setAttribute("aria-pressed", (i === 0) === (scope === "page")));
    query.placeholder = scope === "page" ? `Search ${search.label}` : "Search every page";
    query.setAttribute("aria-label", query.placeholder);
    runSearch();
}
function runSearch() {
    const text = query.value.trim().toLowerCase();
    search.here?.(scope === "page" ? text : "");
    search.everywhere(scope === "page" ? "" : text);
}
function openSearch() {
    closeEditor();
    nav.hidden = true;
    searchLine.hidden = false;
    scopes.hidden = !search.here;
    setScope("page");
    query.focus();
    watchBack(closeSearch);
}
export function closeSearch() {
    if (searchLine.hidden) return;
    query.value = "";
    runSearch();
    searchLine.hidden = true;
    nav.hidden = false;
    if (editor.hidden) watchBack();
}

/* ---------- The number editor ---------- */
let target;
let opener;
let before;
const title = h("b.editor__title");
const note = h("span.editor__note", { "aria-live": "polite" });
const undo = h("button.editor__undo", { type: "button", onclick: () => takeBack(heldLines()) }, icon("undo"), "Undo");
const field = h("input.field__input", {
    type: "text",
    inputmode: "numeric",
    enterkeyhint: "next",
    autocomplete: "off",
});
const cap = h("span.field__cap");
const maxButton = h("button.tool.tool--max", { type: "button", onclick: () => apply(target.cap) }, "Max");
const lower = stepButton("minus", -1);
const raise = stepButton("plus", 1);
/* A big number is typed the game's way: the digits, then one press for the thousands behind them. */
const SUFFIXES = ["K", "M", "B", "T", "Q", "QQ"];
const suffixes = h(
    "div.editor__suffixes",
    { role: "group", "aria-label": "Times" },
    SUFFIXES.map((suffix) =>
        h("button.tool", { type: "button", onclick: () => ((field.value = `${parseFloat(field.value) || 1}${suffix}`), typed()) }, suffix),
    ),
);
/* A pick's steps, in place of the number. */
const choices = h("div.editor__steps", { role: "radiogroup" });
const closeNumber = h("button.round", { type: "button", "aria-label": "Close" }, icon("chevron"));
closeNumber.addEventListener("click", () => closeEditor());
/* What else the row holds: its switches and buttons. */
const extras = h("div.editor__extras");
const editor = h(
    "section.editor",
    { hidden: true, "aria-label": "Change the number" },
    h("div.editor__head", {}, h("div.editor__names", {}, title, note), undo, closeNumber),
    h("div.dock__line.editor__number", {}, h("div.field", {}, lower, h("label.field__well", {}, field, cap), raise), maxButton),
    suffixes,
    choices,
    extras,
);
const heldLines = () => [...target.keys, ...(target.extras ?? []).map(lineOf).filter(Boolean)];

const least = () => Math.max(...target.keys.map((key) => key.min?.() ?? 0));
const mostOf = (line) => line.cap() ?? Infinity;

/* While a typed number is on its way to the rows, the field keeps what was typed. */
let onItsWay = 0;
async function apply(to) {
    const { keys } = target;
    const bulk = bulkFor(target);
    onItsWay += 1;
    const refused = await set(keys, to, bulk);
    onItsWay -= 1;
    if (target?.keys[0] !== keys[0]) return;
    updateEditor();
    if (refused) say(refused);
}

/* One press is one step; holding runs, and runs faster. */
function stepButton(name, by) {
    let timer;
    let ran = 0;
    const step = (size) => {
        const low = least();
        apply((line) => {
            const held = now(line) ?? 0;
            const one = line.big ? formattedStep(held) : 1;
            // A number the save holds past its max only comes down.
            return Math.max(low, Math.min(Math.max(mostOf(line), held), held + by * size * one));
        });
    };
    const stop = () => clearTimeout(timer);
    const button = h(
        "button.field__step",
        {
            type: "button",
            "aria-label": by < 0 ? "Lower by 1" : "Raise by 1",
            onpointerdown: () => {
                ran = 0;
                const run = () => {
                    if (!target) return;
                    ran += 1;
                    step(ran > 40 ? 10 : ran > 15 ? 5 : 1);
                    timer = setTimeout(run, 70);
                };
                timer = setTimeout(run, 420);
            },
            onclick: () => ran || step(1),
            oncontextmenu: (event) => event.preventDefault(),
            onkeydown: () => (ran = 0),
        },
        icon(name),
    );
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(end, stop);
    return button;
}

/**
 * Why a change was refused, under the name in the bar (or the row's second name again). `from` is what was pressed, when
 * the bar holds something else: then it is said in that row.
 */
export function tell(wrong, from) {
    const row = from?.closest?.(".row, .tray");
    if (row && !(target && row === rowOf(opener))) {
        row.querySelector(".row__wrong")?.remove();
        if (wrong) row.append(h("p.row__wrong", { role: "status" }, wrong));
        return;
    }
    if (!target) return;
    note.textContent = wrong || target.sub;
    note.classList.toggle("is-wrong", Boolean(wrong));
}
/* The same, for a number that was typed. */
function say(wrong) {
    tell(wrong);
    field.classList.toggle("is-wrong", Boolean(wrong));
}
const size = () => (field.style.width = `${Math.max(2, (field.value || field.placeholder).length) + 0.4}ch`);
function showNumber() {
    const look = read(target.keys);
    field.value = !look.same || look.value === null ? "" : Math.abs(look.value) < 1e15 ? String(look.value) : formatNumber(look.value);
    field.placeholder = look.same ? "" : look.now;
    size();
}

field.addEventListener("focus", () => {
    before = copyChanges(target.keys);
    field.select();
});
field.addEventListener("input", typed);
function typed() {
    const [{ big, float }] = target.keys;
    const low = least();
    let text = field.value.replace(",", ".");
    text = text.replace(big ? /[^\d.kmbtqe+-]/gi : float ? /[^\d.-]/g : low < 0 ? /[^\d-]/g : /\D/g, "");
    field.value = big ? text.toUpperCase() : text.slice(0, 16);
    size();
    if (!text || text === "-" || text === ".") return say();
    const value = parseNumber(field.value);
    if (value === null) return say("That isn't a number.");
    if (value < low) return say(`Lowest is ${number(low)}`);
    const most = Math.max(...target.keys.map(mostOf));
    if (value > most) {
        say(`Max is ${number(most)}`);
        return putBack(before);
    }
    say();
    apply((line) => Math.min(big || float ? value : Math.round(value), mostOf(line)));
}
field.addEventListener("blur", () => {
    if (!target) return;
    say();
    showNumber();
});
field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const rows = [...main.querySelectorAll("button.row__main, button.cell")].filter(
        (row) => row.offsetParent && rowTargets.get(row)?.kind === "number",
    );
    const next = rows[rows.indexOf(opener) + 1];
    if (!next) return field.blur();
    edit(rowTargets.get(next), next);
});

const rowOf = (from) => from?.closest(".row") || from;
/** Opens the editor on a row. Pressing the same row again closes it; while typing, the keyboard stays up. */
export function edit(to, from) {
    const typing = document.activeElement === field;
    if (opener === from && !typing) return closeEditor();
    rowOf(opener)?.classList.remove("is-open");
    opener = from;
    target = to;
    rowOf(from).classList.add("is-open");
    const isPick = to.keys[0].kind === "pick";
    if (isPick && (to.keys[0].search || to.keys[0].steps().length > 8)) return openSheet(to);
    title.textContent = to.title;
    cap.textContent = to.cap ? `/ ${number(to.cap)}` : "";
    maxButton.hidden = !to.cap;
    editor.classList.toggle("is-pick", isPick);
    const [{ big, float }] = to.keys;
    suffixes.hidden = isPick || !big;
    choices.hidden = !isPick;
    field.inputMode = big || float ? "decimal" : "numeric";
    editor.hidden = false;
    say();
    if (isPick) showSteps();
    else showNumber();
    extras.replaceChildren(...(to.extras ?? []));
    extras.hidden = !to.extras?.length;
    updateEditor();
    if (typing) {
        before = copyChanges(to.keys);
        field.select();
    }
    watchBack(closeEditor);
    keepInSight();
}
function showSteps() {
    const [line] = target.keys;
    const look = read(target.keys);
    choices.replaceChildren(
        ...line.steps().filter((step) => !step.hidden).map((step) =>
            h(
                `button.tool.step.step--${step.tone ?? "none"}`,
                { type: "button", role: "radio", "aria-checked": String(look.same && look.value === step.value), onclick: () => apply(step.value) },
                step.label,
            ),
        ),
    );
}
/* Too many to pick from in the bar. */
function openSheet(to) {
    const [line] = to.keys;
    const pick = async (value) => tell(await set(to.keys, value, bulkFor(to)), line.node);
    closeEditor();
    sheet(
        to.title,
        line.steps().map((step) => ({ ...step, picked: now(line) === step.value, pick: () => pick(step.value) })),
        { search: true },
    );
}
export function closeEditor() {
    if (editor.hidden) return;
    rowOf(opener)?.classList.remove("is-open");
    target = opener = undefined;
    if (editor.contains(document.activeElement)) document.activeElement.blur();
    editor.hidden = true;
    watchBack(searchLine.hidden ? undefined : closeSearch);
}
function updateEditor() {
    if (!target) return;
    undo.disabled = !heldLines().some(isChanged);
    if (target.keys[0].kind === "pick") return showSteps();
    lower.disabled = target.keys.every((key) => now(key) <= least());
    raise.disabled = target.keys.every((key) => now(key) >= mostOf(key));
    maxButton.disabled = raise.disabled;
    const typing = onItsWay > 0 || (document.activeElement === field && parseNumber(field.value) === now(target.keys[0]));
    if (!typing && !field.classList.contains("is-wrong")) showNumber();
}
function keepInSight() {
    if (!opener || editor.hidden) return;
    const row = opener.getBoundingClientRect();
    const floor = dock.getBoundingClientRect().top - 12;
    const ceiling = 136;
    if (row.bottom > floor) document.body.scrollBy({ top: row.bottom - floor, behavior: "instant" });
    else if (row.top < ceiling && opener.closest(".row"))
        document.body.scrollBy({ top: row.top - ceiling, behavior: "instant" });
}

/* While a number is typed, a press on a row or on the editor's buttons keeps the keyboard up. */
document.addEventListener("mousedown", (event) => {
    if (document.activeElement === field && event.target.closest("button.row__main, button.cell, .editor button:not(.round)"))
        event.preventDefault();
});
document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (!editor.hidden) closeEditor();
    else closeSearch();
});

/* The keyboard: the way around steps aside, and the bar sits right on the keys (Safari doesn't shrink the page). */
const view = window.visualViewport;
let tallest = 0;
let wide = 0;
function fitKeyboard() {
    if (view.scale > 1.01) return; // zoomed in, not a keyboard
    if (wide !== innerWidth) [wide, tallest] = [innerWidth, 0];
    tallest = Math.max(tallest, view.height);
    const keyboard = tallest - view.height > 150;
    document.body.classList.toggle("keyboard", keyboard);
    // Only over a keyboard: the address bar coming and going in a fast swipe moves the view too, and the bar stays put.
    dock.style.bottom = keyboard ? `${Math.max(0, innerHeight - view.height - view.offsetTop)}px` : "";
}
if (view) {
    fitKeyboard();
    view.addEventListener("scroll", fitKeyboard);
    view.addEventListener("resize", () => {
        fitKeyboard();
        requestAnimationFrame(keepInSight);
    });
}

dock.append(editor, searchLine, nav, actions);
new ResizeObserver(() => document.body.style.setProperty("--dock", `${dock.offsetHeight}px`)).observe(dock);

export function updateDock() {
    updateSave();
    updateEditor();
}

/**
 * What the bar holds on a screen: the way around (`here` searches this page), or a flow's buttons with the main one
 * always in Save's place. Nothing at all on the login.
 */
export function setDock({ here, everywhere = () => {}, label, buttons, at, none }) {
    closeEditor();
    closeSearch();
    search = { here, everywhere, label };
    dock.hidden = Boolean(none);
    nav.hidden = Boolean(buttons);
    actions.hidden = !buttons;
    if (buttons) actions.replaceChildren(...buttons);
    if (at === "home") home.setAttribute("aria-current", "page");
    else home.removeAttribute("aria-current");
    updateDock();
}
export const button = (text, press, main) =>
    h(main ? "button.btn.btn--main" : "button.btn", { type: "button", onclick: press }, text);
