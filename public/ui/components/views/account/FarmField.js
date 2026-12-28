// Phone version: the farm's plots and Land Rank as two lists of names. The injector draws the field with the game's plants;
// what a change makes of a plot is its own farmBeds.js here too.
import van from "../../../vendor/van-1.6.0.js";
import { gga, readCList, readComputed, readComputedMany } from "../../../services/api.js";
import { toIndexedArray } from "../../../utils/index.js";
import { formatNumber } from "../../../utils/numberFormat.js";
import { bonusText, normalCase, oneAtATime, resolveNumberInput, toInt, toNum, useWriteStatus, writeManyVerified, writeVerified } from "./accountShared.js";
import { ActionButton } from "./components/ActionButton.js";
import { PickInPlace } from "./components/PickInPlace.js";
import { ACCOUNT, PressChoices, PressGrid, PressHead, PressSide, PressSwitch, PressTile, usePress } from "./components/PressPage.js";
import { PressAmount, PressField, PressLevel, PressPart, PressRest, SetAllLevels } from "./components/PressParts.js";
import { StepPicker } from "./components/StepPicker.js";
import { cleared, MOST_TIMES, needsOf, overOf, PLOT_COUNT, readBed, RIPE, timesOf, withCrop, withKeep, withOver, withStage, writesOf } from "./farmBeds.js";
import { cropsOf, readSeeds } from "./farmCrops.js";

const { div, span } = van.tags;
const LEVELS = "FarmRank[2]";
export const UPGRADE_COUNT = 20;
const STEPS = ["Just planted", "20% grown", "40% grown", "60% grown", "80% grown", "Ready to harvest"];
const range = (length) => Array.from({ length }, (_, i) => i);

