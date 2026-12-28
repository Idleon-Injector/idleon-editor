// The pieces every page is made of: the row, the tools, the tabs, the switch. The bar under the thumb is in dock.js.
import { banNoteOf, base, copyChanges, everyoneOf, isChanged, lineOf, now, putBack, set, takeBack, whenChanged, capture } from "./store.js";
import { formatNumber } from "./ui/utils/numberFormat.js";

export function h(tag, props, ...children) {
    const [name, ...classes] = tag.split(".");
    const el = document.createElement(name || "div");
    if (classes.length) el.className = classes.join(" ");
    for (const [key, value] of Object.entries(props || {})) {
        if (value === undefined || value === false) continue;
        if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
        else if (key in el && !key.startsWith("aria")) el[key] = value;
        else el.setAttribute(key, value);
    }
    el.append(...shown(children));
    return el;
}
const shown = (children) =>
    [children].flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false).map((child) => (typeof child === "function" ? live(child) : child));
/* A part that follows the page's values (points left): drawn again whenever the page redraws. */
function live(draw) {
    const slot = document.createElement("span");
    slot.style.display = "contents";
    // What it draws can follow the page too (points left): those parts redraw with it, until it draws them again.
    // A page may draw again the rows it kept (a list it builds once): their parts keep redrawing while they are shown.
    let drawn = [];
    const update = () => {
        const [nodes, updates, lines] = capture(() => shown(draw()));
        slot.replaceChildren(...nodes);
        drawn = drawn.filter((each) => each.lines.some((node) => slot.contains(node)));
        drawn.push({ updates, lines });
        drawn.forEach((each) => each.updates.forEach((one) => one()));
    };
    update();
    whenChanged(update);
    return slot;
}

/** A page's things: a list's rows and a grid's tiles. */
export const ROWS = ".row, .press-tile";

/* The injector's drawings: lines and dots, round ends. */
const DRAWINGS = {
    home: '<path d="M4 10.5 12 4l8 6.5"/><path d="M6 9v10.5h4.5V15h3v4.5H18V9"/>',
    search: '<circle cx="10.6" cy="10.6" r="5.2"/><path d="M14.6 14.6 17.8 17.8" stroke-width="2.4"/>',
    close: '<path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke-width="2.4"/>',
    minus: '<path d="M7.5 12h9" stroke-width="2.4"/>',
    plus: '<path d="M12 7.5v9M7.5 12h9" stroke-width="2.4"/>',
    check: '<path d="M5.5 12.6 8.7 15.8Q9.7 16.8 10.6 15.7L18.5 7.4" stroke-width="2.4"/>',
    undo: '<path d="M10 16.5H14a4.5 4.5 0 0 0 0-9H7.6" stroke-width="2.4"/><path d="M3.9 7.5 7.6 5V10Z" fill="currentColor" stroke-width="1.4"/>',
    chevron: '<path d="M7.5 10 10.6 13.1Q12 14.5 13.4 13.1L16.5 10" stroke-width="2.4"/>',
    arrow: '<path d="M7 12h10M13 8l4 4-4 4" stroke-width="2.2"/>',
    warning:
        '<path d="M12 5.5v8.6" stroke-width="2.8"/><circle cx="12" cy="18.4" r="1.75" fill="currentColor" stroke="none"/>',
    mail: '<rect x="2.25" y="4.75" width="19.5" height="14.5" rx="3"/><path d="M3.75 6.75 12 12.75 20.25 6.75"/>',
    // The login marks in their owners' own drawings: Google's G in its four colours, Steam's in the button's text colour.
    google:
        '<g stroke="none"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></g>',
    apple: '<path stroke="none" fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>',
    steam: '<path stroke="none" fill="currentColor" d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z"/>',
    // Discord's own mark, as the injector's footer has it (simple-icons 13.21.0).
    github: '<path stroke="none" fill="currentColor" d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/>',
    discord: '<path stroke="none" fill="currentColor" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/>',
    mark: '<path d="M12 2.6 20.1 7.3v9.4L12 21.4 3.9 16.7V7.3Z" fill="currentColor"/><path class="mark__arrow" d="M7.4 12h8.8M12.8 8.4l3.6 3.6-3.6 3.6"/>',
};
export function icon(name, cls = "") {
    const box = document.createElement("span");
    box.className = `icon icon--${name} ${cls}`;
    box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DRAWINGS[name]}</svg>`;
    return box;
}

// One formatter for each: making them is slow, and a page shows hundreds of numbers.
const formats = [0, 1, 2, 3].map((digits) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }));
export const inFull = (value, digits) => formats[digits].format(value);
/** A number as a row shows it: in full while it fits, then the game's short way ("12.3M"). Nothing set is a dash. */
export const number = (value) => {
    if (value === null || value === undefined || Number.isNaN(value)) return "\u2013";
    // Past a thousand the parts of one say nothing (1,999,120, not 1,999,120.17).
    if (Math.abs(value) >= 1e7) return formatNumber(value);
    return inFull(value, Math.abs(value) < 1000 ? 2 : 0);
};
export const plural = (count, one, many = `${one}s`) => `${number(count)} ${count === 1 ? one : many}`;

/**
 * The site's mark, large, on the login and while saving. Its edge is the progress of a save: a still outline, drawn
 * round while it runs, filled once everything is in.
 */
export function mark(look) {
    const hex = "M12 2.6 20.1 7.3v9.4L12 21.4 3.9 16.7V7.3Z";
    const box = h(`div.hex.hex--${look}`);
    box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="hex__edge" d="${hex}"/><path class="hex__run" pathLength="100" d="${hex}"/>${
        look === "done"
            ? '<path class="hex__sign" pathLength="100" d="M7.6 12.4 10.4 15.2 16.4 8.8"/>'
            : '<path class="hex__sign" d="M7.8 12h8.4M13 8.6l3.4 3.4-3.4 3.4"/>'
    }</svg>`;
    return box;
}

