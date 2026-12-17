// Phone version: the editor draws the page's top; what is left is the body, or why it couldn't be read.
import { empty, h } from "../../../../../pieces.js";
import { whenChanged } from "../../../../../store.js";

export const PersistentAccountListPage = ({ state, body }) => {
    const wrong = empty("");
    whenChanged(() => {
        wrong.textContent = state.error.val ?? "";
        wrong.hidden = !state.error.val;
        body.hidden = Boolean(state.error.val);
    });
    return h("div.page", {}, wrong, body);
};
