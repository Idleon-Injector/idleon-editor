// Phone version: the editor draws the page's top; what is left is what is still to spend, and the body, or why it
// couldn't be read.
import { NOT_YET, readGap } from "../../../../../draft.js";
import { empty, h } from "../../../../../pieces.js";
import { redrawSoon, whenChanged } from "../../../../../store.js";
import { toNodes } from "../accountShared.js";

// A system's parts (Cooking's Tables, Meals...) are the editor's own nav on the page top, so the page's isn't shown.
export const PersistentAccountListPage = ({ state, body, total = null, topNotices = null, toolbar = null }) => {
    const wrong = empty("");
    const top = [total, topNotices, toolbar].flatMap(toNodes).filter(Boolean);
    const rest = h("div", {}, top.length ? h("div.page__top", {}, top) : null, toNodes(body));
    let why;
    whenChanged(() => {
        // A page's own words for a value it couldn't read ask for the running game.
        if (state.error.val !== why) ((why = state.error.val), (wrong.textContent = why ? (readGap() ? NOT_YET : why) : ""));
        wrong.hidden = !state.error.val;
        rest.hidden = Boolean(state.error.val);
    });
    // A press can change what the page looks at without changing the save (which world, what Set all is for).
    return h("div.page", { onclick: redrawSoon }, wrong, rest);
};