/** A page's line as a row shows it; its words are read each time, as a page may change them. */
export const lineTarget = (line) => ({
    line,
    get keys() {
        return everyoneOf(line);
    },
    kind: line.kind,
    words: line.words,
    extras: line.extras ?? [],
    get title() {
        return line.title();
    },
    get sub() {
        return line.sub();
    },
    get cap() {
        return line.cap() ?? undefined;
    },
});

/** What a value is called: a number, a switch's word, a step's label. */
export const wordFor = (line, value) => {
    if (line.kind === "switch") return line.words[value ? 0 : 1];
    if (line.kind === "pick") return line.steps().find((step) => step.value === value)?.label ?? "\u2013";
    return number(value);
};
/** What a row (one value) or a bulk edit (many) holds now, and what it held before. */
export function read(keys) {
    const values = keys.map(now);
    const isNumber = keys[0]?.kind === "number";
    const steps = new Set(isNumber ? keys.map((key) => now(key) - base(key)) : [undefined]);
    const span = (list) => {
        if (!isNumber) {
            const all = [...new Set(list.map((value, i) => wordFor(keys[i], value)))];
            return all.length === 1 ? all[0] : "Mixed";
        }
        const [low, high] = [Math.min(...list), Math.max(...list)];
        return low === high ? number(list[0]) : `${number(low)} to ${number(high)}`;
    };
    return {
        changed: keys.some(isChanged),
        same: values.every((value) => value === values[0]),
        value: values[0],
        now: span(values),
        was: span(keys.map(base)),
        each: steps.size === 1 ? [...steps][0] : undefined,
    };
}

/**
 * Writes "53 / 100", or once changed "53 \u2192 100": the same words the list of changes uses. `small` is a value beside
 * others in its row, with room for what it is now only.
 */
export function writeValue(el, target, small = false) {
    const { keys, cap } = target;
    const look = read(keys);
    el.classList.toggle("is-changed", look.changed);
    const short = small || target.kind === "switch" || /[a-z]/.test(look.was);
    if (!look.changed || (short && look.same)) {
        el.replaceChildren(
            h(look.same ? "b" : "span.span", {}, look.now),
            ...(cap && look.same && !look.changed ? [h("span.cap", {}, `/ ${number(cap)}`)] : []),
        );
    } else if (look.same) {
        el.replaceChildren(h("span.was", {}, look.was), icon("arrow"), h("b", {}, look.now));
    } else {
        const step = look.each;
        el.replaceChildren(
            h("b", {}, step === undefined ? look.now : `${step > 0 ? "+" : "\u2212"}${number(Math.abs(step))}`),
            ...(step === undefined ? [] : [h("span.cap", {}, "each")]),
        );
    }
    return look;
}

/* Which row the bar's number editor holds, and the target each row stands for (Enter walks down the list). */
export const rowTargets = new WeakMap();

/**
 * One line of a list. A press on it hands its value, and the row's switches, to the bar's editor. Its last place holds
 * Max until the line changed, then Undo, in the same spot, so nothing moves. On the list of changes it holds Remove,
 * then Put back.
 */
