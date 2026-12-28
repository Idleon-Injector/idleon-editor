// Phone version: a value goes into the draft at once; what is said and taken back, the bar and the rows do.
import van from "../../../vendor/van-1.6.0.js";
import { track } from "../../../../store.js";

export const saveFailureReason = (error) => {
    const message = String(error?.message ?? error ?? "");
    return /^Write mismatch/.test(message) ? "The save kept its value." : message || "Couldn't change it.";
};
export const SaveState = () => null;
export const saveStateClass = () => "";
export const rowSaving = () => false;

export const useAutoSave = ({ prepare, capture = null, revert = null }) => {
    const save = () =>
        track(
            (async () => {
                try {
                    const plan = prepare(capture?.());
                    if (plan && !plan.unchanged) await plan.write();
                } catch (error) {
                    revert?.();
                    throw new Error(saveFailureReason(error));
                }
            })(),
        );
    const run = async (task) => {
        const work = (async () => {
            try {
                const result = await task();
                return result?.cancelled ? { ok: false, cancelled: true, result } : { ok: true, result };
            } catch (error) {
                return { ok: false, error };
            }
        })();
        track(work.then((done) => {
            if (done.error) throw done.error;
        }));
        return work;
    };
    return {
        status: van.state(null),
        reason: van.state(""),
        save,
        run,
        cancel: () => revert?.(),
        handlers: { onkeydown: (event) => event.key === "Enter" && void save() },
        isBusy: () => false,
        undo: { offer: van.state(null), washed: van.state(false), refused: van.state(false), reason: van.state(""), run() {}, hold() {} },
    };
};
export const ANSWER_AFTER = 0;
export const SUCCESS_MS = 0;
export const ignoreHeldKey = (event) => event.key === "Enter" && event.repeat && event.preventDefault();
export const isMaybeSaved = () => false;
export const isMaybeUndone = () => false;
