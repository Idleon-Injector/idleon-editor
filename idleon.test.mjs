// node --test
import assert from "node:assert/strict";
import { test } from "node:test";

const store = new Map([["login", "refresh"]]);
globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
};
const server = { fields: {}, updateTime: "", patches: [], overwrite: null };
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
globalThis.fetch = async (url, options = {}) => {
    if (url.includes("securetoken")) {
        return answer({ id_token: "t", user_id: "u", refresh_token: "refresh", expires_in: "3600" });
    }
    if (url.includes("/_uid/")) return answer(["SchiKrom1"]);
    const commit = url.endsWith("/documents:commit") && options.method === "POST" ? JSON.parse(options.body).writes : undefined;
    server.looks += url.includes("mask.fieldPaths=CloudsaveTimer") ? 1 : 0;
    if (server.onLook && url.includes("mask.fieldPaths=CloudsaveTimer")) server.onLook();
    if (server.down) throw new TypeError("down");
    if (options.method !== "PATCH" && !commit) return answer({ fields: server.fields, updateTime: server.updateTime });
    if (server.refuse) return answer({ error: { status: "PERMISSION_DENIED" } }, 403);
    const query = new URL(url).searchParams;
    if ((commit?.[0].currentDocument.updateTime ?? query.get("currentDocument.updateTime")) !== server.updateTime) {
        return answer({ error: { status: "FAILED_PRECONDITION" } }, 400);
    }
    const { fields } = commit?.[0].update ?? JSON.parse(options.body);
    server.patches.push({ mask: commit?.[0].updateMask.fieldPaths ?? query.getAll("updateMask.fieldPaths"), fields, ...(commit && { commit: commit.length, name: commit[0].update.name, url }) });
    server.fields = { ...server.fields, ...fields, ...server.overwrite };
    server.updateTime = "after";
    return answer({});
};
const { readSave, watchSave, writeFields } = await import("./public/idleon.js");
const reset = () =>
    Object.assign(server, {
        fields: { MoneyBANK: { doubleValue: 5 }, CloudsaveTimer: { integerValue: "100" }, Other: { stringValue: "x" } },
        updateTime: "before",
        patches: [],
        overwrite: null,
        refuse: false,
        looks: 0,
        onLook: undefined,
        down: false,
    });
/* A save of many keys, and the change that writes them all. */
const large = () => {
    const keys = Array.from({ length: 560 }, (_, i) => (i ? `InventoryOrder_${i}` : "ObolEqMAP_-1"));
    for (const key of keys) server.fields[key] = { integerValue: "1" };
    return Object.fromEntries(keys.map((key) => [key, { integerValue: "2" }]));
};

test("writes only the changed keys and a number the phone's copy can't beat", async () => {
    reset();
    await writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } });
    assert.deepEqual(server.patches, [
        {
            mask: ["MoneyBANK", "CloudsaveTimer"],
            fields: { MoneyBANK: { doubleValue: 12 }, CloudsaveTimer: { integerValue: "604900" } },
        },
    ]);
});

test("refuses when the game saved since the save was read", async () => {
    reset();
    const save = await readSave();
    server.updateTime = "newer";
    await assert.rejects(writeFields(save, { MoneyBANK: { doubleValue: 12 } }), { code: "changed" });
    assert.equal(server.patches.length, 0);
});

test("says so when the server refuses a save that nobody else changed", async () => {
    reset();
    server.refuse = true;
    await assert.rejects(writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } }), { code: "refused" });
});

test("says so when the game saved over the change", async () => {
    reset();
    server.overwrite = { MoneyBANK: { doubleValue: 5 } };
    await assert.rejects(writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } }), { code: "changed" });
});

test("says it isn't sure when the answer gets lost", async () => {
    reset();
    const save = await readSave();
    const { fetch } = globalThis;
    globalThis.fetch = async (url, options = {}) => {
        if (options.method !== "PATCH") return fetch(url, options);
        await fetch(url, options);
        throw new TypeError("lost");
    };
    await assert.rejects(writeFields(save, { MoneyBANK: { doubleValue: 12 } }), { code: "unsure" });
    globalThis.fetch = fetch;
    assert.equal((await readSave()).fields.MoneyBANK.doubleValue, 12);
});

test("never sends purchase marks, the save number or a key the save doesn't have", async () => {
    reset();
    server.fields.bun_a = { integerValue: "0" };
    const save = await readSave();
    for (const key of ["Nope", "bun_a", "CloudsaveTimer"])
        await assert.rejects(writeFields(save, { [key]: { integerValue: "1" } }), { code: "refused" });
    assert.equal(server.patches.length, 0);
});

test("adds a pack to the ones received and takes one away", async () => {
    reset();
    server.fields.BundlesReceived = { stringValue: '{"bun_a":1,"bon_y":0}' };
    const save = await readSave();
    await writeFields(save, { BundlesReceived: { stringValue: '{"bun_a":0,"bon_y":1,"bun_b":1}' } });
    assert.equal(server.patches.length, 1);
});