export function valueRow(target, { edit, list = false } = {}) {
    const value = h("span.row__value");
    const title = h("span.row__title");
    const note = h("span.row__sub");
    const warn = h("span.row__warn");
    const main = h(
        target.kind === "switch" ? "div.row__main" : "button.row__main",
        { type: "button" },
        h("span.row__names", {}, title, note, warn),
        value,
    );
    const slot = h("button.row__act", { type: "button" });
    const row = h("div.row", {}, main, slot);
    // On a page the row's switches are part of it; on the list of changes each is a line of its own.
    const switches = () => (list ? [] : target.extras.map(lineOf).filter(Boolean));
    const all = () => [...target.keys, ...switches()];
    let shown;
    let seen;
    let last = copyChanges(target.keys);

    function update() {
        // A hundred rows hear of every change; only those it touched redraw.
        const holds = [target.title, target.sub, target.cap, ...all().map((line) => `${base(line)}>${now(line)}`)].join("|");
        if (holds === seen) return;
        seen = holds;
        const look = writeValue(value, target);
        const isOther = look.changed || switches().some(isChanged);
        if (look.changed) last = copyChanges(target.keys);
        title.textContent = target.title;
        note.replaceChildren(
            target.sub,
            ...switches()
                .filter((line) => now(line) || isChanged(line))
                .map((line) => h(isChanged(line) ? "b.row__state.is-changed" : "b.row__state", {}, line.words[now(line) ? 0 : 1])),
        );
        warn.textContent = target.keys.map(banNoteOf).find(Boolean) ?? "";
        // A page may learn a line's max after its row is drawn: the row then makes room for Max at its end.
        row.classList.toggle("row--plain", !target.cap && !list);
        row.classList.toggle("is-changed", isOther);
        row.classList.toggle("is-gone", list && !look.changed);
        if (target.kind !== "switch")
            main.setAttribute(
                "aria-label",
                `${title.textContent}, ${[...note.childNodes, warn].map((node) => node.textContent).filter(Boolean).join(", ")}, ${look.now}${target.cap ? ` of ${target.cap}` : ""}${look.changed ? `, was ${look.was}` : ""}`,
            );
        const act = list
            ? look.changed
                ? "remove"
                : "back"
            : isOther
              ? "undo"
              : target.cap && target.keys.some((key) => now(key) < target.cap)
                ? "max"
                : "none";
        if (act === shown) return;
        shown = act;
        slot.className = `row__act row__act--${act}`;
        slot.disabled = act === "none";
        slot.replaceChildren(
            { undo: icon("undo"), remove: icon("close"), back: icon("undo"), max: h("span", {}, "Max"), none: "" }[act],
        );
        const word = { undo: "Undo", remove: "Remove", back: "Put back", max: "Max", none: "" }[act];
        slot.setAttribute("aria-label", word && `${word} ${title.textContent}, ${target.sub}`);
    }
    slot.addEventListener("click", () => {
        if (shown === "max") set(target.keys, target.cap, bulkFor(target));
        else if (shown === "back") putBack(last);
        else takeBack(all());
    });
    if (target.kind !== "switch") {
        rowTargets.set(main, target);
        main.addEventListener("click", () => edit(target, main));
    }
    update();
    return { el: row, update, target };
}

/** With everyone picked, one row's number is one entry for all of them on the list of changes. */
export const bulkFor = (target) =>
    target.bulk ??
    (target.keys.length > 1
        ? { id: `${target.line.page.split("#")[0]}|everyone|${target.title}|${target.sub}`, title: target.title, one: "character", many: "characters" }
        : undefined);
/** A row's own switch or pick: sets `line`, for everyone while everyone is picked. */
export const setFor = (line, to) => {
    const target = lineTarget(line);
    return set(target.keys, to, bulkFor(target));
};

