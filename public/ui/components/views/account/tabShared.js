// Phone version: a page's list with its tabs, and the tray that holds the tools. The head stays while the rows run
// under it.
import van from "../../../vendor/van-1.6.0.js";
import { closeEditor } from "../../../../dock.js";
import { empty, h, tabs as tabLine, tray } from "../../../../pieces.js";
import { changed, lineOf, whenChanged } from "../../../../store.js";
import { isSearching, shownBySearch } from "../../../menu/pageSearch.js";
import { lastRun, toNodes } from "./accountShared.js";

const rowsIn = (pane) => [...pane.querySelectorAll(".row")];
/* Nothing is saved yet, so a question before a change would only be in the way: Undo takes it back. */
const ask = ({ onConfirm }) => onConfirm();

const toolsTray = (pane, tools, toolsLabel, activeId) => {
    const nodes = toNodes(tools(activeId, ask)).flatMap((node) =>
        node.classList.contains("tabbed-list__tool-group") ? [...node.children] : node,
    );
    const bar = tray(nodes);
    bar.el.trayLabel = () => toolsLabel?.(activeId) ?? "";
    let ran = lastRun.val;
    whenChanged(() => {
        const rows = rowsIn(pane()).filter(shownBySearch).map(lineOf).filter(Boolean);
        const lines = rows.flatMap((line) => [line, ...(line.extras ?? []).map(lineOf).filter(Boolean)]);
        const wrong = lastRun.val !== ran && lastRun.val?.reason;
        ran = wrong ? ran : lastRun.val;
        bar.update(wrong || bar.el.trayLabel(), lines, Boolean(wrong));
    });
    return bar.el;
};
const noMatch = (pane) => {
    const words = empty("Nothing here matches.");
    whenChanged(() => (words.hidden = !isSearching() || rowsIn(pane()).some(shownBySearch)));
    return words;
};
const panel = (head, ...rest) =>
    h("section.panel", {}, head.length ? h("div.head", {}, h("div.head__in", {}, head)) : null, rest);

export const ListPanel = ({ body, tools = null, toolsLabel = null }) => {
    const rows = h("div.rows", {}, toNodes(body));
    const el = panel(tools ? [toolsTray(() => rows, tools, toolsLabel, van.state(""))] : [], rows);
    // Beside the page's main list: it steps aside while a search finds nothing in it.
    whenChanged(() => (el.hidden = isSearching() && !rowsIn(rows).some(shownBySearch)));
    return el;
};

export const TabbedList = ({ tabs, tools = null, toolsLabel = null, activeId = van.state(tabs[0].id) }) => {
    const tabOf = (label) => tabs.find((tab) => tab.label === label);
    const pane = () => tabs.find((tab) => tab.id === activeId.val).content;
    const bar = tabLine(
        tabs.map((tab) => tab.label),
        tabs.find((tab) => tab.id === activeId.val).label,
        (label) => {
            closeEditor();
            activeId.val = tabOf(label).id;
            changed();
            // From down the list, the new tab starts at its first row.
            if (el.getBoundingClientRect().top < 0) scrollTo(0, el.getBoundingClientRect().top + scrollY);
        },
    );
    for (const tab of tabs) {
        tab.content.classList.add("rows");
        tab.content.openTab = () => bar.show(tab.label);
    }
    const el = panel(
        [bar.el, tools && toolsTray(pane, tools, toolsLabel, activeId)].filter(Boolean),
        tabs.map((tab) => tab.content),
        noMatch(pane),
    );
    whenChanged(() => {
        for (const tab of tabs) {
            tab.content.hidden = tab.id !== activeId.val;
            bar.count(tab.label, isSearching() ? ` ${rowsIn(tab.content).filter(shownBySearch).length}` : "");
        }
    });
    return el;
};
