import { pages, characters, stamps, statues, packs, gems } from '../data.js';
import { S, items, base, val, changed, count, set, takeBack, removed, restore, commitSave, reset, logIn } from './state.js';

const $ = id => document.getElementById(id);
const [pageEl, foot, sheet, root] = [$('page'), $('foot'), $('sheet'), document.documentElement];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// --- Small helpers -----------------------------------------------------------
function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = v;
        else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
    if (tag === 'button') el.type = 'button';
    el.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false));
    return el;
}
const ICONS = {
    back: 'M15 5l-7 7 7 7', find: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', x: 'M6 6l12 12M18 6L6 18',
    undo: 'M8 5L4 9l4 4M4.5 9H14a5.500 5.500 0 0 1 0 11H9', to: 'M4 12h15M13 6l6 6-6 6', down: 'M5 9l7 7 7-7', tick: 'M5 12.5l5 5L19.5 7', plus: 'M12 4v16M4 12h16', minus: 'M4 12h16',
    erase: 'M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5',
};
function svg(paths, size, box = '0 0 24 24') {
    const NS = 'http://www.w3.org/2000/svg', el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', box);
    if (size) { el.setAttribute('width', size); el.setAttribute('height', size); }
    el.setAttribute('aria-hidden', 'true');
    for (const d of [paths].flat()) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); el.append(p); }
    return el;
}
const icon = (name, size = 22) => svg(ICONS[name], size);
const head = (title, meta) => h('div', { class: 'head' }, h('h2', {}, title), meta);

// Every piece that shows state registers its redraw; `redraw` runs the ones on screen.
let draws = [], sheetDraws = [];
const live = fn => { draws.push(fn); fn(); };
const liveSheet = fn => { sheetDraws.push(fn); fn(); };
const redraw = () => { draws.forEach(f => f()); drawStrip(); sheetDraws.forEach(f => f()); };

// --- The row -----------------------------------------------------------------
const span = (keys, get) => { const v = keys.map(get), a = Math.min(...v), b = Math.max(...v); return a === b ? `${a}` : `${a}–${b}`; };

// One box for a number. `keys` is one save slot, or ten when a row stands for every character.
function numberBox(el, keys, label) {
    const max = items.get(keys[0]).max;
    const b = h('b'), box = h('button', { class: max ? 'box' : 'box free', onclick: () => (pad.row === el ? closePad() : openPad(el)) }, b, max && h('i', {}, `/${max}`));
    el.num = {
        keys, max, draw() {
            const text = span(keys, val), was = span(keys, base);
            b.textContent = text;
            box.classList.toggle('range', text.includes('–'));
            box.setAttribute('aria-label', `${label}, ${text}${max ? ` of ${max}` : ''}${text !== was ? `, was ${was}` : ''}. Change`);
        },
    };
    return box;
}

function numberRow(keys, name, sub) {
    const el = h('li', { class: 'row' }), old = h('s');
    const undo = h('button', { class: 'back', onclick: () => { takeBack(keys); redraw(); } }, icon('undo', 18), old);
    const box = numberBox(el, keys, name);
    el.append(h('div', {}, h('div', { class: 'name' }, name), h('div', { class: 'sub' }, sub)), undo, box);
    live(() => {
        const ch = keys.some(changed), was = span(keys, base);
        el.classList.toggle('ch', ch);
        undo.style.visibility = ch ? '' : 'hidden';
        old.textContent = was.includes('–') ? '' : was;
        undo.setAttribute('aria-label', `${name}: back to ${was}`);
        el.num.draw();
    });
    return el;
}

function packRow(p) {
    const key = `bundles:${p.id}`, el = h('li', { class: 'row pack' }, h('div', { class: 'name' }, p.name));
    if (base(key)) { el.append(h('div', { class: 'owned' }, 'Owned', icon('tick', 20))); return el; }
    const sw = h('button', { class: 'switch', role: 'switch', 'aria-label': p.name, onclick: () => { set([key], !val(key)); redraw(); } }, h('span', {}, icon('tick', 22)));
    el.append(sw);
    live(() => { sw.setAttribute('aria-checked', val(key)); el.classList.toggle('ch', changed(key)); });
    return el;
}

