// The bar under the thumb. It holds the way around (Home, Search, Save) and grows a number editor over it when a row
// is pressed, so a list stays quiet and still and every control sits in one place.
import { numberField } from "./field.js";
import { bulkFor, h, icon, plural, read, rowTargets, sheet } from "./pieces.js";
import { changedLines, changedOthers, isChanged, lineOf, loosePaths, now, set, takeBack } from "./store.js";

const dock = document.getElementById("dock");
const main = document.getElementById("main");
export const go = (route) => (location.hash = `#/${route}`);

export const wide = matchMedia("(min-width: 900px)");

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
/* One field: it searches the open page and everything else at once (app.js). */
let search = () => {};
const query = h("input.search__field", {
    type: "text",
    enterkeyhint: "search",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: false,
    placeholder: "Search everything",
    "aria-label": "Search everything",
    oninput: () => runSearch(),
    onkeydown: (event) => event.key === "Enter" && query.blur(),
});
const closeFind = h("button.round", { type: "button", "aria-label": "Close search" }, icon("close"));
closeFind.addEventListener("click", () => closeSearch());
const searchLine = h("div.search.dock__line", { hidden: true, role: "search" }, h("label.search__box", {}, icon("search"), query), closeFind);
const runSearch = () => {
    closeFind.hidden = wide.matches && !query.value;
    search(query.value.trim());
};
/* On a wide window the field always stands over the page. */
const fitSearch = () => {
    searchLine.hidden = !wide.matches && !query.value;
    nav.hidden = !wide.matches && !searchLine.hidden;
    closeFind.hidden = wide.matches && !query.value;
};
function openSearch() {
    closeEditor();
    nav.hidden = true;
    searchLine.hidden = false;
    closeFind.hidden = false;
    query.focus();
    watchBack(closeSearch);
}
export function closeSearch() {
    const wasOpen = !searchLine.hidden;
    if (query.value) {
        query.value = "";
        runSearch();
    }
    fitSearch();
    if (wasOpen && editor.hidden && !closeHeld) watchBack();
}
addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || dock.hidden || !actions.hidden) return;
    event.preventDefault();
    openSearch();
});

/* ---------- The number editor ---------- */
let target;
let opener;
const title = h("b.editor__title");
const note = h("span.editor__note", { "aria-live": "polite" });
const undo = h("button.editor__undo", { type: "button", onclick: () => takeBack(heldLines()) }, icon("undo"), "Undo");
const number = numberField({
    target: () => (target?.keys[0].kind === "number" ? target : undefined),
    bulk: () => bulkFor(target),
    say: (wrong) => tell(wrong),
    next: () => {
        const rows = [...main.querySelectorAll("button.row__main, button.cell")].filter(
            (row) => row.offsetParent && rowTargets.get(row)?.kind === "number",
        );
        const next = rows[rows.indexOf(opener) + 1];
        if (!next) return false;
        edit(rowTargets.get(next), next);
    },
});
const field = number.input;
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
    number.el,
    choices,
    extras,
);
const heldLines = () => [...target.keys, ...(target.extras ?? []).map(lineOf).filter(Boolean)];

async function pick(value) {
    const { keys } = target;
    const refused = await set(keys, value, bulkFor(target));
    if (target?.keys[0] !== keys[0]) return;
    updateEditor();
    tell(refused);
}

/**
 * Why a change was refused, under the name in the bar (or the row's second name again). `from` is what was pressed, when
 * the bar holds something else: then it is said in that row.
 */
export function tell(why, from) {
    const wrong = why && why[0].toUpperCase() + why.slice(1);
    const row = from?.closest?.(".row, .tray, .press-number, .press-side__one");
    if (row && !(target && row === rowOf(opener))) {
        row.querySelector(".row__wrong")?.remove();
        if (wrong) row.append(h("p.row__wrong", { role: "status" }, wrong));
        return;
    }
    if (!target) return;
    note.textContent = wrong || target.sub;
    note.classList.toggle("is-wrong", Boolean(wrong));
}
const rowOf = (from) => from?.closest(".row") || from;

