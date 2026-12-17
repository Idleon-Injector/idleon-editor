// The pieces every page is made of: the row, the tools, the tabs, the switch. The bar under the thumb is in dock.js.
import { base, copyChanges, isChanged, lineOf, now, putBack, set, takeBack } from "./store.js";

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
    el.append(...children.flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false));
    return el;
}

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
    mark: '<path d="M12 2.6 20.1 7.3v9.4L12 21.4 3.9 16.7V7.3Z" fill="currentColor"/><path class="mark__arrow" d="M7.4 12h8.8M12.8 8.4l3.6 3.6-3.6 3.6"/>',
};
export function icon(name, cls = "") {
    const box = document.createElement("span");
    box.className = `icon icon--${name} ${cls}`;
    box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DRAWINGS[name]}</svg>`;
    return box;
}

export const number = (value) => value.toLocaleString("en-US");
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
    keys: [line],
    onOff: line.kind === "switch",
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

/** What a row (one value) or a bulk edit (many) holds now, and what it held before. */
export function read(keys) {
    const values = keys.map(now);
    const steps = new Set(keys.map((key) => Number(now(key)) - Number(base(key))));
    const span = (list) => {
        const [low, high] = [Math.min(...list), Math.max(...list)];
        return low === high ? number(low) : `${number(low)} to ${number(high)}`;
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

/** Writes "53 / 100", or once changed "53 → 100": the same words the list of changes uses. */
export function writeValue(el, target) {
    const { keys, cap } = target;
    const look = read(keys);
    el.classList.toggle("is-changed", look.changed);
    if (target.onOff) {
        el.replaceChildren(
            h("b", {}, target.words[look.value ? 0 : 1]),
        );
        return look;
    }
    if (!look.changed) {
        el.replaceChildren(
            h(look.same ? "b" : "span.span", {}, look.now),
            ...(cap && look.same ? [h("span.cap", {}, `/ ${number(cap)}`)] : []),
        );
    } else if (look.same) {
        el.replaceChildren(
            ...(look.was.includes("to") ? [] : [h("span.was", {}, look.was)]),
            icon("arrow"),
            h("b", {}, look.now),
        );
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
    const main = h(
        target.onOff ? "div.row__main" : "button.row__main",
        { type: "button" },
        h("span.row__names", {}, title, note),
        value,
    );
    const slot = h("button.row__act", { type: "button" });
    const row = h(target.cap || list ? "div.row" : "div.row.row--plain", {}, main, slot);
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
        row.classList.toggle("is-changed", isOther);
        row.classList.toggle("is-gone", list && !look.changed);
        if (!target.onOff)
            main.setAttribute(
                "aria-label",
                `${title.textContent}, ${[...note.childNodes].map((node) => node.textContent).join(", ")}, ${look.now}${target.cap ? ` of ${target.cap}` : ""}${look.changed ? `, was ${look.was}` : ""}`,
            );
        const act = list
            ? look.changed
                ? "remove"
                : "back"
            : isOther
              ? "undo"
              : target.cap && now(target.keys[0]) < target.cap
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
        if (shown === "max") set(target.keys, target.cap);
        else if (shown === "back") putBack(last);
        else takeBack(all());
    });
    if (!target.onOff) {
        rowTargets.set(main, target);
        main.addEventListener("click", () => edit(target, main));
    }
    update();
    return { el: row, update, target };
}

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
    const rows = [...(from.closest(".panel")?.querySelectorAll(".row") || [])].filter((row) => {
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

/** The injector's tabs: the open one is a block that runs down into what it opens. */
export function tabs(names, open, pick) {
    const counts = new Map();
    const pill = h("span.tabs__open");
    const buttons = names.map((name) => {
        const count = h("small");
        counts.set(name, count);
        return h("button.tab", { type: "button", role: "tab", onclick: () => show(name) }, name, count);
    });
    const el = h("div.tabs", { role: "tablist" }, pill, buttons);
    el.style.setProperty("--n", names.length);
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
            if (other === name) el.style.setProperty("--i", i);
        });
        el.classList.toggle("is-first", name === names[0]);
        el.classList.toggle("is-last", name === names.at(-1));
        if (!quiet) pick(name);
    }
    show(open, true);
    return { el, show, count: (name, text) => (counts.get(name).textContent = text) };
}

export const codeOf = (where) => ({ Account: "ACC", Classes: "CLS" })[where] || where.replace("World ", "W");
/** A world's code in its own colour, the one mark a page or a world carries. */
export const codeMark = (where) => h(`span.code.code--${codeOf(where).toLowerCase()}`, {}, codeOf(where));