test("refuses a save from a newer game than the editor knows", async () => {
    reset();
    const { default: version } = await import("./public/game/version.js");
    server.fields.OptLacc = { arrayValue: { values: Array.from({ length: 242 }, (_, i) => ({ integerValue: String(i === 241 ? version + 1 : 0) })) } };
    await assert.rejects(writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } }), {
        code: "refused",
        message: "Idleon updated. The editor needs an update first. Nothing was saved.",
    });
    server.fields.OptLacc.arrayValue.values[241] = { integerValue: String(version) };
    await writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } });
    assert.equal(server.patches.length, 1);
});

test("refuses a broken value, and says what it is", async () => {
    reset();
    server.fields.ChestQuantity = { arrayValue: { values: [{ integerValue: "3" }] } };
    await assert.rejects(writeFields(await readSave(), { ChestQuantity: { arrayValue: { values: [{ doubleValue: 3.5 }] } } }), {
        code: "refused",
        message: "An item amount has a fraction. Nothing was saved.",
    });
    assert.equal(server.patches.length, 0);
});

test("a large save sends its keys in the body, with the same checks", async () => {
    reset();
    const changed = large();
    const before = await readSave();
    const after = await writeFields(before, changed);
    const [patch] = server.patches;
    assert.deepEqual([server.patches.length, patch.commit], [1, 1]);
    assert.equal(patch.url, "https://firestore.googleapis.com/v1/projects/idlemmo/databases/(default)/documents:commit");
    assert.equal(patch.name, "projects/idlemmo/databases/(default)/documents/_data/u");
    assert.deepEqual(patch.mask.slice(0, 2), ["`ObolEqMAP_-1`", "InventoryOrder_1"], "a key that isn't a plain word is quoted");
    // Every key named is sent, and the other way round: one named without a value would be deleted.
    assert.deepEqual(patch.mask.map((key) => key.replaceAll("`", "")).sort(), Object.keys(patch.fields).sort());
    assert.equal(patch.fields.CloudsaveTimer.integerValue, "604900");
    assert.equal(after.fields.InventoryOrder_559.integerValue, "2");
    // The game saved since it was read.
    reset();
    const save = await (large(), readSave());
    server.updateTime = "newer";
    await assert.rejects(writeFields(save, changed), { code: "changed" });
    reset();
    large();
    server.refuse = true;
    await assert.rejects(writeFields(await readSave(), changed), { code: "refused" });
    assert.equal(server.patches.length, 0);
});

test("a few keys still go the proven way", async () => {
    reset();
    await writeFields(await readSave(), { MoneyBANK: { doubleValue: 12 } });
    assert.equal(server.patches[0].commit, undefined);
});

/* Three looks, a millisecond apart. */
const quick = { minutes: 3 / 60000, every: 1 };
const saved = async () => {
    reset();
    const before = structuredClone(await readSave());
    return [before, structuredClone(await writeFields(before, { MoneyBANK: { doubleValue: 12 }, Other: { stringValue: "y" } })), ["MoneyBANK", "Other"]];
};
test("watches after saving: nothing happened", async () => {
    const of = await saved();
    assert.deepEqual(await watchSave(...of, quick), { state: "kept", keys: [] });
    assert.equal(server.looks, 3);
});

test("watches after saving: an open game put old values back", async () => {
    const of = await saved();
    server.onLook = () => {
        if (server.looks !== 2) return;
        Object.assign(server.fields, { MoneyBANK: { integerValue: "5" }, CloudsaveTimer: { integerValue: "700000" } });
        server.updateTime = "game";
    };
    const { state, keys, save } = await watchSave(...of, quick);
    assert.deepEqual([state, keys, save.savedAt], ["overwritten", ["MoneyBANK"], "game"]);
});

test("watches after saving: an old game that moved on since shows by its lower number", async () => {
    const of = await saved();
    server.onLook = () => {
        Object.assign(server.fields, { MoneyBANK: { doubleValue: 6 }, Other: { stringValue: "z" }, CloudsaveTimer: { integerValue: "340" } });
        server.updateTime = "game";
    };
    assert.equal((await watchSave(...of, quick)).state, "overwritten");
});

test("watches after saving: the game opened on the new save and plays on", async () => {
    const of = await saved();
    server.onLook = () => {
        Object.assign(server.fields, { MoneyBANK: { doubleValue: 13 + server.looks }, CloudsaveTimer: { integerValue: String(605000 + server.looks) } });
        server.updateTime = `game${server.looks}`;
    };
    assert.equal((await watchSave(...of, quick)).state, "kept");
});

test("watches after saving: no connection, stopped, or another login", async () => {
    const of = await saved();
    server.down = true;
    assert.equal((await watchSave(...of, quick)).state, "unsure");
    server.down = false;
    const stop = new AbortController();
    const watching = watchSave(...of, { minutes: 5, signal: stop.signal });
    stop.abort();
    assert.equal((await watching).state, "stopped");
    assert.equal((await watchSave(of[0], { ...of[1], uid: "someone" }, of[2], quick)).state, "stopped");
});
