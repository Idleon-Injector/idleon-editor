// Phone version: the injector's things in a grid, as words: the editor has none of the game's pictures. What is pressed
// opens beside the page, or on a phone in a sheet over the bar under the thumb (dock.js). Every thing's side is built
// with the page, hidden, so the editor knows each of its values from the start (Set all, search, the list of changes).
import van from "../../../../vendor/van-1.6.0.js";
import { holdSheet, inSight, tell, wide } from "../../../../../dock.js";
import { inside } from "../../../../../field.js";
import { h, icon, setFor } from "../../../../../pieces.js";
import { addLine, capture, isChanged, linesIn, takeBack, untilDone, whenChanged } from "../../../../../store.js";
import { buildNodes, joinClasses, resolveValue } from "../accountShared.js";
import { rowWords } from "./AccountRow.js";
import { useFlips } from "./StateSwitch.js";
import { onOther, ownerOf, PressChoices as Choices, PressHead as Head, PressTile as Tile, usePress as injectors } from "./PressPage.injector.js";

export {
    ACCOUNT,
    bigBox,
    failedFlip,
    layersIn,
    moveByKeys,
    notSaved,
    onOther,
    ownerOf,
    paintAt,
    pictureAt,
    pictureIn,
    PressGrid,
    PressSwitch,
    stackBox,
    stepFor,
} from "./PressPage.injector.js";

// A place with nothing in it is called by its place ("Slot 3"), with "Empty" under it. And what is risky about a value
// stands under its field once it is (draft.js banNote), so the injector's own warnings stay away.
const isEmpty = (name) => typeof name === "function" && /^Empty( slot)?$/.test(name());
export const PressTile = ({ name, note = null, search = "", bare = () => false, flip = null, ...props }) =>
    Tile({
        ...props,
        // Refused, it opens the thing: why stands by its switch.
        flip: flip && (async () => (await flip()) && (props.press.open.val = props.id)),
        search,
        name: typeof name === "function" ? () => (isEmpty(name) ? resolveValue(search) : name()) : name,
        note: note && (() => (isEmpty(name) ? h("span.is-empty", {}, "Empty") : note())),
        bare: () => isEmpty(name) || bare(),
        warning: "",
    });
/** The circle at a tile's end that turns its thing on or off, where a mouse points at it: the switch of its side. */
export const tileSwitch = ({ disabled = () => false, shut = () => false, ...its }) => {
    const { isOn, ask } = useFlips(its);
    return { on: isOn, shut, flip: async () => (disabled() ? undefined : ask(!isOn())) };
};
export const PressHead = ({ name, lines = [], ...props }) => {
    const place = () => lines.findIndex((line) => resolveValue(line));
    return Head({
        ...props,
        name: typeof name === "function" ? () => (isEmpty(name) ? resolveValue(lines[place()]) : name()) : name,
        lines: typeof name === "function" ? lines.map((line, i) => () => (isEmpty(name) && i === place() ? "Empty" : resolveValue(line))) : lines,
        warning: "",
    });
};

export const usePress = (options) => Object.assign(injectors(options), { places: [] });

/* On a phone what changes everything at once stands over the things, where the injector has a button for it. */
export const PressAll = (press) => {
    const place = h("div.press-all");
    press.places.push(place);
    return place;
};

const textOf = (part) => String(part?.textContent ?? part ?? "").trim();
/** A pick out of words. Of a pressed thing it is one of its values; elsewhere it only says what the tools act on. */
export const PressChoices = (props) => {
    if (!inside.thing) return Choices(props);
    const { name, options, picked, on = null, onPick, disabled = () => false, className = "" } = props;
    const steps = () => options.map((option) => ({ value: option.id, label: textOf(resolveValue(option.label)) }));
    const buttons = options.map((option) =>
        h(
            "button.choice",
            { type: "button", "aria-label": option.say },
            h("span", {}, textOf(resolveValue(option.label))),
            option.note ? h("small", {}, option.note) : null,
        ),
    );
    const el = h("div.choices", { role: "group", "aria-label": name }, buttons);
    if (className) el.classList.add(...className.split(" "));
    const press = (line, to) => async (event) => tell(await setFor(line, to()), event.currentTarget ?? el);
    if (on)
        // Each is on or off by itself.
        options.forEach(({ id }, i) => {
            const word = steps()[i].label;
            const line = addLine(buttons[i], {
                kind: "switch",
                words: [word, `Not ${word}`],
                title: () => rowWords(el).title || name,
                sub: () => rowWords(el).sub,
                now: () => Boolean(on(id)),
                cap: () => null,
                write: () => untilDone(() => onPick(id, buttons[i])),
            });
            buttons[i].addEventListener("click", press(line, () => !line.now()));
        });
    else {
        const line = addLine(el, {
            kind: "pick",
            title: () => rowWords(el).title || name,
            sub: () => rowWords(el).sub,
            now: picked,
            cap: () => null,
            steps,
            write: (value) => untilDone(() => onPick(value, el)),
        });
        options.forEach(({ id }, i) => buttons[i].addEventListener("click", press(line, () => id)));
    }
    whenChanged(() =>
        options.forEach((option, i) => {
            const isOn = on ? on(option.id) : picked() === option.id;
            buttons[i].setAttribute("aria-pressed", String(Boolean(isOn)));
            buttons[i].disabled = Boolean(disabled(option.id));
            buttons[i].firstChild.textContent = textOf(resolveValue(option.label));
        }),
    );
    return el;
};

