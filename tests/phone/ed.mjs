// Editor on a fake game server holding a copy of SchiKrom's save. Exports a session; run steps from other files.
import fs from "node:fs"; import http from "node:http"; import path from "node:path";
import { chromium } from "playwright-core"; import { fileURLToPath } from "node:url";
const PUB = fileURLToPath(new URL("../../public", import.meta.url));
// A real save stays out of the repo: SAVES names a folder of saved copies (the newest is used).
const B = (process.env.SAVES ?? fileURLToPath(new URL("../../../.scratch/save-editor/data/backups/", import.meta.url))).replace(/[\\/]?$/, "/");
const csp = fs.readFileSync(PUB + "/_headers", "utf8").match(/Content-Security-Policy: (.*)/)[1];
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
/* The game's servers for the save in `g`: what they answer to one request (preview.mjs has them without a test browser). */
export const newestSave = () => JSON.parse(fs.readFileSync(B + fs.readdirSync(B).pop(), "utf8"));
export const makeGame = (fields, names) => {
    const g = { fields, updateTime: "2026-12-17T18:00:00.000001Z", n: 1, patches: [], mode: "ok", names, login: "ok", steamUsed: 0 };
    g.bump = () => (g.updateTime = `2026-12-17T18:00:00.0001${String(++g.n).padStart(2, "0")}Z`);
    return g;
};
// The site's own Apple relay (worker.js): "done" once the player has logged in on Apple's page.
export const answerApple = (g, route) => {
    if (g.apple === "down") return json(route, {}, 502);
    if (route.request().url().endsWith("/code")) return json(route, { device_code: "ad", h_nonce: "hn", statusToken: "st" });
    g.appleAsked = route.request().postData();
    return json(route, g.apple === "done" ? { id_token: "ai", nonce: "rn" } : { nonce: "rn" });
};
export const answerGame = (g, route) => {
    const q = route.request(), u = q.url();
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (g.mode === "offline") return route.abort();
    if (u.includes("device/code")) return json(route, { device_code: "d", user_code: "ABC-DEF-GHI", verification_url: "https://www.google.com/device", interval: 1, expires_in: 1800 });
    if (u.includes("oauth2.googleapis.com/token")) return g.login === "wait" ? json(route, { error: "authorization_pending" }, 428) : json(route, { id_token: "x" });
    if (u.includes("signInWithIdp")) g.idp = q.postData();
    if (u.includes("signInWithIdp")) return json(route, { idToken: "t", localId: "u1", refreshToken: "r", expiresIn: "3600" });
    // Email: "right" is the password; Steam: an address signed "good" works once.
    if (u.includes("signInWithPassword")) return g.login === "many" ? json(route, { error: { message: "TOO_MANY_ATTEMPTS_TRY_LATER" } }, 400) : JSON.parse(q.postData()).password === "right" ? json(route, { idToken: "t", localId: "u1", refreshToken: "r", expiresIn: "3600" }) : json(route, { error: { message: "INVALID_LOGIN_CREDENTIALS" } }, 400);
    if (u.includes("/asil")) { g.asil = JSON.parse(q.postData()).data; return json(route, { result: g.asil.sig === "good" && !g.steamUsed++ ? "ct" : {} }); }
    if (u.includes("signInWithCustomToken")) return JSON.parse(q.postData()).token === "ct" ? json(route, { idToken: "h." + Buffer.from(JSON.stringify({ user_id: "u1" })).toString("base64url") + ".s", refreshToken: "r", expiresIn: "3600" }) : json(route, {}, 400); // like the real one: no localId
    if (u.includes("securetoken")) return g.login === "dead" ? json(route, {}, 400) : json(route, { id_token: "t", user_id: "u1", refresh_token: "r", expires_in: "3600" });
    // Only the logged-in account's save is there.
    if (!/\/_uid\/u1\.json|\/_data\/u1|\/_comp\/u1\.json/.test(u)) return json(route, {}, 404);
    if (u.includes("/_uid/")) return json(route, g.names);
    if (q.method() !== "PATCH") return json(route, { fields: g.fields, updateTime: g.updateTime });
    const p = new URL(u).searchParams;
    if (p.get("currentDocument.updateTime") !== g.updateTime) return json(route, {}, 400);
    if (g.mode === "refuse") return json(route, {}, 403);
    if (g.mode === "full") return json(route, {}, 500);
    const { fields } = q.postDataJSON();
    g.patches.push({ mask: p.getAll("updateMask.fieldPaths"), fields });
    g.fields = { ...g.fields, ...fields }; g.bump();
    if (g.mode === "lost") { g.mode = "offline"; return route.abort(); }
    return json(route, {});
};
// `realLogin`: a refresh token; the editor then talks to the game's real servers with it (roundtrip.mjs), nothing fake.
// `device`: other browser settings than the phone's (a desktop screenshot).
export async function start({ loggedIn = true, names = ["SchiKrom1", "SchiKrom2"], realLogin, device } = {}) {
    const server = http.createServer((q, r) => {
        const f = path.join(PUB, q.url.split("?")[0] === "/" ? "index.html" : decodeURIComponent(q.url.split("?")[0]));
        if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { "content-type": types[path.extname(f)] ?? "text/plain", "content-security-policy": csp }); r.end(fs.readFileSync(f));
    }).listen(Number(process.env.PORT ?? 0));
    await new Promise((d) => server.on("listening", d));
    const url = `http://localhost:${server.address().port}/`;
    const g = makeGame(realLogin ? {} : newestSave(), names);
    const browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
    const ctx = await browser.newContext(device ?? { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true });
    await ctx.route(/\/apple\/(code|status)$/, (route) => answerApple(g, route));
    await ctx.route(/googleapis\.com|firebaseio\.com|cloudfunctions\.net/, (route) => (realLogin ? route.continue() : answerGame(g, route)));
    const page = await ctx.newPage(); page.setDefaultTimeout(5000);
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text())); page.on("pageerror", (e) => errors.push("PAGE " + e.message));
    await new Promise((d) => setTimeout(d, 4000)); // Helium reloads its first page
    await page.goto(url);
    if (loggedIn) { await page.evaluate((token) => localStorage.setItem("login", token), realLogin ?? "r"); await page.reload(); }
    const shot = (name) => page.screenshot({ path: `e-${name}.png` });
    const wait = (ms) => page.waitForTimeout(ms);
    const row = (title) => page.locator("#pages .row:visible", { hasText: title }).first();
    // A page's names, and what the pressed one shows: its number (the one under a word), its switch, its buttons.
    const tile = (name) => page.locator("#pages .press-tile:visible", { has: page.locator(".press-tile__name", { hasText: name }) }).first();
    const side = page.locator(".press-side:visible");
    const one = page.locator(".press-side__one:visible");
    const press = async (name) => { await tile(name).tap(); await wait(300); };
    const field = (word) => (word ? one.locator(".press-number", { has: page.locator(".press-field__word", { hasText: word }) }).last() : one).locator(".field__input").first();
    const unpress = async () => { if (await side.count()) await side.getByRole("button", { name: "Close", exact: true }).tap(); await wait(250); };
    const text = (sel) => page.locator(sel).innerText();
    let bad = 0;
    const ok = (name, pass, more = "") => { if (!pass) bad++; console.log(pass ? "PASS" : "FAIL", name, pass ? "" : more); };
    const end = async () => { if (errors.length) console.log("console errors:", [...new Set(errors)].slice(0, 8)); await browser.close(); server.close(); console.log(bad ? bad + " FAILED" : "all ok"); if (bad) process.exitCode = 1; };
    return { page, ctx, g, url, shot, wait, row, tile, side, one, press, unpress, field, text, ok, end, errors };
}
