// Phone version: a page's list with its tabs, and the tray that holds the tools. The head stays while the rows run
// under it.
import van from "../../../vendor/van-1.6.0.js";
import { closeEditor } from "../../../../dock.js";
import { empty, h, opener, sheet, tabs as tabLine, tray } from "../../../../pieces.js";
import { changed, linesIn, whenChanged } from "../../../../store.js";
import { isSearching, shownBySearch } from "../../../menu/pageSearch.js";
import { lastRun, toNodes } from "./accountShared.js";
import { setAllButton, trayLabel } from "./BulkActionBar.js";
import { setAllLinesIn } from "./EditableNumberRow.js";

const rowsIn = (pane) => [...pane.querySelectorAll(".row")];
const rowOf = (line) => line.node.closest(".row") ?? line.node;
/* Nothing is saved yet, so a question before a change would only be in the way: Undo takes it back. */
const ask = ({ onConfirm }) => onConfirm();

export const loadParts = async (parts) => {
    for (const part of parts.values()) await part.load();
};
export const toolsPerTab = (byTab) => (activeId, askFirst) =>
    Object.entries(byTab).flatMap(([id, tools]) =>
        toNodes(tools(askFirst)).map((node) => {
            const el = h("div.tools__tab", {}, node);
            whenChanged(() => (el.hidden = activeId.val !== id));
            return el;
        }),
    );

/* A list's Set all: where it has two lines or more and one without a max, or one for each of its equal columns. */
const setAllTools = (setAll, pane, activeId) => {
    const columnsOf = () => (typeof setAll.columns === "function" ? setAll.columns(activeId.val) : setAll.columns) ?? null;
    const word = (n) => setAll.word(n, activeId.val);
    const shown = () => setAllLinesIn(pane()).filter((line) => shownBySearch(rowOf(line)));
    const columnTool = (column) =>
        setAllButton({
            label: `All ${column.label}`,
            word,
            linesNow: () => {
                setAll.column.val = column.value;
                return shown();
            },
        });
    const holder = h("div.tools__tab");
    let made;
    whenChanged(() => {
        const columns = columnsOf();
        const named = columns ? columns.map((column) => column.label).join("|") : "";
        if (made !== named) {
            made = named;
            holder.replaceChildren(...(columns ? columns.map(columnTool) : [setAllButton({ word, linesNow: shown })]));
        }
        const lines = shown();
        holder.hidden = lines.length < 2 || (!columns && !lines.some((line) => line.cap() === null));
    });
    return { el: holder, count: () => shown().length };
};

const toolsTray = (pane, { tools, toolsLabel, setAll }, activeId) => {
    const all = setAll && setAllTools(setAll, pane, activeId);
    const bar = tray([...(all ? [all.el] : []), ...toNodes(tools?.(activeId, ask))]);
    bar.el.trayLabel = () =>
        toolsLabel?.(activeId) || (all ? trayLabel(all.count(), (n) => setAll.word(n, activeId.val)) : "");
    let ran = lastRun.val;
    whenChanged(() => {
        const wrong = lastRun.val !== ran && lastRun.val?.reason;
        ran = wrong ? ran : lastRun.val;
        bar.update(wrong || bar.el.trayLabel(), rowsIn(pane()).filter(shownBySearch).flatMap(linesIn), Boolean(wrong));
        // A tab with nothing to press has no tray.
        bar.el.hidden = ![...bar.el.querySelectorAll(".tools button, .tools label")].some((node) => !node.closest(".tools [hidden]"));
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

export const ListPanel = ({ body = null, tools = null, toolsLabel = null, setAll = null, empty: nothing = null, className = "" }) => {
    const rows = h("div.rows", {}, toNodes(body));
    const hasTools = Boolean(tools || setAll);
    const el = panel(hasTools ? [toolsTray(() => rows, { tools, toolsLabel, setAll }, van.state(""))] : [], rows);
    if (className) el.classList.add(...className.split(" "));
    const words = empty("");
    el.append(words);
    whenChanged(() => {
        const none = nothing?.();
        words.textContent = none ?? "";
        words.hidden = !none;
        rows.hidden = Boolean(none) || !body;
        // Beside the page's main list: it steps aside while a search finds nothing in it.
        el.hidden = isSearching() && !rowsIn(rows).some(shownBySearch);
    });
    return el;
};

// Tabs the editor leaves out for now: the old cog board, which is being remade (Lumi, 2026-12-18).
const LEFT_OUT = new Set(["Workbench|cogs"]);
export const TabbedList = ({
    name = "",
    tabs: allTabs,
    tools = null,
    toolsLabel = null,
    setAll = null,
    onTab = null,
    pick = null,
    activeId = van.state(allTabs[0].id),
}) => {
    const tabs = allTabs.filter((tab) => !LEFT_OUT.has(`${name}|${tab.id}`));
    const openTab = () => tabs.find((tab) => tab.id === activeId.val) ?? tabs[0];
    const panes = new Map(tabs.map((tab) => [tab.id, h("div.rows", {}, toNodes(tab.content))]));
    const pane = () => panes.get(openTab().id);
    const matches = (tab) => rowsIn(panes.get(tab.id)).filter(shownBySearch).length;
    const go = (id) => {
        if (id === activeId.val) return;
        closeEditor();
        activeId.val = id;
        onTab?.(id);
        changed();
        // From down the list, the new tab starts at its first row.
        if (el.getBoundingClientRect().top < 0) document.body.scrollTo(0, el.getBoundingClientRect().top + document.body.scrollTop);
    };
    // More parts than fit beside each other open as a list.
    const asList = Boolean(pick) || tabs.length > 4 || tabs.map((tab) => tab.label).join("").length > 34;
    const entries = () =>
        tabs.map((tab) => ({
            label: tab.label,
            side: isSearching() ? `${matches(tab)} matching` : "",
            picked: tab === openTab(),
            pick: () => go(tab.id),
        }));
    const bar = asList
        ? opener(() => sheet(pick ?? "Show", entries()))
        : tabLine(
              tabs.map((tab) => tab.label),
              openTab().label,
              (label) => go(tabs.find((tab) => tab.label === label).id),
          );
    for (const tab of tabs) panes.get(tab.id).openTab = () => (asList ? go(tab.id) : bar.show(tab.label));
    // One tab left is no choice: no bar for it.
    const head = tabs.length > 1 ? [asList ? h("div.who", {}, bar.el) : bar.el] : [];
    if (tools || setAll) head.push(toolsTray(pane, { tools, toolsLabel, setAll }, activeId));
    const el = panel(head, [...panes.values()], noMatch(pane));
    whenChanged(() => {
        const at = `${tabs.indexOf(openTab()) + 1} of ${tabs.length}`;
        if (asList) bar.say(openTab().label, isSearching() ? `${matches(openTab())} matching` : at);
        for (const tab of tabs) {
            panes.get(tab.id).hidden = tab !== openTab();
            if (!asList) bar.count(tab.label, isSearching() ? ` ${matches(tab)}` : "");
        }
    });
    return el;
};

/* Parts of a page that show one at a time. */
const panesOf = ({ tabs, activeId, renderContent }) =>
    tabs.map((tab, i) => {
        const el = h("div", {}, toNodes(renderContent?.(tab, i)));
        whenChanged(() => (el.hidden = activeId.val !== tab.id));
        return el;
    });
export const renderLazyPanes = panesOf;
export const renderPersistentPagePanes = panesOf;
