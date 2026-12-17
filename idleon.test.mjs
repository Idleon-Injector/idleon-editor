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
const { readSave, writeNumbers } = await import("./public/idleon.js");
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
    await writeNumbers(await readSave(), { MoneyBANK: 12 });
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
    await assert.rejects(writeNumbers(save, { MoneyBANK: 12 }), /changed in the meantime/);
    assert.equal(server.patches.length, 0);
});

test("says so when the server refuses a save that nobody else changed", async () => {
    reset();
    server.refuse = true;
    await assert.rejects(writeNumbers(await readSave(), { MoneyBANK: 12 }), /server refused the save/);
});

test("says so when the game saved over the change", async () => {
    reset();
    server.overwrite = { MoneyBANK: { doubleValue: 5 } };
    await assert.rejects(writeNumbers(await readSave(), { MoneyBANK: 12 }), /saved over your change/);
});

test("never sends a broken number or a key the save doesn't have", async () => {
    reset();
    const save = await readSave();
    await assert.rejects(writeNumbers(save, { MoneyBANK: NaN }), /isn't a number/);
    await assert.rejects(writeNumbers(save, { Nope: 1 }), /doesn't have this value/);
    assert.equal(server.patches.length, 0);
});
