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
    if (options.method !== "PATCH") return answer({ fields: server.fields, updateTime: server.updateTime });
    if (server.refuse) return answer({ error: { status: "PERMISSION_DENIED" } }, 403);
    const query = new URL(url).searchParams;
    if (query.get("currentDocument.updateTime") !== server.updateTime) {
        return answer({ error: { status: "FAILED_PRECONDITION" } }, 400);
    }
    const { fields } = JSON.parse(options.body);
    server.patches.push({ mask: query.getAll("updateMask.fieldPaths"), fields });
    server.fields = { ...server.fields, ...fields, ...server.overwrite };
    server.updateTime = "after";
    return answer({});
};
const { readSave, writeFields } = await import("./public/idleon.js");
const reset = () =>
    Object.assign(server, {
        fields: { MoneyBANK: { doubleValue: 5 }, CloudsaveTimer: { integerValue: "100" }, Other: { stringValue: "x" } },
        updateTime: "before",
        patches: [],
        overwrite: null,
        refuse: false,
    });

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
