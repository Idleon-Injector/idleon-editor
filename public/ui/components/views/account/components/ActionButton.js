// Phone version: a page's own button. What it changed becomes one entry on the list of changes. One that is on or off
// (a doubler) is a switch.
import { tell } from "../../../../../dock.js";
import { tool } from "../../../../../pieces.js";
import { joinButton, openPage, press, whenChanged } from "../../../../../store.js";
import { resolveValue } from "../accountShared.js";
import { rowWords } from "./AccountRow.js";
import { StateSwitch } from "./StateSwitch.js";
import { untilDone } from "../../../../../store.js";

const click = (button) => ({ preventDefault() {}, stopPropagation() {}, currentTarget: button, target: button });

export const ActionButton = ({ label, onClick, variant = "", disabled = false, buttonProps = {} }) => {
    if ("aria-pressed" in buttonProps) {
        const word = resolveValue(label);
        const line = StateSwitch({
            checked: () => resolveValue(buttonProps["aria-pressed"]) === "true",
            words: [word === "2×" ? "Doubled" : word],
            name: resolveValue(buttonProps["aria-label"]) ?? word,
            disabled,
            buttonProps,
            onFlip: () => untilDone(() => onClick(click(line))),
        });
        return line;
    }
    const button = tool("", async () => {
        const tray = button.closest(".tray");
        const what = tray?.trayLabel().replace(/^(All )?[\d,]+ (matching )?/, "") ?? "";
        const many = what || "changes";
        const bulk = { id: `${openPage().id}|${button.textContent}|${many}`, one: many.replace(/s$/, ""), many };
        const row = rowWords(button);
        const other = { title: row.title || many, sub: button.textContent };
        tell(await press(button, { bulk, other }, button.task), button);
    });
    button.task = () => onClick(click(button));
    if (variant === "danger") button.classList.add("tool--quiet");
    const update = () => {
        button.textContent = resolveValue(label);
        button.disabled = Boolean(resolveValue(disabled));
        button.hidden = Boolean(resolveValue(buttonProps.hidden));
    };
    update();
    joinButton(button);
    whenChanged(update);
    return button;
};
