// What's new: the login line follows the date, home's New line goes once opened or after a week and comes back with a
// newer day, Back goes where you came from, and the page's folds open and close.
import fs from "node:fs";
import { start } from "./ed.mjs";
import { NEWS } from "../../public/news.js";
const s = await start({ loggedIn: false }); const { page, ctx, url, wait, ok, end, text } = s;
const day = (n, from = NEWS[0].date) => new Date(Date.parse(from) + n * 864e5).toISOString().slice(0, 10);
const at = async (n, hash) => { await page.clock.setFixedTime(new Date(`${day(n)}T15:00:00`)); await page.goto(url + hash); await page.reload(); await wait(900); };
const loginLine = async () => (await text(".login-foot__words p:first-child")).trim();
const back = () => page.locator("#dock button", { hasText: "Back" }).tap();
const line = page.locator(".news-line");
const home = async (n) => { await at(n, "#/"); await page.waitForSelector("text=SchiKrom1"); await wait(300); };

// Logged out: the login line says when, in short words.
for (const [n, words] of [[0, "Updated today. What's new"], [1, "Updated yesterday. What's new"], [3, "Updated 3 days ago. What's new"], [10, `Updated ${new Date(`${NEWS[0].date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}. What's new`]]) {
    await at(n, "#/login");
    ok(`login line, day ${n}: ${words}`, (await loginLine()) === words, await loginLine());
}
await at(0, "#/login");
await page.locator(".news-link").tap(); await wait(600);
ok("logged out: What's new opens", (await page.evaluate(() => location.hash)) === "#/news" && (await text("#screen")).includes(NEWS[0].title));
await back(); await wait(600);
ok("logged out: Back goes to login", (await page.evaluate(() => location.hash)) === "#/login");
await page.evaluate(() => localStorage.removeItem("news-seen"));

// Logged in, never opened: the New line, and the always-there entry.
await page.evaluate(() => localStorage.setItem("login", "r"));
await home(1);
ok("home: New line with the day's title", (await line.count()) === 1 && (await line.innerText()).includes(NEWS[0].title), await text("#screen"));
ok("home: What's new entry", (await page.locator("button.entry", { hasText: "What's new" }).count()) === 1);
await home(6);
ok("home: New line on day 6", (await line.count()) === 1);
await home(7);
ok("home: never opened, gone 7 days later", (await line.count()) === 0);
ok("home: entry still there on day 7", (await page.locator("button.entry", { hasText: "What's new" }).count()) === 1);

// Opened from the New line: the page, its folds, and the line gone after.
await home(1);
await line.tap(); await wait(600);
ok("opens What's new", (await page.evaluate(() => location.hash)) === "#/news");
ok("newest day says New", (await page.locator(".news-day .band .news-new").count()) === 1);
ok("bold day summary", (await text(".news-sum")) === NEWS[0].title);
const places = [...new Set(NEWS[0].lines.map((l) => l.split(": ")[0]))];
ok("each place named once", JSON.stringify(await page.locator(".news-day h3").allInnerTexts()) === JSON.stringify(places), await page.locator(".news-day h3").allInnerTexts());
// A short newest day shows whole; only a long one has a rest to open.
if (NEWS[0].lines.length > 6) {
    const shown = await page.locator(".news-day li:visible").count();
    const more = page.locator(".news-more");
    ok(`about 6 lines open (${shown}), the rest under "N more"`, shown <= 6 && shown >= 4 && (await more.innerText()).trim() === `${NEWS[0].lines.length - shown} more`, await more.innerText());
    // Under the page's name, as the tap itself scrolls to the button.
    const under = async () => (await page.locator(".news-day .news-place").first().boundingBox()).y - (await page.locator("#screen h1").boundingBox()).y;
    const firstY = await under();
    await more.tap(); await wait(300);
    ok("N more opens the rest, button gone, nothing above moves", (await page.locator(".news-day li:visible").count()) === NEWS[0].lines.length && (await more.count()) === 0 && (await under()) === firstY);
} else ok("a short day shows whole", (await page.locator(".news-day li:visible").count()) === NEWS[0].lines.length && (await page.locator(".news-more").count()) === 0);
const folds = page.locator(".news-fold .row__main");
ok("older days folded under Earlier", (await text("section.panel:last-of-type .band")) === "Earlier" && (await folds.count()) === NEWS.length - 1 && (await page.locator(".news-in:visible").count()) === 0);
await folds.first().tap(); await wait(300);
ok("a fold opens", (await folds.first().getAttribute("aria-expanded")) === "true" && (await page.locator(".news-in:visible li").count()) === NEWS[1].lines.length);
await folds.first().tap(); await wait(300);
ok("and closes", (await folds.first().getAttribute("aria-expanded")) === "false" && (await page.locator(".news-in:visible").count()) === 0);
await back(); await wait(900);
ok("logged in: Back goes home", (await page.evaluate(() => location.hash)) === "#/" && (await text("#screen")).includes("SchiKrom1"));
ok("opened once: New line gone", (await line.count()) === 0);
await home(2);
ok("still gone after a reload", (await line.count()) === 0);

// From the entry at the bottom, Back goes home too.
await page.locator("button.entry", { hasText: "What's new" }).tap(); await wait(600);
ok("entry opens What's new, seen days don't say New", (await page.evaluate(() => location.hash)) === "#/news" && (await page.locator(".news-new").count()) === 0);
await back(); await wait(900);
ok("Back from the entry goes home", (await page.evaluate(() => location.hash)) === "#/");

// A newer day brings the line back, once, and only it says New.
const newer = { date: day(3), title: "A newer day", lines: ["Pages: a newer line."] };
const src = fs.readFileSync(new URL("../../public/news.js", import.meta.url), "utf8").replace("export const NEWS = [", `export const NEWS = [${JSON.stringify(newer)},`);
await ctx.route(/\/news\.js$/, (route) => route.fulfill({ contentType: "text/javascript", body: src }));
await home(4);
ok("newer day: New line back with its title", (await line.count()) === 1 && (await line.innerText()).includes("A newer day"), await text("#screen"));
await line.tap(); await wait(600);
ok("newer day opens, the day seen before folds under Earlier without New", (await text(".news-sum")) === "A newer day" && (await page.locator(".news-fold .news-new").count()) === 0 && (await folds.count()) === NEWS.length);
await back(); await wait(900);
ok("newer day: gone once opened", (await line.count()) === 0);
await page.unroute(/\/news\.js$/);
ok("no page errors", !s.errors.some((e) => e.startsWith("PAGE")), s.errors);
await end();
