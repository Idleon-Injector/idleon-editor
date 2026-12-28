// Phone version: what the chest and a character's inventory hold, as a list of names, with the bags and chests that give
// them their slots. The injector shows the slots as the game's pictures; here a slot that holds nothing isn't listed, and
// Add item takes the first free one.
import van from "../../../vendor/van-1.6.0.js";
import { tell } from "../../../../dock.js";
import { h, sheet } from "../../../../pieces.js";
import { joinButton, press as pressed, redrawSoon, untilDone, whenChanged } from "../../../../store.js";
import { definePage } from "../../../menu/menuModel.js";
import { executeCheatAction, putItem, readAddable, readComputed, readSlots, setAmount, takeItem } from "../../../services/api.js";
import { useAccountLoad } from "../../../components/views/account/accountLoadPolicy.js";
import { buildNodes, oneAtATime, resolveNumberInput } from "../../../components/views/account/accountShared.js";
import { EditableNumberRow } from "../../../components/views/account/EditableNumberRow.js";
import { ActionButton } from "../../../components/views/account/components/ActionButton.js";
import { PersistentAccountListPage } from "../../../components/views/account/components/PersistentAccountListPage.js";
import { PressGrid, PressHead, PressSide, PressSwitch, PressTile, usePress } from "../../../components/views/account/components/PressPage.js";
import { TabbedList } from "../../../components/views/account/tabShared.js";

const TABS = [
    { id: "chest", label: "Chest", kind: "chests" },
    { id: "inventory", label: "Inventory", kind: "bags" },
    { id: "bags", label: "Bags", kind: "bags" },
    { id: "chests", label: "Storage chests", kind: "chests" },
];
const count = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

