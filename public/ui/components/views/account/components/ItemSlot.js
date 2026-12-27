// Phone version: a slot as words: what is in it, and how many. One that isn't the player's yet is left out by its page's
// style (style.css, .item-slot).
import van from "../../../../vendor/van-1.6.0.js";
import { joinClasses } from "../accountShared.js";
export { ItemPicture, ListPicture, scrollerOf, widthOf } from "./ItemSlot.injector.js";

const { button, span } = van.tags;
const WORDS = { open: "Empty", locked: "Locked", closed: "Not yours yet" };

export const ItemSlot = ({ item, name, amount = () => "", state = () => "open", selected = () => false, props = {} }) =>
    button(
        {
            type: "button",
            ...props,
            class: () => joinClasses("press-tile item-slot", !item() && "is-bare", selected() && "is-open", state() !== "open" && `is-${state()}`),
        },
        span({ class: "press-tile__name" }, () => (item() ? name() : WORDS[state()])),
        span({ class: "press-tile__note", hidden: () => !item() || !amount() }, amount),
    );
