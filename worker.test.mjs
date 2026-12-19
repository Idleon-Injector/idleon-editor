// The Apple relay: only this site's own POSTs to its two fixed calls get through; everything else is the site's files.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const SITE = "https://idleon-editor.com";
const env = { ASSETS: { fetch: () => new Response("file") } };
const ask = (path, { method = "POST", origin = SITE, body } = {}) =>
    worker.fetch(new Request(SITE + path, { method, body, headers: origin ? { origin } : {} }), env);
const asked = [];
globalThis.fetch = async (url, options) => {
    asked.push({ url, body: options.body });
    if (globalThis.down) throw new TypeError("down");
    return new Response('{"ok":1}', { status: 200 });
};

test("other addresses are the site's files", async () => {
    assert.equal(await (await ask("/", { method: "GET" })).text(), "file");
    assert.equal(await (await ask("/apple/other")).text(), "file");
});

test("only this site's own POSTs get through", async () => {
    asked.length = 0;
    assert.equal((await ask("/apple/code", { method: "GET" })).status, 403);
    assert.equal((await ask("/apple/code", { origin: "https://elsewhere.example" })).status, 403);
    assert.equal((await ask("/apple/code", { origin: null })).status, 403);
    assert.equal(asked.length, 0);
});

test("the two calls go to the game's fixed services, unstored", async () => {
    asked.length = 0;
    const code = await ask("/apple/code");
    assert.equal(code.status, 200);
    assert.equal(code.headers.get("cache-control"), "no-store");
    const status = await ask("/apple/status", { body: "device_code=d&statusToken=s" });
    assert.equal(await status.text(), '{"ok":1}');
    assert.deepEqual(asked, [
        { url: "https://us-central1-idlemmo.cloudfunctions.net/tspa", body: undefined },
        { url: "https://us-central1-idlemmo.cloudfunctions.net/capsc", body: "device_code=d&statusToken=s" },
    ]);
});

test("a huge body or an unreachable game says no", async () => {
    assert.equal((await ask("/apple/status", { body: "x".repeat(1001) })).status, 413);
    globalThis.down = true;
    assert.equal((await ask("/apple/code")).status, 502);
    globalThis.down = false;
});