/** A list that opens over the page from the bottom: `entries` are { label, note, side, picked, pick }. */
export function sheet(title, entries, { search = false } = {}) {
    const box = h("dialog.sheet", { "aria-label": title });
    const list = h("div.sheet__list");
    const show = (text) => {
        const some = entries.filter((entry) => !entry.hidden && `${entry.label} ${entry.note ?? ""}`.toLowerCase().includes(text));
        list.replaceChildren(
            ...some.slice(0, 80).map((entry) =>
                h(
                    "button.entry",
                    {
                        type: "button",
                        "aria-current": entry.picked ? "true" : undefined,
                        onclick: () => {
                            box.close();
                            entry.pick();
                        },
                    },
                    h("span.entry__name", {}, entry.label, entry.note && h("small", {}, entry.note)),
                    h("small", {}, entry.side ?? ""),
                ),
            ),
            some.length ? "" : empty("Nothing matches."),
        );
    };
    const find = h("input.sheet__find", {
        type: "text",
        placeholder: "Search",
        "aria-label": `Search ${title}`,
        autocomplete: "off",
        oninput: () => show(find.value.trim().toLowerCase()),
    });
    show("");
    box.append(h("h2", {}, title), ...(search && entries.length > 12 ? [find] : []), list);
    box.addEventListener("click", (event) => event.target === box && box.close());
    box.addEventListener("close", () => {
        box.remove();
        if (!document.body.classList.contains("by-key")) document.activeElement?.blur();
    });
    addEventListener("hashchange", () => box.close(), { once: true }); // Back leaves the page, and its list with it
    document.body.append(box);
    try {
        box.showModal();
    } catch {
        box.show();
    }
    // Our own shade, not ::backdrop: Chromite on Android opens it without the top layer and draws no backdrop.
    const shade = h("div.sheet__shade", { onclick: () => box.close() });
    box.before(shade);
    box.addEventListener("close", () => shade.remove());
    list.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
}
/** What opens a sheet: what is picked now, with a quiet line under it. */
export const opener = (press) => {
    const name = h("b");
    const about = h("small");
    const el = h("button.who__pick", { type: "button", "aria-haspopup": "dialog", onclick: press }, h("span.who__names", {}, name, about), icon("chevron"));
    return { el, say: (text, note = "") => ([name.textContent, about.textContent] = [text, note]) };
};

/** The tray under the tabs: what the tools act on, then the tools. Its words give way to Undo once something changed. */
export function tray(tools) {
    const words = h("span.tray__words");
    const undoWords = h("span");
    const undo = h("button.tray__undo", { type: "button" }, icon("undo"), undoWords);
    const el = h("div.tray", {}, h("div.tray__say", {}, words, undo), h("div.tools", {}, tools));
    let keys = [];
    undo.addEventListener("click", () => {
        wave(el);
        takeBack(keys.filter(isChanged));
    });
    return {
        el,
        update(text, acting, wrong = false) {
            keys = acting;
            const count = acting.filter(isChanged).length;
            words.textContent = text;
            words.classList.toggle("is-wrong", wrong);
            undoWords.textContent = `Undo ${count}`;
            undo.setAttribute("aria-label", `Undo ${plural(count, "change")} here`);
            words.hidden = count > 0 && !wrong;
            undo.hidden = !words.hidden;
        },
    };
}
export const empty = (text) => h("p.empty", {}, text);
export const tool = (text, press) => h("button.tool", { type: "button", onclick: press }, text);

/** After a bulk press the rows in sight light up one after another, top to bottom. */
export function wave(from) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rows = [...(from.closest(".panel")?.querySelectorAll(ROWS) || [])].filter((row) => {
        const box = row.getBoundingClientRect();
        return box.height && box.bottom > 0 && box.top < innerHeight;
    });
    rows.forEach((row, i) =>
        row.animate([{ backgroundColor: "#37326a" }, { backgroundColor: "#37326a00" }], {
            duration: 420,
            delay: i * 28,
            easing: "cubic-bezier(0.32, 0.72, 0.28, 1)",
        }),
    );
}

/** The injector's tabs: words, the open one bright. More than fit slide sideways. */
export function tabs(names, open, pick) {
    const counts = new Map();
    const buttons = names.map((name) => {
        const count = h("small");
        counts.set(name, count);
        return h("button.word", { type: "button", role: "tab", onclick: () => show(name) }, h("span", {}, name, count));
    });
    const el = h("div.words.tabs", { role: "tablist" }, buttons);
    el.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        const next = (names.indexOf(current) + step + names.length) % names.length;
        show(names[next]);
        buttons[next].focus();
    });
    let current;
    function show(name, quiet) {
        current = name;
        names.forEach((other, i) => {
            buttons[i].setAttribute("aria-selected", other === name);
            buttons[i].tabIndex = other === name ? 0 : -1;
            if (other === name && el.clientWidth) el.scrollTo({ left: buttons[i].offsetLeft - (el.clientWidth - buttons[i].offsetWidth) / 2, behavior: "instant" });
        });
        if (!quiet) pick(name);
    }
    show(open, true);
    return { el, show, count: (name, text) => (counts.get(name).textContent = text) };
}

export const codeOf = (where) => ({ Account: "ACC", Classes: "CLS" })[where] || where.replace("World ", "W");
/** A world's code in its own colour, the one mark a page or a world carries. */
export const codeMark = (where) => h(`span.code.code--${codeOf(where).toLowerCase()}`, {}, codeOf(where));