export const FarmField = () => {
    const inTurn = oneAtATime();
    const press = usePress({ whose: ACCOUNT });
    const farm = { seeds: [], needOf: () => 0 };
    const crops = van.state([]);
    const beds = range(PLOT_COUNT).map(() => van.state(null));
    const times = beds.map((bed) => van.derive(() => timesOf(bed.val?.over ?? 0)));
    const ranks = beds.map(() => van.state(0));
    const exps = beds.map(() => van.state(0));
    const upgrades = van.state([]);
    const levels = range(UPGRADE_COUNT).map(() => van.state(0));

    const cropOf = (id) => crops.val.find((crop) => crop.id === id);
    const isBare = (p) => !beds[p].val || beds[p].val.crop === null;
    const cropName = (p) => (!beds[p].val ? "Not yours yet" : isBare(p) ? "Nothing planted" : cropOf(beds[p].val.crop)?.name);
    const grown = (p) => {
        const { stage, part } = beds[p].val;
        return stage === RIPE ? "ready" : `${Math.floor(part * 100)}%`;
    };

    // ---- Reading and changing the plots ----
    const readPlots = async () => {
        const [rawPlots, mega, rate, reqs] = await Promise.all([
            gga("FarmPlot"),
            gga("Research[10]"),
            readComputed("farming", "GrowthRate", [0, 0]),
            readComputedMany("farming", "GrowthReq", beds.map((_, p) => [p, 0])),
        ]);
        const plots = toIndexedArray(rawPlots ?? []);
        const megas = toIndexedArray(mega ?? []);
        farm.needOf = needsOf(plots, reqs.map((req) => (req.ok ? Number(req.value) : NaN)), Math.max(1, toNum(rate, 1)));
        beds.forEach((bed, p) => (bed.val = readBed(plots[p], { ...farm, mega: megas[p] })));
    };
    const change = (list, plan) =>
        inTurn(async () => {
            await readPlots();
            const writes = [];
            for (const p of list) {
                const bed = beds[p].val;
                if (!bed) throw new Error("Not your plot yet.");
                const next = await plan(bed, p);
                if (next) writes.push(...writesOf(p, bed, next));
            }
            if (!writes.length) return;
            await writeManyVerified(writes);
            await readPlots();
        });
    const vineOf = (p) => readComputed("farming", "CropsOnVine", [p, 0]).then((n) => toInt(n, { min: 1 }));
    const setStage = (p, stage) =>
        change([p], async (bed) => (bed.crop === null || bed.stage === stage ? null : withStage(bed, stage, { vine: await vineOf(p) })));

    // ---- A pressed plot or upgrade ----
    const plotDetail = (p) => {
        const called = `Plot ${p + 1}`;
        const own = (...parts) => div({ class: "press-lines", hidden: () => !beds[p].val }, ...parts);
        return div(
            { class: "press-lines" },
            PressHead({ art: null, name: called, lines: [() => cropName(p)] }),
            own(
                div(
                    { class: "press-pick", "data-change-label": `${called} · Crop` },
                    span({ class: "press-field__word" }, "Crop"),
                    PickInPlace({
                        name: "Crop",
                        search: true,
                        label: () => cropName(p),
                        options: () => crops.val.map(({ id, name }) => ({ id, label: name })),
                        picked: () => beds[p].val?.crop ?? null,
                        onPick: (id) => change([p], (bed) => withCrop(bed, cropOf(id), farm)),
                    }).opener,
                ),
                div(
                    { class: "press-pick", "data-change-label": `${called} · Growth` },
                    span({ class: "press-field__word" }, "Growth"),
                    StepPicker({
                        name: "Growth",
                        steps: STEPS.map((label, value) => ({ value, label })),
                        picked: () => (isBare(p) ? null : beds[p].val.stage),
                        onPick: (stage) => setStage(p, stage),
                        disabled: () => isBare(p),
                    }),
                ),
                PressAmount({
                    thing: called,
                    label: "Overgrowth",
                    valueState: times[p],
                    // Every one doubles the crops, so a number in between goes to the nearest double.
                    normalize: (raw) => timesOf(overOf(resolveNumberInput(raw, { formatted: true, min: 1, max: MOST_TIMES, strict: true }))),
                    write: async (next) => {
                        if (beds[p].val?.stage !== RIPE) throw new Error("Not ripe yet.");
                        await change([p], () => withOver(overOf(next)));
                        return next;
                    },
                }),
            ),
            PressField({ thing: called, label: "Rank", valueState: ranks[p], writePath: `FarmRank[0][${p}]`, max: null }),
            PressAmount({ thing: called, label: "Rank EXP", float: true, valueState: exps[p], write: (next) => writeVerified(`FarmRank[1][${p}]`, next) }),
            own(
                PressSwitch({ label: "Keep this crop", thing: called, checked: () => Boolean(beds[p].val?.keep), disabled: () => isBare(p), onFlip: (on) => change([p], () => withKeep(on)) }),
                div({ class: "press-buttons" }, ActionButton({ label: "Clear", variant: "danger", disabled: () => isBare(p), onClick: () => change([p], () => cleared()) })),
            ),
        );
    };
    const upgradeDetail = (n) => {
        const { name, bonus, max } = upgrades.val[n];
        return PressLevel({ art: null, name, lines: [bonus], valueState: levels[n], writePath: `${LEVELS}[${n}]`, max, integerMode: "round" });
    };

    // ---- The two lists ----
    const plots = PressGrid();
    const ranked = PressGrid();
    const content = div(plots, PressPart({ title: "Land Rank" }, ranked));
    const tileOf = (p) =>
        PressTile({
            press,
            id: `plot:${p}`,
            name: () => (isBare(p) ? `Plot ${p + 1}` : cropName(p)),
            picture: "",
            art: () => "",
            note: () => (isBare(p) ? cropName(p) : `Plot ${p + 1}, ${grown(p)}${times[p].val > 1 ? `, x${formatNumber(times[p].val)}` : ""}`),
            search: () => `Plot ${p + 1}`,
            bare: () => isBare(p),
        });
    const upgradeTile = ({ n, name, bonus, max }) =>
        PressTile({
            press,
            id: `up:${n}`,
            name,
            picture: "",
            art: () => "",
            note: () => (max === null ? `Lv ${levels[n].val}` : `${levels[n].val} / ${max}`),
            search: `Land Rank ${bonus}`,
            bare: () => !levels[n].val,
        });
    const readUpgrades = async () => {
        if (upgrades.val.length) return;
        const [names, bonuses, max] = await Promise.all([readCList("NinjaInfo[34]"), readCList("NinjaInfo[35]"), readComputed("farming", "LandRank5thColumnMaxLV", [0, 0])]);
        // Five columns wide; only the fifth has a max level.
        upgrades.val = range(UPGRADE_COUNT).map((n) => ({ n, name: normalCase(names[n] ?? `Upgrade ${n + 1}`), bonus: bonusText(bonuses[n]), max: n % 5 === 4 ? toInt(max, { min: 0 }) : null }));
        plots.append(...beds.map((_, p) => tileOf(p)));
        ranked.append(...upgrades.val.map(upgradeTile));
    };
    const side = PressSide({
        press,
        list: content,
        name: "Plot",
        rest: div(),
        on: () => press.open.val !== null, // under it stands the page's own side, with the tools for all
        detail: (id) => (id.startsWith("plot") ? plotDetail : upgradeDetail)(Number(id.split(":")[1])),
    });
    side.classList.add("press-side--own");
    content.append(side);

    // ---- All of them at once ----
    const ALL = [
        { id: "rank", label: "Plots", states: ranks, word: (n) => (n === 1 ? "plot rank" : "plot ranks") },
        { id: "level", label: "Land Rank", states: levels, word: (n) => (n === 1 ? "upgrade" : "upgrades") },
    ];
    const picked = van.state(ALL[0]);
    const lines = () => picked.val.states.map((valueState) => ({ valueState }));
    const growing = () => range(PLOT_COUNT).filter((p) => !isBare(p) && beds[p].val.stage !== RIPE);
    const ripening = useWriteStatus();
    const rest = ({ press: page, activeId, hidden }) =>
        PressRest({
            press: page,
            activeId,
            hidden,
            drawn: [],
            things: lines,
            word: (n) => picked.val.word(n),
            tools: (ask) => [
                PressChoices({ name: "Change all of", options: ALL.map((each) => ({ id: each, label: each.label, art: null })), picked: () => picked.val, onPick: (each) => (picked.val = each) }),
                SetAllLevels({ press: page, ask, lines, word: (n) => picked.val.word(n) }),
                ActionButton({
                    label: "Grow all",
                    disabled: () => !growing().length,
                    onClick: () =>
                        ripening.run(async () => {
                            const vines = new Map(await Promise.all(growing().map(async (p) => [p, await vineOf(p)])));
                            await change([...vines.keys()], (bed, p) => withStage(bed, RIPE, { vine: vines.get(p) }));
                        }),
                }),
            ],
        });
    return {
        content,
        busy: inTurn.busy,
        rest,
        load: () =>
            inTurn(async () => {
                farm.seeds = await readSeeds();
                crops.val = cropsOf(farm.seeds);
                const farmRank = toIndexedArray((await gga("FarmRank")) ?? []).map((raw) => toIndexedArray(raw ?? []));
                ranks.forEach((state, p) => (state.val = toInt(farmRank[0]?.[p], { min: 0 })));
                exps.forEach((state, p) => (state.val = toNum(farmRank[1]?.[p], 0)));
                levels.forEach((state, n) => (state.val = toInt(farmRank[2]?.[n], { min: 0 })));
                await readPlots();
                await readUpgrades();
            }),
    };
};
