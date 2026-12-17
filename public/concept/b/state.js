// What the player has changed, and what each number was before. Nothing here draws.
import { characters, stamps, statues, packs } from '../data.js';

const LS = 'idleon-concept-b';
export const items = new Map();
for (const s of stamps) items.set(`stamps:${s.id}`, { page: 'Stamps', name: s.name, max: s.max, raw: s.level });
for (const s of statues) for (const c of characters) items.set(`statues:${s.id}:${c.id}`, { page: 'Statues', name: s.name, sub: c.name, raw: s.levels[c.id] });
for (const p of packs) items.set(`bundles:${p.id}`, { page: 'Bundles', name: p.name, onOff: true, raw: p.owned });

const fresh = () => ({ in: false, changes: {}, saved: {}, last: null });
export let S = fresh();
try { S = { ...S, ...JSON.parse(localStorage.getItem(LS)) }; } catch { /* a broken store starts clean */ }
for (const k of Object.keys(S.changes)) if (!items.has(k)) delete S.changes[k];

const persist = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch { /* private mode: works until the tab closes */ } };

// Lines taken off the receipt while it is open: key -> the number that was removed.
export const removed = new Map();

export const base = k => S.saved[k] ?? items.get(k).raw;
export const val = k => S.changes[k] ?? base(k);
export const changed = k => k in S.changes;
export const count = () => Object.keys(S.changes).length;

// `v` is a value, or a function from key to value. `note` is what the save bar
// shows for a change to many numbers at once.
export function set(keys, v, note) {
    for (const k of keys) {
        const { max, onOff } = items.get(k);
        let to = typeof v === 'function' ? v(k) : v;
        if (!onOff) to = Math.max(0, Math.min(max ?? 99999, to));
        if (changed(k)) removed.set(k, S.changes[k]);
        delete S.changes[k]; // so a change made again moves to the end
        if (to !== base(k)) { S.changes[k] = to; removed.delete(k); }
    }
    const key = Object.keys(S.changes).at(-1);
    S.last = key ? (note ? { note } : { key }) : null;
    persist();
}
export const takeBack = keys => set(keys, base);
export function restore(changes) { S.changes = changes; set([], 0); }
export function commitSave() { S.saved = { ...S.saved, ...S.changes }; S.changes = {}; S.last = null; persist(); }
export function reset() { S = { ...fresh(), in: true }; removed.clear(); persist(); }
export function logIn(yes) { S.in = yes; persist(); }
