// Phone version: Set all opens the bar under the thumb on every line it acts on. It asks nothing first: nothing is
// saved yet, and Undo sits right beside it.
import { edit } from "../../../../dock.js";
import { h, number, tool } from "../../../../pieces.js";
import { everyoneOf, openPage, whenChanged } from "../../../../store.js";
import { isSearching } from "../../../menu/pageSearch.js";
import { resolveValue, useWriteStatus } from "./accountShared.js";
import { ActionButton } from "./components/ActionButton.js";
import { lineShowing } from "./EditableNumberRow.js";

export const trayLabel = (n, word) => (isSearching() ? `${n} matching ${word(n)}` : `All ${n} ${word(n)}`);

/** Set all on lines of the page: `label` on the tool, `linesNow` gives them. */
export const setAllButton = ({ label = "Set all", linesNow, word }) => {
    const button = tool(label, () => {
        const keys = linesNow();
        if (!keys.length) return;
        edit(
            {
                line: keys[0],
                kind: keys[0].kind,
                get keys() {
                    return keys.flatMap(everyoneOf);
                },
                title: `${number(keys.length)} ${word(keys.length)}`,
                sub: label === "Set all" ? "One number for all" : `${label.replace("All ", "")}, one number for all`,
                bulk: { id: `${openPage().id}|${label}|${word(2)}`, one: word(1), many: word(2) },
            },
            button,
        );
    });
    return button;
};
export const SetAllTool = ({ lines, word, stateOf = (line) => line.valueState, disabled = false }) => {
    const button = setAllButton({
        word,
        linesNow: () =>
            lines()
                .map((line) => lineShowing(stateOf(line)))
                .filter(Boolean),
    });
    whenChanged(() => (button.disabled = Boolean(resolveValue(disabled)) || !lines().length));
    return button;
};

/* A number box with its own Set all (Tesseract's kills): the bar under the thumb takes the number, then the page's own
   apply writes it. What it changes is listed by its place in the save. */
export const refuseSetAll = () => {};
export const SetAllNumberControl = ({ label, value, applyLabel = "Set all", onApply = null, disabled = false, placeholder }) => {
    const name = resolveValue(label) || placeholder || "Number";
    const line = {
        kind: "number",
        title: () => name,
        sub: () => "One number for all",
        now: () => Number(value.val) || 0,
        cap: () => null,
        write: async (next) => {
            value.val = String(next);
            const done = await onApply?.();
            if (done?.error) throw done.error;
        },
    };
    const button = tool(applyLabel, () => {
        line.page ??= openPage().id;
        line.key ??= `${line.page}|${applyLabel}|${name}`;
        edit({ line, kind: "number", keys: [line], title: `${applyLabel}: ${name}`, sub: "One number for all" }, button);
    });
    whenChanged(() => (button.disabled = Boolean(resolveValue(disabled))));
    return button;
};

/** One press gives every line the same step. */
export const AllToTool = ({
    steps,
    lines,
    pickedOf,
    write,
    bulk = useWriteStatus(),
    run = (task) => bulk.run(task),
    disabled = () => false,
}) =>
    h(
        "div.tabbed-list__tool-group",
        {},
        h("span.tabbed-list__tool-label", {}, "All to"),
        steps.map((step) => {
            const changing = () => lines().filter((line) => pickedOf(line) !== step.value);
            return ActionButton({
                label: step.label,
                disabled: () => disabled() || !changing().length,
                onClick: () => run(() => write(changing(), step.value)),
            });
        }),
    );
