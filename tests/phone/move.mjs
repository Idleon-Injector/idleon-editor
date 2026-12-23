// Start fresh, a move and the way back, in a real browser on the fake server: whole saves, so they go as one large write.
// No screen for them yet; this calls what a screen will call.
import { start } from "./ed.mjs";
const s = await start();
const { page, ok, g, wait } = s;
await wait(2500);
const first = structuredClone(g.fields);
g.updateTime = "2025-01-01T00:00:00.000001Z"; // quiet for long
const names = (fields) => JSON.stringify(Object.keys(fields).sort());
const same = (a, b) => JSON.stringify(Object.entries(a).filter(([key]) => key !== "CloudsaveTimer").sort()) === JSON.stringify(Object.entries(b).filter(([key]) => key !== "CloudsaveTimer").sort());

const fresh = await page.evaluate(async () => {
    const [{ readSave, writeFields, watchSave }, { planFresh, usual }] = await Promise.all([import("/idleon.js"), import("/fresh.js")]);
    const before = await readSave();
    const plan = await planFresh(before, usual(before));
    const after = await writeFields(before, plan.fields);
    window.test = { before, plan, after };
    return { keys: Object.keys(plan.fields).length, parts: plan.parts, unknown: plan.unknown, watched: await watchSave(before, after, Object.keys(plan.fields), { minutes: 0.01, every: 200 }) };
});
ok(`start fresh saved ${fresh.keys} keys in one large write`, fresh.keys > 400 && g.patches.length === 1 && g.patches[0].commit, JSON.stringify(fresh));
ok("nothing left out or unknown", !fresh.parts.length && !fresh.unknown.length, JSON.stringify(fresh));
ok("nothing wrote over it", fresh.watched.state === "kept", JSON.stringify(fresh.watched));
ok("no key added or gone", names(g.fields) === names(first));

// The old save, as if it were another account's, onto this fresh one; then both steps back.
const move = await page.evaluate(async () => {
    const [{ readSave, writeFields }, { planMove, undo }] = await Promise.all([import("/idleon.js"), import("/move.js")]);
    const from = { ...window.test.before, uid: "someone else" };
    const to = await readSave();
    const plan = planMove(from, to, { gems: true, packs: true, ours: to.savedAt });
    const after = await writeFields(to, plan.fields);
    const back = await writeFields(after, undo(to, plan.fields, after));
    await writeFields(back, undo(window.test.before, window.test.plan.fields, back));
    return { keys: Object.keys(plan.fields).length, characters: plan.characters.length };
});
// Only the characters with a name here come along (the fake account has two).
ok(`the move wrote ${move.keys} keys`, move.keys > 100 && move.characters === 2 && g.patches.length === 4, JSON.stringify(move));
ok("two steps back: the save as it was", same(g.fields, first), Object.keys(first).filter((key) => JSON.stringify(first[key]) !== JSON.stringify(g.fields[key])).join(" "));
await s.end();
