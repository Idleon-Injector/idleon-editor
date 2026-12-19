// Email and Steam logins: wrong answers are said and can be tried again, the right one opens the account.
import { start } from "./ed.mjs";
const screen = (s) => s.text("#screen");
const typeIn = async (page, label, value) => page.getByLabel(label).fill(value);
const logIn = (page) => page.locator("form .btn--main").tap();

{
    const s = await start({ loggedIn: false }); const { page, g, wait, ok, end } = s;
    let sent = 0;
    page.on("request", (q) => q.url().includes("signInWithPassword") && sent++);
    await wait(600);
    ok("four logins offered", (await page.locator(".ways .btn").count()) === 4);
    await page.screenshot({ path: "logins-ways.png" });
    await page.getByRole("button", { name: "Email", exact: true }).tap(); await wait(200);
    await page.screenshot({ path: "logins-email.png" });
    await logIn(page); await wait(300);
    ok("empty fields send nothing", sent === 0 && (await screen(s)).includes("Email login"));
    await typeIn(page, "Email", "  player@example.com "); await typeIn(page, "Password", "nope");
    await logIn(page); await wait(500);
    ok("wrong password said", (await screen(s)).includes("Wrong email or password"), await screen(s));
    ok("typed email kept", (await page.getByLabel("Email").inputValue()).includes("player@example.com"));
    ok("button back to Log in", (await page.locator("form .btn--main").textContent()) === "Log in" && !(await page.locator("form .btn--main").isDisabled()));
    g.login = "many"; await logIn(page); await wait(500);
    ok("too many tries said", (await screen(s)).includes("Too many tries"), await screen(s));
    g.login = "ok"; g.mode = "offline"; await logIn(page); await wait(500);
    ok("no connection said", (await screen(s)).includes("No connection"), await screen(s));
    g.mode = "ok"; await typeIn(page, "Password", "right"); sent = 0;
    await page.getByLabel("Password").press("Enter"); await page.getByLabel("Password").press("Enter").catch(() => {});
    await wait(1500);
    ok("Enter logs in, once", sent === 1, sent);
    ok("account opens", (await screen(s)).includes("SchiKrom1"), await screen(s));
    await end();
}
{
    const s = await start({ loggedIn: false }); const { page, g, wait, ok, end } = s;
    await wait(600);
    await page.getByRole("button", { name: "Steam", exact: true }).tap(); await wait(200);
    ok("Open Steam goes to Steam's login for the game's page", ((await page.getByRole("link", { name: "Open Steam" }).getAttribute("href")) ?? "").startsWith("https://steamcommunity.com/openid/login?") && (await page.getByRole("link", { name: "Open Steam" }).getAttribute("href")).includes("legendsofidleon.com%2Fsteamsso%2F"));
    await page.screenshot({ path: "logins-steam.png" });
    await page.getByRole("button", { name: "Other logins" }).tap(); await wait(200);
    ok("Other logins goes back", (await page.locator(".ways .btn").count()) === 4);
    await page.getByRole("button", { name: "Steam", exact: true }).tap(); await wait(200);
    const field = "The address Steam sent you to";
    await typeIn(page, field, "hello"); await logIn(page); await wait(300);
    ok("another address refused", (await screen(s)).includes("not the page Steam sent you to"), await screen(s));
    await typeIn(page, field, "www.legendsofidleon.com/steamsso/?openid.claimed_id=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F7656"); await logIn(page); await wait(300);
    ok("cut-off address said", (await screen(s)).includes("cut off"), await screen(s));
    const address = "legendsofidleon.com/steamsso/?openid.ns=x&openid.claimed_id=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F76561190000000001&openid.response_nonce=n1&openid.assoc_handle=1234567890&openid.signed=signed%2Cop_endpoint&openid.sig=good";
    await typeIn(page, field, address); await logIn(page); await wait(1500);
    ok("game's server gets the Steam parts", g.asil?.claimedId === "76561190000000001" && g.asil.nonce === "n1" && g.asil.assocHandle === "1234567890" && g.asil.signed === "signed,op_endpoint", JSON.stringify(g.asil));
    ok("address without https logs in", (await screen(s)).includes("SchiKrom1"), await screen(s));
    await end();
}
{
    const s = await start({ loggedIn: false }); const { page, g, wait, ok, end } = s;
    g.steamUsed = 1; await wait(600);
    await page.getByRole("button", { name: "Steam", exact: true }).tap(); await wait(200);
    await typeIn(page, "The address Steam sent you to", "https://www.legendsofidleon.com/steamsso/?openid.claimed_id=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F1&openid.response_nonce=n&openid.signed=s&openid.sig=good");
    await logIn(page); await wait(800);
    ok("used address said", (await screen(s)).includes("used already"), await screen(s));
    await end();
}
{
    // Apple: the start fails once and can be tried again; then Apple's page is opened and the login ends when it's done.
    const s = await start({ loggedIn: false }); const { page, g, wait, ok, end } = s;
    await wait(600);
    const apple = page.getByRole("button", { name: "Apple", exact: true });
    ok("Apple offered", (await page.locator(".ways .btn").count()) === 4);
    g.apple = "down"; await apple.locator("span").last().tap(); await wait(500);
    ok("a failed start is said", (await screen(s)).includes("Apple login isn't working"), await screen(s));
    ok("Apple can be tapped again", !(await apple.isDisabled()));
    g.apple = "wait"; await apple.tap(); await wait(500);
    const href = (await page.getByRole("link", { name: "Open Apple" }).getAttribute("href")) ?? "";
    ok("Open Apple goes to Apple for the game", href.startsWith("https://appleid.apple.com/auth/authorize?") && href.includes("nonce=hn") && href.includes("state=st") && href.includes("com.lavaflame.idleon.service.signin"), href);
    await page.screenshot({ path: "logins-apple.png" });
    await wait(3500);
    ok("waits while the player is on Apple", (await screen(s)).includes("Apple login") && g.appleAsked === "device_code=ad&statusToken=st", g.appleAsked);
    g.apple = "done"; await wait(4000);
    ok("game's server gets Apple's login with its nonce", /id_token=ai/.test(g.idp) && /nonce=rn/.test(g.idp) && /providerId=apple\.com/.test(g.idp), g.idp);
    ok("account opens", (await screen(s)).includes("SchiKrom1"), await screen(s));
    await end();
}
