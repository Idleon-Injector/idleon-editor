// Phone version: what a control says goes under the row's name in the bar.
import van from "../vendor/van-1.6.0.js";
import { tell } from "../../dock.js";

export const plainReason = (message) => String(message || "It didn't work.");
export const replay = () => {};
export const announce = () => {};
export const mountAnnouncer = () => {};
export const disarm = () => {};
/* Nothing is saved yet, so nothing is asked twice: Undo takes it back. */
export const clickAgain = () => true;
export const askAtField = () => () => true;
export const useSaid = () => {
    const said = van.state(null);
    return { said, say: (kind, text) => tell(kind === "done" ? "" : text), clear: () => (said.val = null) };
};
export const Said = () => null;