// --- The keypad --------------------------------------------------------------
const pad = { row: null, typed: false };
let padEl = null;
function buildPad() {
    const now = () => val(pad.row.num.keys[0]);
    const put = v => {
        const { keys } = pad.row.num;
        set(keys, v, keys.length > 1 && `${items.get(keys[0]).name}, everyone`);
        redraw();
    };
    const step = d => { pad.typed = false; put(k => val(k) + d); };
    const keys = {
        step,
        digit(d) { const n = pad.typed ? now() : 0; pad.typed = true; put(n * 10 + d); },
        erase() { pad.typed = true; put(Math.floor(now() / 10)); },
        next() {
            const rows = [...(sheet.hidden ? pageEl : sheet).querySelectorAll('.row,.line')].filter(r => r.num && r.offsetParent);
            const n = rows[rows.indexOf(pad.row) + 1];
            n ? openPad(n) : closePad();
        },
        big() { pad.typed = false; pad.row.num.max ? put(pad.row.num.max) : step(10); },
    };
    // Plus and minus keep going while held, faster after a second.
    const hold = (sign, d, label) => {
        let t, n = 0;
        const stop = () => clearTimeout(t);
        const tick = () => { if (!pad.row) return; n++; step(d); t = setTimeout(tick, n > 18 ? 25 : 80); };
        return h('button', {
            class: 'side', 'aria-label': label,
            onpointerdown() { n = 0; t = setTimeout(tick, 380); }, onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
            oncontextmenu: e => e.preventDefault(), onclick() { if (!n) step(d); n = 0; },
        }, icon(sign, 28));
    };
    const num = d => h('button', { onclick: () => keys.digit(d) }, `${d}`);
    const el = h('div', { class: 'pad', role: 'group', 'aria-label': 'Number pad' },
        num(1), num(2), num(3), h('button', { class: 'word side', onclick: keys.big }, pad.row.num.max ? 'Max' : '+10'),
        num(4), num(5), num(6), hold('plus', 1, 'One more'),
        num(7), num(8), num(9), hold('minus', -1, 'One less'),
        h('button', { 'aria-label': 'Erase a digit', onclick: keys.erase }, icon('erase', 28)), num(0),
        h('button', { class: 'word', onclick: () => closePad() }, 'Done'), h('button', { class: 'word side', onclick: keys.next }, 'Next'));
    el.keys = keys;
    return el;
}
function openPad(row) {
    const same = padEl && !!pad.row.num.max === !!row.num.max, opening = !padEl;
    pad.row?.classList.remove('on');
    Object.assign(pad, { row, typed: false });
    row.classList.add('on');
    if (!same) {
        padEl?.remove();
        padEl = buildPad();
        if (sheet.hidden) { tools.hidden = true; foot.prepend(padEl); } else sheet.append(padEl);
        root.classList.add('padded');
        const x = sheet.hidden ? '' : 'translateX(-50%) ';
        if (opening && !calm.matches) padEl.animate([{ transform: `${x}translateY(60px)` }, { transform: `${x}translateY(0)` }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    // Bring the row between the tabs and the keypad, and only if it is hidden.
    const r = row.getBoundingClientRect(), top = sheet.hidden ? 90 : 40, bottom = innerHeight - (sheet.hidden ? foot : padEl).offsetHeight;
    const by = r.bottom > bottom ? r.bottom - bottom + 68 : r.top < top ? r.top - top : 0;
    if (by) (sheet.hidden ? window : sheet).scrollBy({ top: by, behavior: calm.matches ? 'auto' : 'smooth' });
}
function closePad() {
    if (!pad.row) return;
    pad.row.classList.remove('on');
    pad.row = null;
    padEl.remove(); padEl = null;
    tools.hidden = false;
    root.classList.remove('padded');
}
addEventListener('keydown', e => {
    if (!pad.row || e.ctrlKey || e.metaKey || e.target.matches('input')) return;
    const k = padEl.keys;
    if (/^\d$/.test(e.key)) k.digit(+e.key);
    else if (e.key === 'ArrowUp') k.step(1);
    else if (e.key === 'ArrowDown') k.step(-1);
    else if (e.key === 'Backspace') k.erase();
    else if (e.key === 'Escape') closePad();
    else return;
    e.preventDefault();
});

// --- Foot: the page's tools, and the edge of the receipt under them ----------
const tools = h('div', { class: 'tools' });
const stripCount = h('strong'), stripLast = h('span', { class: 'last' });
const strip = h('button', { class: 'strip', onclick: () => go('receipt') }, stripCount, stripLast);
foot.append(tools, strip);
function oldToNew(key) {
    const i = items.get(key);
    return i.onOff ? [i.name, icon('to', 15), 'On'] : [i.name, ` ${base(key)}`, icon('to', 15), `${val(key)}`];
}
function drawStrip() {
    const n = count();
    stripCount.textContent = n ? `Save ${plural(n, 'change')}` : 'No changes yet';
    stripLast.replaceChildren(...(!n || !S.last ? [] : S.last.note ? [S.last.note] : changed(S.last.key) ? oldToNew(S.last.key) : []));
}
function finder(label, oninput) {
    const input = h('input', { type: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' });
    const fire = () => { clear.hidden = !input.value; oninput(input.value.trim().toLowerCase()); };
    const clear = h('button', { 'aria-label': 'Clear', hidden: true, onclick() { input.value = ''; fire(); input.focus(); } }, icon('x', 20));
    input.addEventListener('input', fire);
    input.addEventListener('focus', () => root.classList.add('typing'));
    input.addEventListener('blur', () => root.classList.remove('typing'));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
    return h('div', { class: 'find' }, icon('find', 20), input, clear);
}
const backBtn = () => h('button', { class: 'btn icon', 'aria-label': 'All pages', onclick: () => go('') }, icon('back', 24));

// --- Home --------------------------------------------------------------------
const REAL = ['Stamps', 'Statues', 'Bundles'];
const openPage = p => go(REAL.includes(p.name) ? p.name.toLowerCase() : `page/${encodeURIComponent(p.name)}`);
const changesOn = name => Object.keys(S.changes).filter(k => items.get(k).page === name).length;
function home() {
    const list = h('div', { class: 'home' }), hits = h('div', { class: 'hits', hidden: true }), rail = h('nav', { class: 'rail', 'aria-label': 'Worlds' });
    list.append(h('div', { class: 'title' },
        h('div', {}, h('h1', {}, characters[0].name), h('p', {}, `${characters.length} characters, ${gems.toLocaleString('en')} gems`)),
        h('button', { class: 'text', onclick: () => { logIn(false); go('login'); } }, 'Log out')));
    const stops = [];
    for (const where of new Set(pages.map(p => p.where))) {
        const own = pages.filter(p => p.where === where), top = head(where);
        list.append(h('section', {}, top, h('div', { class: 'names' }, own.map(p => {
            const n = changesOn(p.name);
            return h('button', { class: n ? 'has' : '', onclick: () => openPage(p) }, p.name, n ? h('span', { class: 'wrote', 'aria-label': plural(n, 'change') }, `${n}`) : null);
        }))));
        const world = where.startsWith('World') && where.slice(6);
        const b = h('button', { class: world ? '' : 'w', 'aria-label': where, onclick: () => jump(stops.find(s => s.b === b)) }, h('span', {}, world || where));
        b.style.flexGrow = 2 + Math.ceil(own.length / 2);
        rail.append(b);
        stops.push({ top, b });
    }
    const jump = s => { scrollTo(0, s === stops[0] ? 0 : s.top.offsetTop - 34); mark(s); };
    const mark = s => stops.forEach(x => x.b.setAttribute('aria-current', x === s));
    // Slide a thumb along the edge and the list follows. The world under the thumb stays marked,
    // even when the list is too short to bring it to the top.
    let held = null, until = 0;
    const slide = e => { const s = stops.find(x => x.b === document.elementFromPoint(e.clientX, e.clientY)?.closest('.rail button')); if (s && s !== held) { held = s; jump(s); } };
    rail.addEventListener('pointerdown', e => { held = null; slide(e); });
    rail.addEventListener('pointermove', e => { if (e.buttons) slide(e); });
    for (const t of ['pointerup', 'pointercancel', 'click']) rail.addEventListener(t, () => { until = performance.now() + 250; });
    addEventListener('pointerup', () => { held = null; });
    onScroll(() => { if (!held && performance.now() > until) mark(stops.findLast(s => s.top.offsetTop - 120 <= scrollY) ?? stops[0]); });

    tools.replaceChildren(finder('Find a page', q => {
        list.hidden = rail.hidden = !!q; hits.hidden = !q;
        if (!q) return;
        const starts = p => p.name.toLowerCase().startsWith(q);
        const found = pages.filter(p => p.name.toLowerCase().includes(q) || p.where.toLowerCase() === q).sort((a, b) => starts(b) - starts(a));
        hits.replaceChildren(...(found.length ? found.map(p => h('button', { onclick: () => openPage(p) }, p.name, h('span', {}, p.where))) : [h('p', { class: 'none' }, 'No page with that name.')]));
        scrollTo(0, 0);
    }));
    return [list, hits, rail];
}

// --- List pages --------------------------------------------------------------
function tabBar(names, onpick) {
    const btns = names.map((n, i) => h('button', { onclick: () => onpick(i) }, n)), bar = h('div', { class: 'tabs' }, btns);
    bar.mark = i => btns.forEach((b, j) => {
        if ((b.getAttribute('aria-current') === 'true') === (i === j)) return;
        b.setAttribute('aria-current', i === j);
        if (i === j) bar.scrollTo({ left: b.offsetLeft - bar.clientWidth / 2 + b.offsetWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' });
    });
    bar.btns = btns;
    return bar;
}
const changedMeta = (keys, word) => { const m = h('span', { class: 'meta wrote' }); live(() => { const n = keys.filter(changed).length; m.textContent = n ? `${n} ${word}` : '\u00a0'; }); return m; };
const filterRows = (rows, sections, none) => q => {
    let any = false;
    for (const r of rows) { r.el.hidden = q !== '' && !r.text.includes(q); any ||= !r.el.hidden; }
    for (const s of sections) s.hidden = !s.querySelector('li:not([hidden])');
    none.hidden = any;
    scrollTo(0, 0);
    scrollers.forEach(f => f());
};

function stampsPage() {
    const names = [...new Set(stamps.map(s => s.group))], rows = [], none = h('p', { class: 'none', hidden: true }, 'No stamp with that name.');
    const sections = names.map(g => {
        const own = stamps.filter(s => s.group === g);
        return h('section', {}, head(g, changedMeta(own.map(s => `stamps:${s.id}`), 'changed')), h('ul', {}, own.map(s => {
            const el = numberRow([`stamps:${s.id}`], s.name, s.owned ? s.bonus : `${s.bonus}, not found`);
            rows.push({ el, text: `${s.name} ${s.bonus}`.toLowerCase() });
            return el;
        })));
    });
    const tabs = tabBar(names, i => { closePad(); scrollTo(0, sections[i].offsetTop - 34 - 50 - (i ? 0 : 200)); });
    onScroll(() => tabs.mark(Math.max(sections.findLastIndex(s => !s.hidden && s.offsetTop - 120 <= scrollY), sections.findIndex(s => !s.hidden), 0)));

    // Max all turns into its own way back until something else changes.
    const keys = stamps.map(s => `stamps:${s.id}`);
    let before = null, after = '';
    const all = h('button', { class: 'btn all', onclick() {
        if (before) { restore(before); before = null; } else {
            before = { ...S.changes };
            set(keys, k => items.get(k).max, 'All stamps to max');
            after = JSON.stringify(S.changes);
        }
        redraw();
    } });
    live(() => {
        if (before && after && JSON.stringify(S.changes) !== after) before = null;
        all.textContent = before ? 'Take back' : 'Max all';
        all.disabled = !before && keys.every(k => val(k) === items.get(k).max);
    });
    tools.replaceChildren(backBtn(), finder('Find', filterRows(rows, sections, none)), all);
    return [h('div', { class: 'title' }, h('h1', {}, 'Stamps')), tabs, ...sections, none];
}

let who = 1; // 0 is everyone, then the characters in order
function statuesPage() {
    const body = h('div'), keysOf = i => (i ? statues.map(s => `statues:${s.id}:${i - 1}`) : []);
    let filter = () => {}, q = '';
    const show = i => {
        closePad();
        who = i;
        const c = characters[i - 1], rows = [], none = h('p', { class: 'none', hidden: true }, 'No statue with that name.');
        draws = draws.filter(f => f.keep);
        const list = h('section', {}, h('ul', {}, statues.map(s => {
            const el = numberRow((c ? [c] : characters).map(x => `statues:${s.id}:${x.id}`), s.name, s.bonus);
            rows.push({ el, text: `${s.name} ${s.bonus}`.toLowerCase() });
            return el;
        })));
        body.replaceChildren(head(c ? c.name : 'Everyone', h('span', { class: 'meta' }, c ? `${c.cls}, level ${c.level}` : 'Sets all 10 characters')), list, none);
        const f = filterRows(rows, [list], none);
        filter = v => { q = v; f(v); };
        if (q) f(q);
        tabs.mark(i);
    };
    // Switching keeps the same statues in view, so two characters can be compared.
    const tabs = tabBar(['Everyone', ...characters.map(c => c.name)], i => { const y = scrollY; show(i); scrollTo(0, y); });
    const drawTabs = () => tabs.btns.forEach((b, i) => b.classList.toggle('has', keysOf(i).some(changed)));
    drawTabs.keep = true;
    live(drawTabs);
    tools.replaceChildren(backBtn(), finder('Find a statue', v => filter(v)));
    show(who);
    return [h('div', { class: 'title' }, h('h1', {}, 'Statues')), tabs, body];
}

function bundlesPage() {
    const rows = [], none = h('p', { class: 'none', hidden: true }, 'No pack with that name.'), key = p => `bundles:${p.id}`;
    const section = (title, own, meta) => h('section', {}, head(title, meta), h('ul', {}, own.map(p => { const el = packRow(p); rows.push({ el, text: p.name.toLowerCase() }); return el; })));
    const rest = packs.filter(p => !base(key(p)));
    const sections = [section('Not owned', rest, changedMeta(rest.map(key), 'turned on')), section('Owned', packs.filter(p => base(key(p))), h('span', { class: 'meta' }, 'These stay on'))];
    tools.replaceChildren(backBtn(), finder('Find a pack', filterRows(rows, sections, none)));
    return [h('div', { class: 'title' }, h('h1', {}, 'Bundles')), ...sections, none];
}

function otherPage(name) {
    tools.replaceChildren(h('button', { class: 'btn main', onclick: () => go('') }, 'All pages'));
    return [h('div', { class: 'title' }, h('h1', {}, name), h('p', {}, 'Not in the concept. Stamps, Statues and Bundles are.'))];
}

// --- Login -------------------------------------------------------------------
let returnTo = ''; // a login that ran out comes back to the receipt
function login() {
    const mark = h('div', { class: 'mark', 'aria-hidden': 'true' }, h('span', {}, '14', svg('M1 19L29 5', null, '0 0 30 24')), h('div', { class: 'wrote' }, '50'));
    const ways = ['Google', 'Apple', 'Email', 'Steam'].map(w => h('button', { class: 'btn', onclick(e) {
        ways.forEach(b => { b.disabled = true; });
        e.currentTarget.classList.add('busy'); e.currentTarget.textContent = 'Opening save';
        setTimeout(() => { logIn(true); go(returnTo); returnTo = ''; }, 900);
    } }, w));
    return [h('div', { class: 'login' }, mark, h('h1', {}, 'Idleon editor'), h('p', {}, 'Use the same login as in the game.'), h('div', { class: 'ways' }, ways),
        h('p', { class: 'small' }, 'Not made by or connected to the game’s developer.'))];
}

// --- Receipt -----------------------------------------------------------------
// A line for one change, or for many that were set together. Removing strikes it
// through and leaves it in place, so nothing moves under the thumb.
function receiptLine(keys, title, sub, kind) {
    const el = h('li', { class: `line ${kind}` }), x = h('button', { class: 'x' });
    const gone = () => !keys.some(changed);
    x.addEventListener('click', () => {
        if (pad.row === el) closePad();
        if (gone()) for (const k of keys) { if (removed.has(k)) set([k], removed.get(k)); } else takeBack(keys);
        redraw();
    });
    const name = h('div', { class: 'name' }, typeof title === 'string' ? title : ''), text = h('div', {}, name, sub && h('div', { class: 'sub' }, sub));
    const old = h('div', { class: 'old' }), state = h('div', { class: 'state' }, 'On');
    if (kind === 'num') el.append(text, old, numberBox(el, keys, sub ? `${title}, ${sub}` : title), x);
    if (kind === 'state') { old.append('Off', icon('to', 16)); el.append(text, old, state, x); }
    liveSheet(() => {
        const g = gone();
        el.classList.toggle('gone', g); el.classList.toggle('ch', !g);
        if (typeof title === 'function') name.textContent = title(keys.filter(changed).length);
        x.replaceChildren(icon(g ? 'undo' : 'x', 22));
        x.setAttribute('aria-label', `${g ? 'Put back' : 'Remove'} ${name.textContent}${sub ? `, ${sub}` : ''}`);
        if (kind !== 'num') return;
        old.replaceChildren(span(keys, base), icon('to', 16));
        el.num.draw();
        if (g) el.querySelector('.box b').textContent = span(keys, k => removed.get(k) ?? base(k));
    });
    return { el, x, name, text };
}
function foldLine(keys, title, each, kind = 'many') {
    const { el, x, name, text } = receiptLine(keys, title, null, kind), inside = h('ul', { class: 'inside', hidden: true });
    const open = h('button', { class: 'open', 'aria-expanded': 'false', onclick() {
        inside.hidden = !inside.hidden;
        open.setAttribute('aria-expanded', !inside.hidden);
        if (!inside.childElementCount) inside.append(...keys.map(each));
    } }, name, icon('down', 20));
    el.classList.add('many');
    if (kind === 'num') text.replaceWith(open); else el.append(open, x);
    return [el, h('li', {}, inside)];
}
const signLine = (text, art) => h('div', { class: 'sign' }, art, h('div', { class: 'stage', role: 'status' }, text));
function receiptView() {
    removed.clear();
    const keys = Object.keys(S.changes), of = p => keys.filter(k => items.get(k).page === p);
    if (!keys.length) return [h('div', { class: 'save' }, h('h1', {}, 'No changes yet'), h('p', {}, 'Everything you change is listed here before you save.'), signLine('Nothing to save')),
        h('div', { class: 'acts' }, h('button', { class: 'btn main', onclick: leaveSheet }, 'Keep editing'))];
    const h1 = h('h1'), box = h('div', { class: 'receipt' }, h('div', { class: 'title' }, h1));
    const group = (page, lines) => {
        const own = of(page), n = h('span', { class: 'meta wrote' });
        if (!own.length) return;
        liveSheet(() => { n.textContent = own.filter(changed).length; });
        box.append(h('section', {}, head(page, n), h('ul', {}, lines(own).flat(3))));
    };
    const single = k => { const i = items.get(k); return receiptLine([k], i.name, i.page === 'Statues' ? i.sub : null, i.onOff ? 'state' : 'num').el; };
    const many = 5; // more than this many alike become one line
    group('Stamps', own => {
        const maxed = own.filter(k => val(k) === items.get(k).max), fold = maxed.length > many;
        return [fold ? foldLine(maxed, n => `${n || maxed.length} set to max`, single) : [], own.filter(k => !fold || !maxed.includes(k)).map(single)];
    });
    group('Statues', own => [...new Set(own.map(k => k.split(':')[1]))].map(id => {
        const ks = own.filter(k => k.split(':')[1] === id), same = ks.length > 1 && new Set(ks.map(val)).size === 1;
        return same ? foldLine(ks, `${items.get(ks[0]).name}, ${ks.length === characters.length ? 'everyone' : `${ks.length} characters`}`, single, 'num') : ks.map(single);
    }));
    group('Bundles', own => (own.length > many ? foldLine(own, n => `${n || own.length} turned on`, single) : own.map(single)));
    const next = h('button', { class: 'btn main', onclick: () => (count() ? go('save/before') : leaveSheet()) });
    liveSheet(() => { const n = count(); h1.textContent = n ? plural(n, 'change') : 'No changes'; next.textContent = n ? 'Next: close Idleon' : 'Keep editing'; });
    return [box, h('div', { class: 'acts' }, h('button', { class: 'btn icon', 'aria-label': 'Keep editing', onclick: leaveSheet }, icon('down', 24)), next)];
}

// --- Saving: the receipt gets signed -----------------------------------------
// One pen line that spells "saved". It is drawn while saving and only finishes when the save did.
const SIGN = 'M6 122C30 112 50 88 58 62C61 84 84 94 78 112C73 128 48 126 44 114C62 126 88 116 106 88C114 70 128 62 146 66C124 58 104 78 106 102C108 126 134 122 146 94C150 82 152 74 154 66C148 90 144 122 160 122C178 122 184 92 186 66C186 94 190 120 202 122C220 118 232 90 228 66C230 78 240 80 250 76C252 92 250 98 256 98C278 94 290 66 272 64C254 62 246 92 252 108C260 130 288 120 302 98C310 74 326 62 344 68C322 58 302 78 304 102C306 128 332 122 344 94C356 66 364 36 366 8C358 52 342 122 366 122C390 122 410 96 440 88';
let timers = [], lastSaved = 0;
function saveView(step) {
    const n = count(), kept = n ? ` Your ${plural(n, 'change')} ${n === 1 ? 'is' : 'are'} kept.` : '';
    const screen = (title, text, main, to, extra) => [h('div', { class: 'save' }, h('h1', {}, title), text && h('p', {}, text), extra, signLine(extra ? plural(n, 'change') : 'Not saved')),
        h('div', { class: 'acts' }, h('button', { class: 'btn icon', 'aria-label': 'Back to the receipt', onclick: () => go('receipt') }, icon('back', 24)), h('button', { class: 'btn main', onclick: () => { if (to === 'login') { returnTo = 'receipt'; logIn(false); } go(to); } }, main))];
    if (step === 'open') return screen('The game looks open', `Your save changed while you were editing, so nothing was saved.${kept}`, 'Try again', 'save/before');
    if (step === 'offline') return screen('No connection', `Nothing was saved.${kept}`, 'Try again', 'save/now');
    if (step === 'login') return screen('Log in again', `Your login ran out, so nothing was saved.${kept}`, 'Log in', 'login');
    if (step === 'before') return screen('Close Idleon first', null, 'It’s closed, save now', 'save/now', [
        h('ol', {}, [['Go to character select', 'That uploads your newest progress.'], ['Close the game everywhere', 'On your phone, tablet and PC.']]
            .map(([a, b], i) => h('li', {}, h('b', {}, `${i + 1}`), h('div', {}, h('strong', {}, a), h('span', {}, b)))))]);

    const art = svg(SIGN, null, '0 0 446 132'), pen = art.firstChild, line = signLine('', art), stage = line.lastChild, title = h('h1', {}, 'Keep Idleon closed');
    const again = h('button', { class: 'btn tall', onclick: () => go('') }, 'Keep editing');
    const acts = h('div', { class: 'acts', hidden: true }, again, h('button', { class: 'btn main', onclick: e => { e.currentTarget.textContent = 'Opens the game'; } }, 'Open Idleon now'));
    pen.setAttribute('pathLength', '100');
    pen.style.strokeDasharray = '100 110';
    pen.style.strokeDashoffset = 101;
    const draw = (from, to, ms) => { pen.style.strokeDashoffset = 100 - to; if (!calm.matches) pen.animate([{ strokeDashoffset: 100 - from }, { strokeDashoffset: 100 - to }], { duration: ms, easing: 'cubic-bezier(.45,.05,.35,1)' }); };
    const done = k => { title.textContent = k ? `${plural(k, 'change')} in your game` : 'It’s in your game'; stage.textContent = 'Backup kept'; acts.hidden = false; };
    if (step === 'done') { draw(100, 100, 0); done(lastSaved || n); } else {
        stage.textContent = 'Making a backup';
        timers = [setTimeout(draw, 60, 0, 40, 1100), setTimeout(() => { stage.textContent = 'Saving'; draw(40, 74, 1000); }, 1300), setTimeout(draw, 2450, 74, 100, 700),
            setTimeout(() => { lastSaved = n; commitSave(); done(n); drawPage(shown); }, 3100)];
    }
    return [h('div', { class: 'save' }, title, line), acts];
}

// --- Moving between screens --------------------------------------------------
let scrollers = [], queued = false;
const onScroll = fn => { scrollers.push(fn); requestAnimationFrame(fn); };
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scrollers.forEach(f => f()); }); } }, { passive: true });

const go = to => { if (location.hash.slice(2) === to) route(); else location.hash = `#/${to}`; };
const leaveSheet = () => go(under);
const VIEWS = { '': home, stamps: stampsPage, statues: statuesPage, bundles: bundlesPage, login };
let under = '', shown = null, kept = {}; // kept: how far each page was scrolled

function drawPage(to) {
    closePad();
    draws = []; scrollers = [];
    const name = to.startsWith('page/') ? decodeURIComponent(to.slice(5)) : null, y = scrollY;
    pageEl.replaceChildren(...(name ? otherPage(name) : (VIEWS[to] ?? home)()));
    foot.hidden = to === 'login';
    drawStrip();
    scrollTo(0, to === shown ? y : 0);
    shown = to;
    document.title = name ?? (to ? to[0].toUpperCase() + to.slice(1) : 'Idleon editor');
}

function route() {
    timers.forEach(clearTimeout); timers = [];
    let to = location.hash.slice(2);
    if (!S.in && to !== 'login') to = 'login';
    closePad();
    if (!(to === 'receipt' || to.startsWith('save/'))) {
        const wasOpen = !sheet.hidden;
        if (shown !== null && shown !== to) kept[shown] = scrollY;
        root.classList.remove('held');
        sheetDraws = [];
        if (shown !== to || to === '') {
            const other = shown !== to;
            drawPage(to);
            if (other) scrollTo(0, to === '' ? kept[to] ?? 0 : 0);
        } else redraw();
        under = to === 'login' ? '' : to;
        pageEl.inert = foot.inert = false;
        if (wasOpen) slideSheet(false);
        return;
    }
    if (shown === null || shown === 'login') drawPage('');
    const first = sheet.hidden;
    sheetDraws = [];
    sheet.replaceChildren(...(to === 'receipt' ? receiptView() : saveView(to.slice(5))));
    sheet.hidden = false;
    sheet.scrollTop = 0;
    root.classList.add('held');
    pageEl.inert = foot.inert = true;
    if (first) slideSheet(true);
}
// The receipt is the sheet whose edge already shows at the bottom: it comes up from there.
function slideSheet(up) {
    const low = { transform: `translateY(${sheet.offsetHeight - strip.offsetHeight}px)` }, high = { transform: 'translateY(0)' };
    sheet.getAnimations().forEach(a => a.cancel());
    const a = sheet.animate(up ? [low, high] : [high, low], { duration: calm.matches ? 0 : up ? 420 : 260, easing: up ? 'cubic-bezier(.16,1,.3,1)' : 'cubic-bezier(.5,0,.2,1)' });
    if (!up) a.onfinish = () => { sheet.hidden = true; sheet.replaceChildren(); };
}
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);

// --- Concept bar -------------------------------------------------------------
{
    const list = h('ul', { hidden: true }), toggle = h('button', { 'aria-expanded': 'false', onclick() { list.hidden = !list.hidden; toggle.setAttribute('aria-expanded', !list.hidden); } }, 'Concept: jump to a screen');
    const jump = (label, fn) => h('li', {}, h('button', { onclick() { toggle.click(); fn(); } }, label));
    const to = r => () => { logIn(true); go(r); };
    list.append(jump('Login', () => { logIn(false); go('login'); }), jump('Home', to('')), jump('Receipt', to('receipt')), jump('Before saving', to('save/before')), jump('Saving', to('save/now')), jump('Saved', to('save/done')),
        jump('Game looks open', to('save/open')), jump('No connection', to('save/offline')), jump('Login ran out', to('save/login')), jump('Reset the data', () => { reset(); who = 1; shown = null; kept = {}; go(''); }));
    $('concept').append(toggle, list);
}
route();
