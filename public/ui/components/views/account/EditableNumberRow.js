// Phone version: one line of a list. A press on it hands its number, and the row's own buttons, to the bar under the
// thumb.
import van from "../../../vendor/van-1.6.0.js";
import { edit } from "../../../../dock.js";
import { inside } from "../../../../field.js";
import { h, lineTarget, setFor, tool, valueRow } from "../../../../pieces.js";
import { fieldOf } from "../../NumberInput.js";
import { addLine, linesIn, openLines, track, whenChanged } from "../../../../store.js";
import { resolveValue, toNodes } from "./accountShared.js";
import { rowWords } from "./components/AccountRow.js";
import { storedOf } from "./useFieldEditor.js";

/* A row's value for its list's Set all, where the row holds several (a table's line). */
const setAllOf = new WeakMap();
export const registerSetAllLine = (row, line) => setAllOf.set(row, line);
/** The line on the open page that shows `state`. */
export const lineShowing = (state, lines = openLines()) =>
    lines.find((line) => line.of === state || (line.of && storedOf.get(line.of) === state));
/** The lines in a list its Set all acts on. One not set (a locked talent) isn't one of them. */
export const setAllLinesIn = (container) =>
    [...container.querySelectorAll(".row")]
        .map((row) => {
            const spec = setAllOf.get(row);
            if (spec) return spec.disabled() ? undefined : lineShowing(spec.valueState, linesIn(row));
            return linesIn(row).find((line) => line.setAll && line.now() !== null);
        })
        .filter(Boolean);

const numberOr = (raw) => {
    const value = resolveValue(raw);
    return value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
};

/**
 * A page's own lowest, for the bar: what its normalize makes of 0 (it may raise it), the bound it names when it refuses
 * 0 ("min 4", the injector's words for it, or "Lowest is 1."), or 1 when it takes no 0 at all (a level).
 * ponytail: a guess from 0 alone; a page whose lowest is past 1 and that refuses 0 without naming it gets 1.
 */
const lowestOf = (normalize) => {
    try {
        const at = normalize("0");
        return at === null || at === undefined || Number.isNaN(Number(at)) ? 1 : Math.max(0, Number(at));
    } catch (error) {
        return Number(/^(?:min|Lowest is) ([\d.]*\d)/.exec(error.message)?.[1] ?? 0);
    }
};

export const EditableNumberRow = ({
    valueState,
    normalize,
    write,
    renderInfo,
    renderBadge = null,
    cap = null,
    maxAction = null,
    resetAction = null,
    renderExtraActions = null,
    inputMode = "int",
    inputProps = {},
    disabled = null,
    unset = null,
    setAll = null,
}) => {
    const info = h("div", {}, toNodes(renderInfo()));
    const text = (name) => info.querySelector(`.account-row__${name}`)?.textContent.trim() ?? "";
    const line = {
        kind: "number",
        title: () => text("bonus") || text("name") || info.textContent.trim(),
        sub: () =>
            [text("bonus") ? text("name") : text("sub-label"), renderBadge?.(valueState.val)]
                .filter((part) => typeof part === "string" && part)
                .join(", "),
        // A whole-number row saves the save's 86.4 as 86, so it shows 86.
        now: () =>
            unset !== null && valueState.val === unset
                ? null
                : inputMode === "int"
                  ? Math.round(Number(valueState.val))
                  : Number(valueState.val),
        cap: () => numberOr(cap),
        big: Boolean(inputProps.formatter),
        float: inputMode !== "int",
        min: () => (setAll?.min !== undefined ? Number(resolveValue(setAll.min)) : lowestOf(normalize)),
        of: valueState,
        setAll: Boolean(setAll),
        write: async (value) => {
            const next = value === null ? unset : normalize(String(value));
            if (next === null || next === undefined || Number.isNaN(next)) throw new Error("That isn't a number.");
            const saved = await write(next);
            if (!saved?.cancelled) valueState.val = saved;
        },
    };
    line.extras = toNodes(
        renderExtraActions?.({
            status: van.state(null),
            inputValue: valueState,
            run: async (task) => {
                const work = Promise.resolve().then(task);
                track(work);
                return work.then(
                    (result) => ({ ok: true, result }),
                    (error) => ({ ok: false, error }),
                );
            },
            applyValue: (value) => track(line.write(resolveValue(value))),
        }),
    ).filter((node) => node instanceof Element && !node.classList.contains("account-row__max-slot"));
    // A button that fills in a value of its own (a Max that isn't the cap, a Reset that isn't 0).
    for (const action of [maxAction, resetAction]) {
        if (!action || (action === maxAction && (action === true || action.value === undefined))) continue;
        const button = tool("", () => setFor(line, Number(resolveValue(action.value ?? 0))));
        whenChanged(() => {
            button.textContent = resolveValue(action.label) ?? (action === maxAction ? "Max" : "Reset");
            // A Max that is the cap is the bar's own Max already.
            const isCap = action === maxAction && Number(resolveValue(action.value)) === line.cap();
            button.hidden = Boolean(resolveValue(action.hidden)) || isCap;
            button.disabled = Boolean(resolveValue(action.disabled));
        });
        line.extras.push(button);
    }
    if (inside.thing) {
        const words = line.extras.filter((node) => node.classList.contains("press-values__label"));
        const more = line.extras.filter((node) => !words.includes(node));
        const own = h("div.press-number", {}, info, words);
        Object.assign(line, { title: () => rowWords(own).title, sub: () => rowWords(own).sub });
        // Picks and switches of its own (a card's tiers) stand over the field, buttons under it.
        const [over, under] = [more.filter((node) => !node.matches(".tool")), more.filter((node) => node.matches(".tool"))];
        line.extras = [];
        own.append(...over, fieldOf(line, lineTarget(line), disabled), ...(under.length ? [h("div.press-buttons", {}, under)] : []));
        return own;
    }
    const row = valueRow(lineTarget(line), { edit });
    const main = row.el.querySelector(".row__main");
    whenChanged(() => {
        row.update();
        main.disabled = Boolean(resolveValue(disabled));
    });
    addLine(row.el, line);
    return row.el;
};
