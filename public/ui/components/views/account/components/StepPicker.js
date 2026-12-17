// Phone version: one choice out of a few steps. The row shows the picked one; the steps open in the bar under the thumb.
import { edit } from "../../../../../dock.js";
import { h, lineTarget, rowTargets, writeValue } from "../../../../../pieces.js";
import { addLine, untilDone, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";
import { rowWords } from "./AccountRow.js";

/** A pick as a row's value: `steps` gives what can be picked, `picked` what is. */
export const pickLine = ({ name: nameOf, steps, picked, onPick, search = false, fallback = () => "", disabled = () => false }) => {
    const shown = h("span.cell__value");
    // Its name can follow the page (a sigil's level in its name).
    const named = () => String(resolveValue(nameOf) ?? "");
    const el = h("button.cell.pick", { type: "button" }, shown);
    const line = addLine(el, {
        kind: "pick",
        search,
        title: () => rowWords(el).title || named(),
        sub: () => {
            const words = rowWords(el);
            const name = named();
            if (!words.title) return "";
            const label = name.toLowerCase().startsWith(words.title.toLowerCase()) ? name.slice(words.title.length).trim() : name;
            return [label && label[0].toUpperCase() + label.slice(1), words.sub].filter(Boolean).join(", ");
        },
        now: picked,
        cap: () => null,
        steps: () => {
            const all = steps();
            const value = line.now();
            // What is picked now but can't be picked (an empty slot) still has its words.
            return all.some((step) => step.value === value) || !fallback() ? all : [{ value, label: fallback(), hidden: true }, ...all];
        },
        write: (value) => untilDone(() => onPick(value)),
    });
    const target = lineTarget(line);
    rowTargets.set(el, target);
    el.addEventListener("click", () => edit(target, el));
    whenChanged(() => {
        writeValue(shown, target, true);
        el.disabled = disabled();
        el.setAttribute("aria-label", `${named()}, ${shown.textContent}`);
    });
    return el;
};
export const StepPicker = ({ name, steps, picked, onPick }) => pickLine({ name, steps: () => steps, picked, onPick });
