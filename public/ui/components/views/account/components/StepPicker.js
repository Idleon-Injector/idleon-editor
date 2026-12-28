// Phone version: one choice out of a few steps. The row shows the picked one; the steps open in the bar under the thumb.
import { edit, pickFrom, tell } from "../../../../../dock.js";
import { inside } from "../../../../../field.js";
import { h, lineTarget, rowTargets, setFor, writeValue } from "../../../../../pieces.js";
import { addLine, untilDone, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";
import { rowWords } from "./AccountRow.js";

/** A pick as a row's value: `steps` gives what can be picked, `picked` what is. */
export const pickLine = ({ name: nameOf, steps, picked, onPick, search = false, fallback = () => "", disabled = () => false }) => {
    const shown = h("span.cell__value");
    // Its name can follow the page (a sigil's level in its name).
    const named = () => String(resolveValue(nameOf) ?? "");
    const el = h("button.cell.pick", { type: "button" }, shown);
    let at = el; // what stands in the row: this, or its steps to press
    const line = addLine(el, {
        kind: "pick",
        search,
        title: () => rowWords(at).title || named(),
        sub: () => {
            const words = rowWords(at);
            const name = named();
            if (!words.title) return "";
            const label = name.toLowerCase().startsWith(words.title.toLowerCase()) ? name.slice(words.title.length).trim() : name;
            return [...new Set([label && label[0].toUpperCase() + label.slice(1), words.sub])].filter(Boolean).join(", ");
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
    // Of a pressed thing: a few steps stand there to press, more open as a list.
    if (inside.thing && !search && steps().length <= 8) {
        const choices = h("div.choices", { role: "group" });
        at = choices;
        addLine(choices, line);
        whenChanged(() => {
            choices.setAttribute("aria-label", named());
            const all = line.steps().filter((step) => !step.hidden);
            choices.replaceChildren(
                ...all.map((step) =>
                    h(
                        "button.choice",
                        {
                            type: "button",
                            "aria-pressed": String(line.now() === step.value),
                            disabled: disabled(),
                            onclick: async () => tell(await setFor(line, step.value), choices),
                        },
                        h("span", {}, step.label),
                        step.note ? h("small", {}, step.note) : null,
                    ),
                ),
            );
        });
        return choices;
    }
    const isInside = Boolean(inside.thing);
    rowTargets.set(el, target);
    el.addEventListener("click", () => (isInside ? pickFrom(target) : edit(target, el)));
    whenChanged(() => {
        writeValue(shown, target, true);
        el.disabled = disabled();
        el.setAttribute("aria-label", `${named()}, ${shown.textContent}`);
    });
    return el;
};
export const StepPicker = ({ name, steps, picked, onPick, disabled }) => pickLine({ name, steps: () => steps, picked, onPick, disabled });