/* A pressed thing's name, as its head says it. */
const nameIn = (one) => textOf(one.querySelector(".press-head__name")).replace(/\u00ad/g, "").replace(/\u00a0/g, " ");

/* What a tile says under its name. The pages keep a line free there for looks; as words, a free line is none. */
const tidyNote = (node) => {
    const note = node.querySelector(".press-tile__note");
    const texts = note ? document.createTreeWalker(note, NodeFilter.SHOW_TEXT) : null;
    let said = false;
    while (texts?.nextNode()) {
        const text = texts.currentNode;
        const state = text.parentElement.closest(".press-state");
        if (state && !state.contains(text.previousSibling)) state.toggleAttribute("data-second", said);
        // The dot before a state has its own space.
        const after = text.nextSibling;
        if (after?.matches?.(".press-state")) text.data = text.data.trimEnd();
        if (!said && /^\u00a0/.test(text.data)) text.data = text.data.replace(/^\u00a0+/, "");
        said ||= Boolean(text.data.trim());
    }
    node.classList.toggle("has-no-note", !said || note.hidden);
};

export const PressSide = ({ press, list, name, rest, detail, on = () => true }) => {
    const made = new Map(); // id -> what it shows
    const stage = h("div.press-side__stage");
    const restPlace = h("div.press-side__rest");
    const undo = h("button.editor__undo", { type: "button", onclick: () => takeBack(linesIn(made.get(press.open.val))) }, icon("undo"), "Undo");
    const close = h("button.round", { type: "button", "aria-label": "Close", onclick: () => leave() }, icon("close"));
    const bar = h("div.press-side__bar", {}, undo, close);
    const side = h("aside.press-side", { "aria-label": name, hidden: true }, bar, stage, restPlace);
    // What the game shows over the pressed thing (Sushi's tabs and numbers) leads the page here, on every screen.
    side.prepend = (...nodes) => list.prepend(...nodes);
    const tileOf = (id) => press.tiles.get(id) ?? press.tiles.get(String(id));

    const build = () => {
        for (const [id, one] of made) if (!press.tiles.has(id)) (one.remove(), made.delete(id));
        for (const [id, tile] of press.tiles) {
            if (made.has(id)) continue;
            const outer = inside.thing;
            const one = h("div.press-side__one", { hidden: true });
            inside.thing = one;
            try {
                // Also one that comes later (an item put in a chest) redraws with the page.
                const [nodes, updates] = capture(() => buildNodes(() => detail(id)));
                one.append(...nodes);
                one.update = () => updates.forEach((update) => update());
                one.update();
            } finally {
                inside.thing = outer;
            }
            one.thingName = () => nameIn(one) || tile.about?.().name || "";
            made.set(id, one);
            stage.append(one);
            tile.node.itsLines = () => (made.has(id) ? linesIn(made.get(id)) : []);
        }
    };
    const leave = () => {
        const tile = tileOf(press.open.val)?.node;
        press.close();
        if (document.body.classList.contains("by-key")) tile?.focus({ preventScroll: true });
        else document.activeElement?.blur();
    };
    const isShown = (node) => node.isConnected && !node.closest("[hidden]");
    let shown = null;
    const show = () => {
        const open = made.has(press.open.val) ? press.open.val : null;
        if (open !== null && open !== shown) made.get(open).update();
        for (const [id, one] of made) one.hidden = id !== open;
        const isWide = wide.matches;
        press.sheet.val = !isWide;
        const place = isWide ? restPlace : (press.places.find(isShown) ?? press.places[0] ?? restPlace);
        if (rest.parentNode !== place) place.append(rest);
        restPlace.hidden = open !== null || !isWide;
        bar.hidden = open === null;
        side.hidden = !resolveValue(on) || (open === null && !isWide);
        undo.disabled = open === null || !linesIn(made.get(open)).some(isChanged);
        // A line of the game's with nothing left in it ("%") isn't one.
        for (const line of made.get(open)?.querySelectorAll(".press-head__line") ?? []) line.classList.toggle("is-blank", !/[\p{L}\p{N}]/u.test(line.textContent));
        if (open === shown) return;
        shown = open;
        side.scrollTop = 0;
        // The bar's number editor and a pressed thing take the same place: one at a time.
        holdSheet(open === null ? null : side, open === null ? null : press.close);
        if (open !== null) inSight(tileOf(open)?.node);
    };
    press.leave = leave;
    press.enter = () => requestAnimationFrame(() => stage.querySelector(".press-side__one:not([hidden]) :is(input, button):not(:disabled)")?.focus());
    side.forget = (ids = [...made.keys()]) => {
        for (const id of ids) {
            made.get(id)?.remove();
            made.delete(id);
            press.tiles.delete(id);
        }
    };
    if (press.whose) onOther(() => ownerOf(press), () => side.forget());
    van.derive(() => {
        void press.open.val;
        show();
    });
    wide.addEventListener("change", show);
    new ResizeObserver(() => {
        const width = list.clientWidth;
        if (width && width !== press.room.rawVal.width) press.room.val = { width, height: innerHeight };
    }).observe(list);
    whenChanged(() => {
        build();
        // A page can hold a thousand fields: only the pressed thing's follow, the others when they are pressed.
        made.get(press.open.val)?.update();
        for (const { node } of press.tiles.values()) {
            node.tabIndex = 0;
            tidyNote(node);
            node.classList.toggle("is-changed", node.itsLines?.().some(isChanged) ?? false);
        }
        show();
    });
    return side;
};
