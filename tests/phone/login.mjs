// Google can't be reached while a login waits: the code screen says so, and the login still ends once it can.
import { start } from "./ed.mjs";
const s = await start({ loggedIn: false }); const { page, g, wait, ok, end, text } = s;
g.login = "wait"; await wait(600);
await page.getByRole("button", { name: "Google", exact: true }).tap(); await wait(500);
g.mode = "offline"; await wait(4500);
ok("says Google can't be reached", (await text("#screen")).includes("Can't reach Google"), await text("#screen"));
ok("code still shown", (await text("#screen")).includes("ABC-DEF-GHI"));
g.mode = "ok"; g.login = "ok"; await wait(2500);
ok("login ends once Google answers", (await text("#screen")).includes("SchiKrom1"), await text("#screen"));
await end();
