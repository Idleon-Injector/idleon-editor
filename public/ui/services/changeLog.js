// Phone version: the editor's list of changes keeps track of what was changed, so this only says when writing is done,
// and why it failed.
import van from "../vendor/van-1.6.0.js";
import { track } from "../../store.js";

export const withAction = (_, task) => {
    const work = task({ anchor: null, landed: 0, entries: 0 });
    if (typeof work?.then === "function")
        track(
            work.then((done) => {
                if (done?.ok === false && done.error) throw done.error;
            }),
        );
    return work;
};
export const captureGesture = () => (task) => task();
export const startChange = async (paths) => ({ entries: paths.map((path) => ({ path })) });
export const finishChange = async () => {};
export const currentPlace = () => null;
export const reloadPlace = van.state(null);
export const keepUnsure = () => {};
export const placeMadeOn = () => null;
export const labelOf = (button) => button?.textContent ?? "";
