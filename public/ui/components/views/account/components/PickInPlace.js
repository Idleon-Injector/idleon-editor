// Phone version: a pick out of a list. It opens as a sheet, with a search field when the list is long.
import { h } from "../../../../../pieces.js";
import { resolveValue } from "../accountShared.js";
import { pickLine } from "./StepPicker.js";

const wordsOf = (content) => (Array.isArray(content) ? content : [content]).map((part) => part?.textContent ?? part ?? "").join(" ").trim();

export const PickInPlace = ({ opener, options, picked = () => "", onPick, name, search = false, label = null, disabled = false }) => {
    const el = pickLine({
        name,
        search,
        steps: () => options().map((option) => ({ value: option.id, label: option.label, note: option.note })),
        picked,
        onPick,
        fallback: () => (label ? label() : wordsOf(resolveValue(opener))),
        disabled: () => Boolean(resolveValue(disabled)),
    });
    return { opener: el, panel: h("span", { hidden: true }), list: h("span"), isOpen: () => false, close() {} };
};
