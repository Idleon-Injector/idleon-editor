// Phone version: which region, character or world a page shows, as words that slide sideways when they don't fit.
import { h } from "../../../../../pieces.js";
import { untilDone, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";

export const ROW_PICTURE = { box: 0, size: 0, most: 0 };
const textOf = (part) => String(part?.textContent ?? part ?? "").trim();

export const PictureRow = ({ name, options, picked, onPick, info = null }) => {
    const line = h("div.words", { role: "group", "aria-label": name });
    const said = h("p.words__info");
    let shown;
    whenChanged(() => {
        const all = options().map(({ id, label, note }) => ({ id, label, note: textOf(resolveValue(note)) }));
        const key = JSON.stringify([picked(), all]);
        said.textContent = resolveValue(info) ?? "";
        said.hidden = !said.textContent;
        if (key === shown) return;
        shown = key;
        line.replaceChildren(
            ...all.map(({ id, label, note }) =>
                h(
                    "button.word",
                    { type: "button", "aria-pressed": String(picked() === id), onclick: () => picked() !== id && untilDone(() => onPick(id)) },
                    h("span", {}, label),
                    note ? h("small", {}, note) : null,
                ),
            ),
        );
        const open = line.querySelector('[aria-pressed="true"]');
        if (open) line.scrollLeft = open.offsetLeft - (line.clientWidth - open.offsetWidth) / 2;
    });
    return h("div", {}, line, said);
};
