// Phone version: the save is read when the site opens and again before saving, so pages have no Refresh.
import { h, icon, number } from "../../../../../pieces.js";
import { whenChanged } from "../../../../../store.js";

// A page may still hold on to its button, so there is one; it is never shown.
export const RefreshButton = () => h("button", { type: "button", hidden: true });

export const AmountLeft = ({ value, one = "point", many = "points" }) => {
    const el = h("span.left");
    whenChanged(() => {
        const left = Number(value() ?? 0);
        el.classList.toggle("is-wrong", left < 0);
        el.textContent = `${left < 0 ? "\u2212" : ""}${number(Math.abs(left))} ${Math.abs(left) === 1 ? one : many} left`;
    });
    return el;
};
export const WarningBanner = (...content) => h("p.warn", {}, icon("warning"), h("span", {}, content.map((part) => part?.textContent ?? part)));