/* A pressed thing's sheet (PressPage.js) stands where the number editor does: over the bar, or beside a wide page. */
let closeHeld;
let held;
const sized = new ResizeObserver(() => document.body.style.setProperty("--sheet", `${wide.matches ? 0 : (held?.offsetHeight ?? 0)}px`));
export function holdSheet(node, close) {
    if (held === node && close) return;
    if (!close) {
        if (closeHeld) watchBack();
        held = closeHeld = undefined;
        sized.disconnect();
        document.body.classList.remove("has-sheet");
        document.body.style.setProperty("--sheet", "0px");
        return;
    }
    closeEditor(node);
    held = node;
    closeHeld = close;
    sized.disconnect();
    sized.observe(node);
    document.body.classList.add("has-sheet");
    watchBack(close);
}
/** Brings what was pressed over the sheet, once it has its height. */
export const inSight = (node) => {
    const show = () => node?.scrollIntoView({ block: "nearest", behavior: "instant" });
    requestAnimationFrame(() => requestAnimationFrame(show));
    setTimeout(show, 150); // names off screen only get their real height as they come near
};
/** Opens the editor on a row. Pressing the same row again closes it; while typing, the keyboard stays up. */
export function edit(to, from) {
    const typing = document.activeElement === field;
    if (opener === from && !typing) return closeEditor();
    closeHeld?.();
    rowOf(opener)?.classList.remove("is-open");
    opener = from;
    target = to;
    rowOf(from).classList.add("is-open");
    const isPick = to.keys[0].kind === "pick";
    if (isPick && (to.keys[0].search || to.keys[0].steps().length > 8)) return openSheet(to);
    title.textContent = to.title;
    editor.classList.toggle("is-pick", isPick);
    choices.hidden = !isPick;
    number.el.hidden = isPick;
    editor.hidden = false;
    tell();
    if (isPick) showSteps();
    else number.open();
    extras.replaceChildren(...(to.extras ?? []));
    extras.hidden = !to.extras?.length;
    updateEditor();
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
                { type: "button", role: "radio", "aria-checked": String(look.same && look.value === step.value), onclick: () => pick(step.value) },
                step.label,
            ),
        ),
    );
}
/* Too many to pick from in the bar. */
function openSheet(to) {
    closeEditor();
    pickFrom(to);
}
export function pickFrom(to) {
    const [line] = to.keys;
    const pick = async (value) => tell(await set(to.keys, value, bulkFor(to)), line.node);
    sheet(
        to.title,
        line.steps().map((step) => ({ ...step, picked: now(line) === step.value, pick: () => pick(step.value) })),
        { search: true },
    );
}
export function closeEditor(but) {
    if (held !== but) closeHeld?.();
    if (editor.hidden) return;
    rowOf(opener)?.classList.remove("is-open");
    target = opener = undefined;
    if (editor.contains(document.activeElement)) document.activeElement.blur();
    editor.hidden = true;
    watchBack(searchLine.hidden || wide.matches ? undefined : closeSearch);
}
function updateEditor() {
    if (!target) return;
    undo.disabled = !heldLines().some(isChanged);
    if (target.keys[0].kind === "pick") return showSteps();
    number.update();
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
    if (!editor.hidden || closeHeld) closeEditor();
    else closeSearch();
});

/* The keyboard: the way around steps aside, and the bar sits right on the keys (Safari doesn't shrink the page). */
const view = window.visualViewport;
let tallest = 0;
let lastWidth = 0;
function fitKeyboard() {
    if (view.scale > 1.01) return; // zoomed in, not a keyboard
    if (lastWidth !== innerWidth) [lastWidth, tallest] = [innerWidth, 0];
    tallest = Math.max(tallest, view.height);
    const keyboard = tallest - view.height > 150;
    document.body.classList.toggle("keyboard", keyboard);
    // Only over a keyboard: the address bar coming and going in a fast swipe moves the view too, and the bar stays put.
    const lift = keyboard ? `${Math.max(0, innerHeight - view.height - view.offsetTop)}px` : "";
    dock.style.bottom = lift;
    document.body.style.setProperty("--lift", lift || "0px");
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
 * What the bar holds on a screen: the way around (`find` runs what is searched for), or a flow's buttons with the main one
 * always in Save's place. Nothing at all on the login.
 */
export function setDock({ find = () => {}, buttons, at, none }) {
    closeEditor();
    closeSearch();
    search = find;
    dock.hidden = Boolean(none);
    fitSearch();
    if (buttons) nav.hidden = searchLine.hidden = true;
    actions.hidden = !buttons;
    if (buttons) actions.replaceChildren(...buttons);
    if (at === "home") home.setAttribute("aria-current", "page");
    else home.removeAttribute("aria-current");
    updateDock();
}
export const button = (text, press, main) =>
    h(main ? "button.btn.btn--main" : "button.btn", { type: "button", onclick: press }, text);
