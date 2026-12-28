// The editor in your own browser, on the tests' fake game server with the test save loaded: node preview.mjs
// Nothing reaches the game: every address of its servers and logins is swapped for this one, and the page may only
// connect to this one. What you save is kept until this stops.
import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { answerApple, answerGame, makeGame, newestSave } from "./ed.mjs";

const PORT = Number(process.env.PORT ?? 8230);
const PUB = fileURLToPath(new URL("../../public", import.meta.url));
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const csp = fs.readFileSync(PUB + "/_headers", "utf8").match(/Content-Security-Policy: (.*)/)[1].replace(/connect-src [^;]*/, "connect-src 'self'");
const save = newestSave();
const g = makeGame(save, Array.from({ length: Object.keys(save).filter((key) => /^Lv0_\d+$/.test(key)).length }, (_, i) => `Character${i + 1}`));

http.createServer(async (q, r) => {
    const url = new URL(q.url, `http://localhost:${PORT}`);
    const send = (status, headers, body) => (r.writeHead(status, { "cache-control": "no-store", ...headers }), r.end(body));
    const isApple = /^\/apple\/(code|status)$/.test(url.pathname);
    if (isApple || url.pathname.startsWith("/fake/")) {
        let sent = "";
        for await (const part of q) sent += part;
        const request = { method: () => q.method, url: () => q.url.replace("/fake/", "https://"), postData: () => sent, postDataJSON: () => JSON.parse(sent) };
        const route = { request: () => request, abort: () => r.destroy(), fulfill: ({ status, body = "" }) => send(status, { "content-type": "application/json" }, body) };
        return isApple ? answerApple(g, route) : answerGame(g, route);
    }
    const file = path.join(PUB, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname));
    if (!file.startsWith(PUB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, {}, "");
    let body = fs.readFileSync(file);
    // Logged in from the start, and no login or game address left.
    if (url.pathname === "/idleon.js") body = 'localStorage.getItem("login") ?? localStorage.setItem("login", "r");\n' + String(body).replaceAll("https://", `http://localhost:${PORT}/fake/`);
    send(200, { "content-type": types[path.extname(file)] ?? "text/plain", "content-security-policy": csp }, body);
}).listen(PORT, "127.0.0.1", () => console.log(`Open http://localhost:${PORT}/ (Ctrl+C stops it)`));
