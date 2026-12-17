// Phone version: one line of a list. A press on it hands its number, and the row's own buttons, to the bar under the
// thumb.
import van from "../../../vendor/van-1.6.0.js";
import { edit } from "../../../../dock.js";
import { lineTarget, valueRow } from "../../../../pieces.js";
import { addLine, set, whenChanged } from "../../../../store.js";
import { resolveValue, toNodes } from "./accountShared.js";

export const EditableNumberRow = ({ valueState, normalize, write, renderInfo, cap = null, renderExtraActions = null }) => {
    const info = document.createElement("div");
    info.append(...toNodes(renderInfo()));
    const text = (name) => info.querySelector(`.account-row__${name}`)?.textContent.trim() ?? "";
    const limit = () => {
        const value = resolveValue(cap);
        return value === null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
    };
    const line = {
        kind: "number",
        title: () => text("bonus") || text("name"),
        sub: () => (text("bonus") ? text("name") : ""),
        now: () => Number(valueState.val),
        cap: limit,
        write: async (value) => {
            const next = normalize(String(value));
            if (next === null) throw new Error("That isn't a number.");
            const saved = await write(next);
            if (!saved?.cancelled) valueState.val = saved;
        },
    };
    line.extras = toNodes(
        renderExtraActions?.({
            status: van.state(null),
            run: async (task) => {
                await task();
                return { ok: true };
            },
            applyValue: (value) => set([line], value),
        }),
    );
    const row = valueRow(lineTarget(line), { edit });
    whenChanged(row.update);
    addLine(row.el, line);
    return row.el;
};
