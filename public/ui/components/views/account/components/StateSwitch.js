// Phone version: a row's on/off, with the word for what it is.
import { tell } from "../../../../../dock.js";
import { h } from "../../../../../pieces.js";
import { addLine, set, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";

export const StateSwitch = ({ checked, words, name, onFlip }) => {
    const [on, off] = words;
    const input = h("input.switch", { type: "checkbox", role: "switch", "aria-label": resolveValue(name) });
    const el = h("label.toggle", {}, h("span", {}, on), input);
    const line = addLine(el, {
        kind: "switch",
        words: [on, off || `Not ${on.toLowerCase()}`],
        // On the list of changes it goes by its row's words.
        title: () => line.row?.title() ?? resolveValue(name),
        sub: () => line.row?.sub() ?? "",
        now: () => Boolean(resolveValue(checked)),
        cap: () => null,
        write: async (next) => {
            const done = await onFlip(next);
            if (done?.error) throw done.error;
        },
    });
    input.addEventListener("change", async () => tell(await set([line], input.checked)));
    whenChanged(() => (input.checked = line.now()));
    return el;
};