const StoragePage = () => {
    const inTurn = oneAtATime();
    const { loading, error, run } = useAccountLoad({ label: "Storage", busy: inTurn.busy });
    const character = van.state("");
    const press = usePress({ whose: () => character.val });
    const openTab = van.state(TABS[0].id);
    const things = new Map(); // tile id -> what it shows
    const grids = Object.fromEntries(TABS.map(({ id }) => [id, PressGrid()]));
    const sizes = Object.fromEntries(TABS.map(({ id }) => [id, van.state(0)]));

    /** Shows a tab's things: those there already stay, what is gone goes. */
    const show = (tab, all, tileOf) => {
        const wanted = new Set(all.map(({ id }) => id));
        for (const [id, { tab: other, node }] of things)
            if (other === tab && !wanted.has(id)) {
                if (press.open.rawVal === id) press.close();
                node.remove();
                press.tiles.delete(id);
                things.delete(id);
            }
        for (const each of all) {
            if (!things.has(each.id)) {
                const thing = { ...each, tab, now: van.state(each.now) };
                [thing.node] = buildNodes(() => tileOf(thing));
                things.set(each.id, thing);
            }
            const thing = things.get(each.id);
            thing.now.val = each.now;
            grids[tab].append(thing.node);
        }
    };

    // ---- What the slots hold ----
    const readHolder = async ({ id: tab, kind }) => {
        const { size, items } = await readSlots(kind);
        sizes[tab].val = size;
        show(
            tab,
            items.map((held) => ({ ...held, kind, id: `${tab}:${held.slot}:${held.item}`, now: held.amount })),
            ({ id, name, item, slot, now }) =>
                PressTile({ press, id, name, picture: "", art: () => "", note: () => (now.val === 1 ? `Slot ${slot + 1}` : now.val.toLocaleString("en-US")), search: `${name} ${item}` }),
        );
    };
    const slotDetail = ({ name, kind, slot, most, now, tab }) =>
        h(
            "div.press-lines",
            // What tells it from another slot with the same item, on the list of changes.
            { "data-change-label": `${name} \u00b7 Slot ${slot + 1}` },
            PressHead({ art: null, name, lines: [`Slot ${slot + 1}`] }),
            most > 1 &&
                EditableNumberRow({
                    valueState: now,
                    normalize: (raw) => resolveNumberInput(raw, { min: 1, max: most, strict: true }),
                    write: async (value) => (await setAmount(kind, slot, value), value),
                    renderInfo: () => h("span.press-field__word", {}, "Amount"),
                    maxAction: { value: most },
                }),
            h(
                "div.press-buttons",
                {},
                ActionButton({
                    label: "Remove",
                    variant: "danger",
                    onClick: () => inTurn(async () => (await takeItem(kind, slot), await readHolder(TABS.find(({ id }) => id === tab)))),
                }),
            ),
        );

    // Add item: a sheet of every item; the picked one goes in the first free slot and opens for its amount.
    const AddItem = (tab) => {
        const button = h("button.tool", { type: "button" }, "Add item");
        const add = async (item, name) => {
            let slot;
            const task = () => inTurn(async () => ((slot = await putItem(tab.kind, item)), await readHolder(tab)));
            button.task = task;
            const refused = await pressed(button, { bulk: { id: `add|${tab.id}`, one: "item", many: "items" }, other: { title: name, sub: `Added to the ${tab.id}` } }, task);
            tell(refused, button);
            if (refused) return;
            press.open.val = `${tab.id}:${slot}:${item}`;
            redrawSoon();
        };
        button.addEventListener("click", async () => {
            const all = await readAddable();
            sheet("Add item", all.map(({ item, name, note }) => ({ label: name, note, pick: () => add(item, name) })), { search: true });
        });
        joinButton(button);
        whenChanged(() => (button.disabled = Boolean(error.val) || !sizes[tab.id].val));
        return button;
    };

    // ---- The bags and the storage chests ----
    const readUses = async () => {
        const status = await readComputed("storage", "status");
        character.val = status.character;
        for (const { id: tab, kind } of TABS.slice(2)) {
            sizes[tab].val = status[tab].size;
            show(
                tab,
                status[tab].items.map((entry) => ({ ...entry, kind, id: `${tab}:${entry.item}`, now: entry })),
                ({ id, name, item, now }) =>
                    PressTile({ press, id, name, picture: "", art: () => "", note: () => `+${count(now.val.slots, "slot")}`, search: `${name} ${item}`, bare: () => !now.val.used }),
            );
        }
    };
    const readAll = async () => {
        await readUses();
        for (const tab of TABS.slice(0, 2)) await readHolder(tab);
    };
    const command = (words) => inTurn(async () => (await executeCheatAction(words), await readAll()));
    const useDetail = ({ name, item, kind, now }) =>
        h(
            "div.press-lines",
            {},
            PressHead({ art: null, name, lines: [() => `+${count(now.val.slots, "slot")}`, () => (kind === "bags" && !now.val.shared ? `Only for ${character.val}` : "For every character")] }),
            PressSwitch({
                label: "Used",
                thing: name,
                note: () =>
                    now.val.stays ??
                    (!now.val.used ? "On gives the slots, without the item." : kind === "bags" ? "Off moves its items to free slots or the chest." : "Off moves its items to free slots."),
                checked: () => now.val.used,
                disabled: () => Boolean(now.val.stays),
                onFlip: (on) => command(`${kind} ${on ? "on" : "off"} ${item}`),
            }),
        );

    const list = TabbedList({
        name: "Storage",
        activeId: openTab,
        onTab: () => press.close(),
        toolsLabel: (activeId) => {
            const tab = activeId.val;
            const all = [...things.values()].filter((thing) => thing.tab === tab);
            if (tab === "chest" || tab === "inventory") return `${all.length} of ${count(sizes[tab].val, "slot")} full`;
            return `${all.filter(({ now }) => now.val.used).length} of ${all.length} used, ${count(sizes[tab].val, "slot")}`;
        },
        tools: () =>
            TABS.map((tab, i) => {
                const own = i < 2 ? AddItem(tab) : ActionButton({ label: "Use all", onClick: () => untilDone(() => command(`${tab.kind} all`)) });
                const place = h("div.tools__tab", {}, own);
                whenChanged(() => (place.hidden = openTab.val !== tab.id));
                return place;
            }),
        tabs: TABS.map(({ id, label }) => ({ id, label, content: grids[id] })),
    });
    const side = PressSide({
        press,
        list,
        name: "Storage",
        rest: h("div"),
        detail: (id) => (things.get(id).tab in { chest: 1, inventory: 1 } ? slotDetail(things.get(id)) : useDetail(things.get(id))),
    });
    const load = () => run(() => inTurn(readAll));
    load();
    return PersistentAccountListPage({ title: "Storage", state: { loading, error }, body: h("div.press-page", {}, list, side) });
};

export default definePage({
    id: "account.storage-tabs",
    system: "Storage",
    keywords: ["Add items", "Give items", "Remove items", "Items", "Bags & Chests", "Slots"],
    tabs: TABS.map(({ id, label }) => ({ id, label })),
    component: StoragePage,
});
