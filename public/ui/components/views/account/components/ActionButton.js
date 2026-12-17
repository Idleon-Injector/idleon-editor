// Phone version: a page's own button. What it changed becomes one entry on the list of changes.
import { tool } from "../../../../../pieces.js";
import { openLines, press, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";

export const ActionButton = ({ label, onClick, variant = "", disabled = false }) => {
    const button = tool("", (event) => {
        const what = button.closest(".tray")?.trayLabel().replace(/^(All )?[\d,]+ (matching )?/, "") ?? "";
        const many = what || "changes";
        const bulk = { id: `${openLines()[0]?.page}|${button.textContent}|${many}`, one: many.replace(/s$/, ""), many };
        press(bulk, () => onClick(event));
    });
    if (variant === "danger") button.classList.add("tool--quiet");
    const update = () => {
        button.textContent = resolveValue(label);
        button.disabled = Boolean(resolveValue(disabled));
    };
    update();
    whenChanged(update);
    return button;
};
