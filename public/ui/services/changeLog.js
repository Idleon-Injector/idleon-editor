// Phone version: the editor's list of changes keeps track of what was changed, so this only says when writing is done.
import { track } from "../../store.js";

export const withAction = (_, task) => {
    const work = task({ anchor: null });
    track(work);
    return work;
};
export const captureGesture = () => (task) => task();
export const startChange = async (paths) => ({ entries: paths.map((path) => ({ path })) });
export const finishChange = async () => {};
