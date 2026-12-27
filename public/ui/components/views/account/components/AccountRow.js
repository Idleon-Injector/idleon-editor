// Phone version: a row with its names and whatever it holds: a switch, a pick, a button, or several numbers, which then
// get a line of their own under the names. Its last place holds Undo once something in it changed.
import van from "../../../../vendor/van-1.6.0.js";
import { boughtPack } from "../../../../../draft.js";
import { inside } from "../../../../../field.js";
import { h, icon } from "../../../../../pieces.js";
import { isChanged, linesIn, lineOf, takeBack, whenChanged } from "../../../../../store.js";
import { joinClasses, resolveValue, toNodes } from "../accountShared.js";

const { div, span } = van.tags;
export { RowTitles } from "./AccountRow.injector.js";

/** The names a row shows: what it does or is, and the quieter one under it. */
export function rowWords(node) {
    // Of a pressed thing (PressPage.js): the thing, and which of its values this is.
    const one = node.closest?.(".press-side__one");
    if (one) {
        const own = node.closest(".press-number, .press-line-of, .press-pick, .press-steps");
        const word = own?.querySelector(".press-field__word, .press-switch__word, .press-values__label, .account-row__name:not(.press-head__name)");
        const said = own?.closest("[data-change-label]")?.dataset.changeLabel?.split(" \u00b7 ").slice(1).join(", ");
        return { title: one.thingName?.() ?? "", sub: said || word?.textContent.trim() || "" };
    }
    const info = node.closest?.(".row")?.querySelector(".row__names");
    const text = (name) => info?.querySelector(`.account-row__${name}`)?.textContent.trim() ?? "";
    const title = text("bonus") || text("name") || info?.textContent.trim() || "";
    return { title, sub: text("bonus") ? text("name") : text("sub-label") };
}

export const AccountRow = ({ info, badge = null, controls = null, rowClass = "", badgeClass = "", controlsClass = "", rowProps = {} }) => {
    // A pressed thing has one Undo for all of it, at its top.
    if (inside.thing)
        return div(
            { ...rowProps, class: () => joinClasses("press-line-of", resolveValue(rowClass)) },
            div({ class: "press-line-of__info" }, ...toNodes(info)),
            ...(badge !== null ? toNodes(badge) : []),
            controls === null ? null : div({ class: "press-line-of__controls" }, ...toNodes(controls)),
        );
    const undo = h("button.row__act.row__act--undo", { type: "button", "aria-label": "Undo" }, icon("undo"));
    undo.addEventListener("click", () => takeBack(linesIn(row)));
    const held = controls === null ? [] : toNodes(controls);
    const row = div(
        { ...rowProps, class: () => joinClasses("row row--own", resolveValue(rowClass)) },
        // A pack the game's server marked as really bought says so under its name (Bundles' rows carry their code). It
        // switches like any other.
        span({ class: "row__names" }, ...toNodes(info), boughtPack(rowProps["data-code"]) ? span({ class: "row__sub" }, "Bought") : null),
        badge !== null ? span({ class: () => joinClasses("row__badge", resolveValue(badgeClass)) }, ...toNodes(badge)) : null,
        held.length ? div({ class: () => joinClasses("row__controls", resolveValue(controlsClass)) }, ...held) : null,
        undo,
    );
    // Two numbers or more don't fit beside a name.
    const cells = [...row.querySelectorAll(".cell, .pick")].length;
    if (cells > 1) row.classList.add("row--cells");
    whenChanged(() => {
        const lines = linesIn(row);
        const isOther = lines.some(isChanged);
        row.classList.toggle("is-changed", isOther);
        undo.hidden = !lines.length;
        undo.disabled = !isOther;
    });
    return row;
};
export { lineOf };
