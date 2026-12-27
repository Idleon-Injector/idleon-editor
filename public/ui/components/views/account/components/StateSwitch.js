// Phone version: a row's on/off, with the word for what it is.
import { tell } from "../../../../../dock.js";
import { h, setFor } from "../../../../../pieces.js";
import { addLine, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";
import { rowWords } from "./AccountRow.js";

export const StateSwitch = ({ checked, words = ["On", "Off"], name, onFlip, disabled = false, buttonProps = {} }) => {
    // Words can be a function for more than two states (Owned, Locked, nothing yet): the line goes by the first.
    const [on, off] = typeof words === "function" ? ["On", "Off"] : words;
    const input = h("input.switch", { type: "checkbox", role: "switch", "aria-label": resolveValue(name) });
    const word = h("span");
    const el = h("label.toggle", {}, word, input);
    const own = () => line.row ?? (rowWords(el).title ? { title: () => rowWords(el).title, sub: () => rowWords(el).sub } : null);
    const line = addLine(el, {
        kind: "switch",
        words: on ? [on, off || `Not ${on.toLowerCase()}`] : ["On", "Off"],
        // On the list of changes it goes by its row's words.
        title: () => own()?.title() || resolveValue(name) || "",
        sub: () => own()?.sub() ?? "",
        now: () => Boolean(resolveValue(checked)),
        cap: () => null,
        write: async (next) => {
            const done = await onFlip(next);
            if (done?.error) throw done.error;
        },
    });
    input.addEventListener("change", async () => {
        const refused = await setFor(line, input.checked);
        input.checked = line.now();
        tell(refused, el);
    });
    whenChanged(() => {
        input.checked = line.now();
        word.textContent = typeof words === "function" ? resolveValue(words) : on;
        input.disabled = Boolean(resolveValue(disabled));
        el.hidden = Boolean(resolveValue(buttonProps.hidden));
    });
    return el;
};
