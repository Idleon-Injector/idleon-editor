// Phone version: a slot as words: what is in it, and how many, or which slot it is and "Empty". One that isn't the player's yet is left out by its page's
// style (style.css, .item-slot).
import van from "../../../../vendor/van-1.6.0.js";
import { joinClasses, resolveValue } from "../accountShared.js";
export { ItemPicture, ListPicture, scrollerOf, widthOf } from "./ItemSlot.injector.js";

const { button, span } = van.tags;
const WORDS = { open: "Empty", locked: "Locked", closed: "Not yours yet" };

// Its place, as the page says it aloud: "Slot 3", "Sample 2".
const placeOf = (props) => String(resolveValue(props["aria-label"]) ?? "").split(", ").find((part) => /^(Slot|Sample|Print) \d+$/.test(part));

export const ItemSlot = ({ item, name, amount = () => "", state = () => "open", selected = () => false, props = {} }) =>
    button(
        {
            type: "button",
            ...props,
            class: () => joinClasses("press-tile item-slot", !item() && "is-bare", selected() && "is-open", state() !== "open" && `is-${state()}`),
        },
        span({ class: "press-tile__name" }, () => (item() ? name() : (placeOf(props) ?? WORDS[state()]))),
        span({ class: "press-tile__note", hidden: () => !(item() ? amount() : placeOf(props)) }, () => (item() ? amount() : WORDS[state()])),
    );
