// Phone version: a number in a row. A press on it hands it to the bar under the thumb; what is typed there goes back
// through the row's own saving code, as if it had been typed here and Enter pressed.
import { edit, tell } from "../../dock.js";
import { inside, numberField } from "../../field.js";
import { bulkFor, h, lineTarget, number, rowTargets, writeValue } from "../../pieces.js";
import { addLine, banNoteOf, untilDone, whenChanged } from "../../store.js";
import { resolveValue } from "./views/account/accountShared.js";
import { rowWords } from "./views/account/components/AccountRow.js";

export const getNumberInputLiveRaw = () => undefined;
export const setNumberInputValue = (state, value) => (state.val = value);

const capOf = (cap) => {
    const raw = resolveValue(cap);
    const value = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
};
/* What a number is called in its row: the words above it, or in the table's head. */
const labelOf = (el, spoken) => {
    const before = el.previousElementSibling;
    if (before && !before.querySelector("button, input") && before.tagName === "SPAN") return before.textContent.trim();
    const { title } = rowWords(el);
    const rest = String(spoken ?? "").toLowerCase().startsWith(title.toLowerCase()) ? spoken.slice(title.length).trim() : spoken;
    return rest ? rest[0].toUpperCase() + rest.slice(1) : "";
};

/** A pressed thing's number has its field right there. */
export const fieldOf = (line, target, disabled) => {
    const field = numberField({ target: () => target, bulk: () => bulkFor(target), say: (wrong) => tell(wrong, field.el) });
    const warn = h("p.row__warn", { role: "status" });
    field.el.append(warn);
    addLine(field.el, line);
    whenChanged(() => {
        field.update();
        warn.textContent = banNoteOf(line) ?? "";
        field.input.setAttribute("aria-label", [line.title(), line.sub()].filter(Boolean).join(", "));
        const isOff = Boolean(resolveValue(disabled));
        field.input.disabled = isOff;
        if (isOff) field.el.querySelectorAll("button").forEach((button) => (button.disabled = true));
    });
    return field.el;
};

export const NumberInput = ({ value, mode = "int", formatter, cap = null, disabled = false, oninput = null, ...props }) => {
    const shown = h("span.cell__value");
    const el = h("button.cell", { type: "button" }, shown);
    let at = el; // what stands in the row, whose own code hears the Enter
    const line = addLine(el, {
        kind: "number",
        title: () => rowWords(el).title || labelOf(el, resolveValue(props["aria-label"])),
        sub: () => {
            const words = rowWords(el);
            return words.title ? [labelOf(el, resolveValue(props["aria-label"])), words.sub].filter(Boolean).join(", ") : "";
        },
        // A whole-number box saves the save's 86.4 as 86 (the pages' toInt), so it shows 86.
        now: () => (String(value.val ?? "").trim() === "" ? null : mode === "int" ? Math.round(Number(value.val)) : Number(value.val)),
        cap: () => capOf(cap),
        big: Boolean(formatter),
        float: mode !== "int",
        min: () => (mode === "any" ? -Infinity : 0),
        of: value,
        write: async (next) => {
            const before = value.val;
            try {
                await untilDone(() => {
                    setNumberInputValue(value, next === null ? "" : String(next));
                    oninput?.({ target: { value: value.val } });
                    at.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
                });
            } catch (error) {
                value.val = before;
                throw error;
            }
        },
    });
    const target = lineTarget(line);
    if (inside.thing) return (at = fieldOf(line, target, disabled));
    rowTargets.set(el, target);
    el.addEventListener("click", () => edit(target, el));
    whenChanged(() => {
        writeValue(shown, target, true);
        el.disabled = Boolean(resolveValue(disabled));
        el.setAttribute("aria-label", `${line.title()}, ${line.sub()}, ${shown.textContent}`);
    });
    return el;
};

export const CappedValue = ({ value, cap, formatter = (raw) => number(Number(raw)) }) => {
    const el = h("span.row__fact");
    whenChanged(() => {
        const most = capOf(cap);
        el.replaceChildren(h("b", {}, (formatter ?? String)(String(resolveValue(value) ?? 0))), most === null ? "" : h("span.cap", {}, ` / ${number(most)}`));
    });
    return el;
};
