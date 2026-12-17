// Phone version: the store runs a page's load, first on the save as it is, then with the changes on top.
import van from "../../../vendor/van-1.6.0.js";
import { joinLoad } from "../../../../store.js";

export const useAccountLoad = () => {
    const loading = van.state(true);
    const error = van.state(null);
    let task;
    let running = Promise.resolve();
    const run = (next) => {
        task = next;
        loading.val = true;
        running = (async () => {
            try {
                await task();
                error.val = null;
            } catch (failed) {
                console.error(failed);
                error.val = failed.message;
            }
            loading.val = false;
        })();
        return running;
    };
    joinLoad({ first: () => running, again: () => run(task), error: () => error.val });
    return { loading, error, run, reload: () => run(task), pending: van.state(false) };
};
