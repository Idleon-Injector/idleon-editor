// A number to change: − and + around the field, Max beside it, and for big numbers a press for the thousands behind the
// digits. The bar's editor has one, and each number of a pressed thing its own (PressPage.js).
import { copyChanges, now, putBack, set } from "./store.js";
import { h, icon, inFull, number, read } from "./pieces.js";
import { formatNumber, formattedStep, noCommas, parseNumber } from "./ui/utils/numberFormat.js";

/** While a pressed thing's side is built: what holds it. Its numbers and picks then stand in it, not in the bar. */
export const inside = { thing: undefined };

const mostOf = (line) => line.cap() ?? Infinity;
/* A big number is typed the game's way: the digits, then one press for the thousands behind them. */
const SUFFIXES = ["K", "M", "B", "T", "Q", "QQ"];

/* A page's own limit, where the game has no max ("max 300": more breaks the save), said as the page throws it. */
const isOver = (refused) => /^max \d/.test(refused ?? "");

/**
 * `target()` gives what it changes: { keys: lines, cap }, or undefined for nothing now; `bulk()` the one press many lines
 * go by; `say(wrong)` shows why a number was refused ("" once it isn't); `next()` runs on Enter.
 */
export function numberField({ target, bulk = () => undefined, say: tell, next = () => {} }) {
    const keys = () => target()?.keys ?? [];
    const least = () => Math.max(...keys().map((key) => key.min?.() ?? 0));
    let before;
    const input = h("input.field__input", { type: "text", inputmode: "numeric", enterkeyhint: "next", autocomplete: "off" });
    const cap = h("span.field__cap");
    const max = h("button.tool.tool--max", { type: "button", onclick: () => (say(), apply(target().cap)) }, "Max");
    const lower = stepButton("minus", -1);
    const raise = stepButton("plus", 1);
    const suffixes = h(
        "div.editor__suffixes",
        { role: "group", "aria-label": "Times" },
        SUFFIXES.map((suffix) =>
            h("button.tool", { type: "button", onmousedown: (event) => event.preventDefault(), onclick: () => ((input.value = `${parseFloat(noCommas(input.value)) || 1}${suffix}`), typed()) }, suffix),
        ),
    );
    const el = h(
        "div.number",
        {},
        h("div.dock__line.editor__number", {}, h("div.field", {}, lower, h("label.field__well", {}, input, cap), raise), max),
        suffixes,
    );

    const say = (wrong) => {
        tell(wrong);
        input.classList.toggle("is-wrong", Boolean(wrong));
    };
    /* While a typed number is on its way to the rows, the field keeps what was typed; after that too, until its value
       changes some other way: "1.1" on the way to 1.1M is 1 to a whole number. */
    let onItsWay = 0;
    let typedAs = {};
    async function apply(to, text, all = keys(), as = bulk()) {
        onItsWay += 1;
        const refused = await set(all, to, as);
        onItsWay -= 1;
        if (keys()[0] !== all[0]) return refused;
        typedAs = { text: text === undefined ? text : input.value, value: now(all[0]) };
        // Not about a number typed over since.
        if (refused && (text === undefined || input.value === text)) say(refused.replace(/^max (?=\d)/, "Max is "));
        update();
        return refused;
    }
    /* A refused number leaves nothing of the digits typed before it. */
    async function goBack(copies) {
        onItsWay += 1;
        await putBack(copies);
        onItsWay -= 1;
        if (keys()[0] !== copies[0][0]) return;
        typedAs = { text: input.value, value: now(copies[0][0]) };
        update();
    }

    /* One press is one step; holding runs, and runs faster. */
    function stepButton(name, by) {
        let timer;
        let ran = 0;
        const step = (size) => {
            const low = least();
            say();
            apply((line) => {
                const held = now(line) ?? 0;
                const one = line.big ? formattedStep(held) : 1;
                // A number the save holds past its max only comes down.
                return Math.max(low, Math.min(Math.max(mostOf(line), held), held + by * size * one));
            });
        };
        const stop = () => clearTimeout(timer);
        const button = h(
            "button.field__step",
            {
                type: "button",
                "aria-label": by < 0 ? "Lower by 1" : "Raise by 1",
                onpointerdown: () => {
                    ran = 0;
                    const run = () => {
                        if (!target()) return;
                        ran += 1;
                        step(ran > 40 ? 10 : ran > 15 ? 5 : 1);
                        timer = setTimeout(run, 70);
                    };
                    timer = setTimeout(run, 420);
                },
                onclick: () => ran || step(1),
                oncontextmenu: (event) => event.preventDefault(),
                onkeydown: () => (ran = 0),
            },
            icon(name),
        );
        for (const end of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(end, stop);
        return button;
    }

    const size = () => {
        const { length } = input.value || input.placeholder;
        input.style.width = `${Math.max(2, length) + 0.4}ch`;
        el.classList.toggle("is-long", length + cap.textContent.length > 9);
    };
    function show() {
        const look = read(keys());
        const { value } = look;
        const isPlain = Math.abs(value) < 1e15;
        // To read with commas and without a long tail; to type in as it is.
        const plain = document.activeElement === input ? String(value) : value == null ? "" : inFull(value, Math.abs(value) < 1e6 ? 3 : 0);
        input.value = !look.same || value === null ? "" : isPlain ? plain : formatNumber(value);
        input.placeholder = look.same ? "" : look.now;
        size();
    }
    let turn = 0;
    async function typed() {
        // Pressed for its thousands without being in the field.
        if (document.activeElement !== input) before = copyChanges(keys());
        // Also once the field is left or holds another target: what this typing changed is still its to put back.
        const [mine, from, all, as] = [(turn += 1), before, keys(), bulk()];
        const refuse = (words) => {
            say(words);
            return goBack(from);
        };
        const [{ big, float }] = all;
        const low = least();
        // Every field reads the game's short way ("1.2M", "8.44Q") and commas between the thousands. A comma that may be a
        // decimal one stays a decimal point where the number can have one, and is refused where it can't.
        const text = noCommas(input.value).replace(",", ".").replace(/[^\d.kmbtqe+-]/gi, "").toUpperCase().slice(0, 24);
        if (text !== input.value) input.value = text;
        size();
        // A letter alone ("K") isn't 0. Emptied, it keeps the number it had last, and stays empty to type in.
        if (/^[^\dA-Z]*$/.test(text)) {
            typedAs = { text, value: now(all[0]) };
            return say();
        }
        if (!/\d/.test(text)) return refuse("That isn't a number.");
        const value = parseNumber(text);
        if (value === null || !Number.isFinite(value)) return refuse("That isn't a number.");
        if (!big && !float && !Number.isInteger(value)) return refuse("Whole numbers only.");
        if (value < low) return refuse(`Lowest is ${number(low)}`);
        const most = Math.max(...all.map(mostOf));
        if (value > most) return refuse(`Max is ${number(most)}`);
        say();
        const own = input.value;
        const enter = () => apply((line) => Math.min(value, mostOf(line)), own, all, as);
        // Over a limit it is put back, then tried once more from where it was: a number the save holds above it may still
        // come down to one that is above it too.
        const refused = await enter();
        if (!refused || turn !== mine) return;
        // Of many, those the page takes keep it when another is refused for a reason of its own.
        if (!isOver(refused)) return all.length === 1 ? goBack(from) : undefined;
        await goBack(from);
        if (turn !== mine) return;
        const stays = isOver(await enter());
        if (turn !== mine) return;
        if (stays) await goBack(from);
        else if (input.value === own) say();
    }
    input.addEventListener("focus", () => {
        before = copyChanges(keys());
        show();
        input.select();
    });
    input.addEventListener("input", typed);
    input.addEventListener("blur", () => {
        if (!target()) return;
        say();
        show();
    });
    input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (next() === false) input.blur();
    });

    function update() {
        if (!target()) return;
        const { cap: most } = target();
        cap.textContent = most ? `/ ${number(most)}` : "";
        size();
        max.hidden = !most;
        suffixes.hidden = !keys()[0].big;
        input.inputMode = keys()[0].big || keys()[0].float ? "decimal" : "numeric";
        lower.disabled = keys().every((key) => now(key) <= least());
        raise.disabled = keys().every((key) => now(key) >= mostOf(key));
        max.disabled = raise.disabled;
        const typing = onItsWay > 0 || (document.activeElement === input && input.value === typedAs.text && now(keys()[0]) === typedAs.value);
        if (!typing && !input.classList.contains("is-wrong")) show();
    }
    return {
        el,
        input,
        update,
        /** It holds another target now. */
        open() {
            say();
            show();
            update();
            if (document.activeElement !== input) return;
            before = copyChanges(keys());
            input.select();
        },
    };
}
