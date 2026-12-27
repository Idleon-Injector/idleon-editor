// Phone version: a page's list with its tabs, and the tray that holds the tools. The head stays while the rows run
// under it.
import van from "../../../vendor/van-1.6.0.js";
import { closeEditor } from "../../../../dock.js";
import { empty, h, ROWS, tabs as tabLine, tray } from "../../../../pieces.js";
import { changed, linesIn, whenChanged } from "../../../../store.js";
import { isSearching, shownBySearch } from "../../../menu/pageSearch.js";
import { lastRun, toNodes } from "./accountShared.js";
import { setAllButton, trayLabel } from "./BulkActionBar.js";
import { setAllLinesIn } from "./EditableNumberRow.js";

const rowsIn = (pane) => [...pane.querySelectorAll(ROWS)];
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
    const word = (n) => (setAll.word ?? ((count) => (count === 1 ? "line" : "lines")))(n, activeId.val);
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

/* `pane()` is what the tools act on; `lead` the ones the tray makes itself (a list's Set all). */
const traysOf = (pane, { tools, label, lead = [] }) => {
    const bar = tray([...lead, ...toNodes(tools)]);
    bar.el.trayLabel = label;
    let ran = lastRun.val;
    whenChanged(() => {
        const wrong = lastRun.val !== ran && lastRun.val?.reason;
        ran = wrong ? ran : lastRun.val;
        bar.update(wrong || label(), rowsIn(pane()).filter(shownBySearch).flatMap(linesIn), Boolean(wrong));
        // A tab with nothing to press has no tray.
        bar.el.hidden = ![...bar.el.querySelectorAll(".tools button, .tools label")].some((node) => !node.closest(".tools [hidden]"));
    });
    return bar.el;
};
const toolsTray = (pane, { tools, toolsLabel, toolsOn, setAll }, activeId) => {
    const all = setAll && setAllTools(setAll, pane, activeId);
    const own = h("div.tools__tab", {}, toNodes(tools?.(activeId, ask)));
    if (toolsOn) whenChanged(() => (own.hidden = !toolsOn(activeId.val)));
    const word = (n) => (setAll.word ?? ((count) => (count === 1 ? "line" : "lines")))(n, activeId.val);
    return traysOf(pane, {
        tools: own,
        label: () => toolsLabel?.(activeId) || (all ? trayLabel(all.count(), word) : ""),
        lead: all ? [all.el] : [],
    });
};
/** The tools beside a page's things (PressRest). They act on the tab that is open. */
export const ToolsTray = ({ activeId, toolsLabel, tools }) => {
    const page = () => node.closest(".page") ?? node;
    const none = h("div");
    const node = traysOf(() => [...page().querySelectorAll(".rows")].find((rows) => !rows.closest("[hidden]")) ?? page() ?? none, {
        tools: tools(activeId, ask),
        label: () => toolsLabel?.(activeId) ?? "",
    });
    return { node, asking: van.state(null), drop() {}, clear() {} };
};
const noMatch = (pane) => {
    const words = empty("Nothing here matches.");
    whenChanged(() => (words.hidden = !isSearching() || rowsIn(pane()).some(shownBySearch)));
    return words;
};
const panel = (head, ...rest) =>
    h("section.panel", {}, head.length ? h("div.head.tabbed-list__head", {}, h("div.head__in", {}, head)) : null, rest);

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
    toolsOn = null,
    setAll = null,
    onTab = null,
    className = "",
    activeId = van.state(allTabs[0].id),
}) => {
    const tabs = allTabs.filter((tab) => !LEFT_OUT.has(`${name}|${tab.id}`));
    const openTab = () => tabs.find((tab) => tab.id === activeId.val) ?? tabs[0];
    const panes = new Map(tabs.map((tab) => [tab.id, h("div.rows", { "data-tab": tab.id }, toNodes(tab.content))]));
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
    const bar = tabLine(tabs.map((tab) => tab.label), openTab().label, (label) => go(tabs.find((tab) => tab.label === label).id));
    bar.el.classList.add("tabbed-list__tabs"); // Sushi Station puts them beside its numbers
    for (const tab of tabs) panes.get(tab.id).openTab = () => bar.show(tab.label);
    // One tab left is no choice: no bar for it.
    const head = tabs.length > 1 ? [bar.el] : [];
    if (tools || setAll) head.push(toolsTray(pane, { tools, toolsLabel, toolsOn, setAll }, activeId));
    const el = panel(head, [...panes.values()], noMatch(pane));
    if (className) el.classList.add(...className.split(" "));
    let shown = openTab();
    whenChanged(() => {
        // The page can open a tab itself.
        if (openTab() !== shown) bar.show(openTab().label, true);
        shown = openTab();
        for (const tab of tabs) {
            panes.get(tab.id).hidden = tab !== shown;
            bar.count(tab.label, isSearching() ? ` ${matches(tab)}` : "");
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
