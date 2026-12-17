// Phone version: Set all opens the bar under the thumb on every line it acts on. It asks nothing first: nothing is
// saved yet, and Undo sits right beside it.
import { edit } from "../../../../dock.js";
import { number, tool } from "../../../../pieces.js";
import { lineOf } from "../../../../store.js";
import { isSearching } from "../../../menu/pageSearch.js";

export const trayLabel = (n, word) => (isSearching() ? `${n} matching ${word(n)}` : `All ${n} ${word(n)}`);

export const SetAllTool = ({ lines, word }) => {
    const button = tool("Set all", () => {
        const keys = lines()
            .map((line) => lineOf(line.row))
            .filter(Boolean);
        if (!keys.length) return;
        edit(
            {
                keys,
                title: `${number(keys.length)} ${word(keys.length)}`,
                sub: "One number for all",
                bulk: { id: `${keys[0].page}|Set all|${word(2)}`, one: word(1), many: word(2) },
            },
            button,
        );
    });
    return button;
};
