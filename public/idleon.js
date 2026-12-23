// Login and save access for the player's own Idleon account. Everything runs in the browser: the only servers it talks
// to are Google's login, Steam's, and the game's own Firebase project. Errors carry a message written for the player.
import { brokenIn, plain, same, valueIn } from "./draft.js";
import GAME_VERSION from "./game/version.js";

// The game's public web settings and the Google login its desktop version uses; both ship inside the game.
const API_KEY = "AIzaSyAU62kOE6xhSrFqoXQPv6_WHxYilmoUxDk";
const GOOGLE_ID = "267901585099-u6fjd75v6k9gefq7bcokcndv99riir5j";
const GOOGLE_SECRET = "HzoZF-UKUNfFwBuz4vafwsaR";
const ROOT = "projects/idlemmo/databases/(default)/documents";
const DOCS = `https://firestore.googleapis.com/v1/${ROOT}`;
const LOGIN_KEY = "login";

// The game keeps the device's copy when its number is higher than the cloud's. It runs ahead by the seconds since the
// last cloud save, so a week wins even after a lost connection.
const TIMER_RAISE = 604800;

const fail = (message, code) => Object.assign(new Error(message), { code });
// A key that isn't a plain word needs backticks in a list of keys.
const fieldPath = (key) => (/^[A-Za-z_]\w*$/.test(key) ? key : `\`${key}\``);

const request = async (url, options) => {
    let response;
    try {
        // A request a phone froze in the background ends instead of waiting forever.
        response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000), ...options });
    } catch {
        throw fail("No connection. Try again.", "offline");
    }
    return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) };
};
const postForm = (url, fields) => request(url, { method: "POST", body: new URLSearchParams(fields) });

let idToken = null; // { value, uid, endsAt }
const keepLogin = ({ idToken: value, uid, refreshToken, seconds }) => {
    idToken = { value, uid, endsAt: Date.now() + (Number(seconds) - 120) * 1000 };
    localStorage.setItem(LOGIN_KEY, refreshToken);
};

export const isLoggedIn = () => localStorage.getItem(LOGIN_KEY) !== null;

export const logOut = () => {
    idToken = null;
    localStorage.removeItem(LOGIN_KEY);
};

const getLogin = async () => {
    if (idToken && Date.now() < idToken.endsAt) return idToken;
    const refreshToken = localStorage.getItem(LOGIN_KEY);
    if (!refreshToken) throw fail("You're logged out. Log in again.", "login");
    const { ok, status, body } = await postForm(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
    });
    if (!ok) {
        if (status === 400) {
            logOut();
            throw fail("Your login ran out. Log in again.", "login");
        }
        throw new Error("Couldn't reach the login server. Try again.");
    }
    keepLogin({
        idToken: body.id_token,
        uid: body.user_id,
        refreshToken: body.refresh_token,
        seconds: body.expires_in,
    });
    return idToken;
};

/** Starts a Google login: the player types `userCode` on Google's page while `checkGoogleLogin` is asked again. */
export const startGoogleLogin = async () => {
    const { ok, body } = await postForm("https://oauth2.googleapis.com/device/code", {
        client_id: GOOGLE_ID,
        scope: "email profile",
    });
    if (!ok) throw new Error("Google login isn't working right now. Try again later.");
    return {
        deviceCode: body.device_code,
        userCode: body.user_code,
        url: body.verification_url ?? body.verification_uri,
        interval: body.interval ?? 5,
        endsAt: Date.now() + body.expires_in * 1000,
    };
};

/** One check of a started login: "waiting", "slower" (ask less often) or "done". */
export const checkGoogleLogin = async ({ deviceCode, endsAt }) => {
    if (Date.now() > endsAt) throw new Error("The code ran out. Start again.");
    const { ok, body } = await postForm("https://oauth2.googleapis.com/token", {
        client_id: GOOGLE_ID,
        client_secret: GOOGLE_SECRET,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    if (!ok) {
        if (body?.error === "authorization_pending") return "waiting";
        if (body?.error === "slow_down") return "slower";
        if (body?.error === "access_denied") throw new Error("Login was cancelled. Start again.");
        throw new Error("Google didn't accept the code. Start again.");
    }
    await signIn(
        "signInWithIdp",
        {
            postBody: new URLSearchParams({ id_token: body.id_token, providerId: "google.com" }).toString(),
            requestUri: "http://localhost",
            // A login the player never used in the game must not make a new, empty account.
            autoCreate: false,
        },
        (why) => /USER_NOT_FOUND|EMAIL_NOT_FOUND/.test(why) && "No Idleon account uses this Google login. Use the same login as in the game."
    );
    return "done";
};

/* Ends every way of logging in: the game's server swaps what the player brought for a login. `refused` turns its
   reason into the player's words, or gives nothing for the usual one. */
const signIn = async (way, fields, refused) => {
    const login = await request(`https://identitytoolkit.googleapis.com/v1/accounts:${way}?key=${API_KEY}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...fields, returnSecureToken: true }),
    });
    if (!login.ok || !login.body?.idToken) {
        const why = login.body?.error?.message ?? "";
        if (/TOO_MANY_ATTEMPTS/.test(why)) throw new Error("Too many tries. Wait a few minutes, then try again.");
        if (/USER_DISABLED/.test(why)) throw new Error("The game has turned this account off.");
        throw new Error(refused(why) || "The game's server refused this login. Try again later.");
    }
    keepLogin({
        idToken: login.body.idToken,
        // A Steam login's answer doesn't name the account; the login itself does.
        uid: login.body.localId ?? accountOf(login.body.idToken),
        refreshToken: login.body.refreshToken,
        seconds: login.body.expiresIn,
    });
};
const accountOf = (token) => JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).user_id;

/** Logs in with the email and password the player uses in the game. They go to the game's server only. */
export const emailLogin = (email, password) =>
    signIn(
        "signInWithPassword",
        { email: email.trim(), password },
        (why) => /INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_EMAIL|MISSING_PASSWORD/.test(why) && "Wrong email or password. Use the same as in the game."
    );

/**
 * Starts an Apple login: the player logs in on Apple's page (`url`) while `checkAppleLogin` is asked again. Apple
 * answers the game, not us, and the game's two services are asked through this site's own relay (worker.js).
 */
export const startAppleLogin = async () => {
    const { ok, body } = await request("/apple/code", { method: "POST" });
    if (!ok || !body?.device_code) throw new Error("Apple login isn't working right now. Try again later.");
    return {
        way: "apple",
        deviceCode: body.device_code,
        statusToken: body.statusToken,
        url: `https://appleid.apple.com/auth/authorize?${new URLSearchParams({
            client_id: "com.lavaflame.idleon.service.signin",
            nonce: body.h_nonce,
            redirect_uri: "https://us-central1-idlemmo.cloudfunctions.net/xapsi",
            response_mode: "form_post",
            response_type: "code id_token",
            scope: "email",
            code: body.device_code,
            state: body.statusToken,
        })}`,
        interval: 3,
        // ponytail: Apple doesn't say how long a start lasts; 10 minutes is enough to log in.
        endsAt: Date.now() + 600000,
    };
};

/** One check of a started Apple login: "waiting" or "done". */
export const checkAppleLogin = async ({ deviceCode, statusToken, endsAt }) => {
    if (Date.now() > endsAt) throw new Error("The login ran out. Start again.");
    const { ok, body } = await request("/apple/status", {
        method: "POST",
        body: new URLSearchParams({ device_code: deviceCode, statusToken }),
    });
    if (!ok) throw new Error("Apple login stopped. Start again.");
    if (!body?.id_token) return "waiting";
    await signIn(
        "signInWithIdp",
        {
            postBody: new URLSearchParams({ id_token: body.id_token, nonce: body.nonce, providerId: "apple.com" }).toString(),
            requestUri: "http://localhost",
            autoCreate: false,
        },
        (why) => /USER_NOT_FOUND|EMAIL_NOT_FOUND/.test(why) && "No Idleon account uses this Apple login. Use the same login as in the game."
    );
    return "done";
};

/* Steam sends the player back to the game's own page only, so the player brings that page's address here. */
const STEAM_PAGE = "https://www.legendsofidleon.com/steamsso/";
export const STEAM_LOGIN = `https://steamcommunity.com/openid/login?${new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.return_to": STEAM_PAGE,
    "openid.realm": STEAM_PAGE,
    "openid.mode": "checkid_setup",
})}`;

/** Logs in with the address of the page Steam sent the player to. Each address works once. */
export const steamLogin = async (pasted) => {
    let address = pasted.trim();
    // Phones hide the start of the address, so a copy can come without it.
    if (/^(www\.)?legendsofidleon\.com\/steamsso\//.test(address)) address = `https://www.${address.replace(/^www\./, "")}`;
    if (!address.startsWith(STEAM_PAGE)) throw new Error("That's not the page Steam sent you to. Copy its whole address.");
    const fields = new URL(address).searchParams;
    const claimedId = fields.get("openid.claimed_id")?.match(/\/(\d+)$/)?.[1];
    const parts = ["openid.response_nonce", "openid.sig", "openid.signed"].map((key) => fields.get(key));
    if (!claimedId || parts.some((part) => !part)) throw new Error("The address is cut off. Copy all of it.");
    const [nonce, sig, signed] = parts;
    const { ok, body } = await request("https://us-central1-idlemmo.cloudfunctions.net/asil", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data: { claimedId, nonce, assocHandle: fields.get("openid.assoc_handle"), sig, signed } }),
    });
    if (!ok) throw new Error("The game's server refused this login. Try again later.");
    if (typeof body?.result !== "string" || !body.result) {
        throw new Error("This address was used already or is too old. Log in on Steam again.");
    }
    await signIn("signInWithCustomToken", { token: body.result }, () => "");
};

/** The account's save as the server holds it: character names, raw fields, and when it was last saved. */
export const readSave = async () => {
    const { value, uid } = await getLogin();
    const [names, save, companions] = await Promise.all([
        request(`https://idlemmo.firebaseio.com/_uid/${uid}.json?auth=${value}`),
        request(`${DOCS}/_data/${uid}`, { headers: { authorization: `Bearer ${value}` } }),
        // Only for the highest levels some pets raise: without them those are a bit lower, nothing else.
        request(`https://idlemmo.firebaseio.com/_comp/${uid}.json?auth=${value}`).catch(() => ({ ok: false })),
    ]);
    if (save.status === 404) throw fail("This account has no save. Use the same login as in the game.", "no-save");
    if (!names.ok || !save.ok) throw new Error("Couldn't read your save. Try again.");
    return {
        uid,
        names: Object.values(names.body ?? {}),
        fields: save.body.fields,
        savedAt: save.body.updateTime,
        pets: companions.ok ? petsOf(companions.body) : {},
    };
};

/* The server's pet list: "number,…,level" for each pet the account has. */
const petsOf = (body) => {
    const pets = {};
    for (const entry of Array.isArray(body?.l) ? body.l : []) {
        const [id, , , , level] = String(entry).split(",").map(Number);
        if (Number.isInteger(id)) pets[id] = Math.max(pets[id] ?? 0, level || 0);
    }
    return pets;
};

const readNumber = (field) => Number(field?.integerValue ?? field?.doubleValue);
export const numberIn = (save, key) => readNumber(save.fields[key]);

// Purchases, server counts and the game's own bookkeeping: never written, whatever a page asks for.
const NEVER = /^(bun_|ban_|bon_|bin_|ServerGems|GemsPacksPurchased|CSver|DoOnceREAL|CharSAVED_|TimeAway|PTimeAway_)/;
/** The keys the editor never writes: also left out when a backup goes back in. */
export const neverWritten = (key) => NEVER.test(key) || key === "CloudsaveTimer";
// The server gives a map's fields back in its own order.
const inOrder = (value) =>
    Array.isArray(value)
        ? value.map(inOrder)
        : value && typeof value === "object"
          ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, inOrder(value[key])]))
          : value;
const isSame = (a, b) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));

/*
 * One write of these keys, all or nothing, and only if nothing was saved since `savedAt`. The usual way names each key in
 * the web address. A whole save has over 500 of them, 18,000 characters, which not every server or phone network takes, so
 * a large one sends the names in the body (Firestore's commit).
 * ponytail: two ways only until commit is proven on a real account; then it can take every save.
 */
const LONG = 6000;
const send = ({ uid, value, savedAt, fields }) => {
    const headers = { authorization: `Bearer ${value}`, "content-type": "application/json" };
    const fieldPaths = Object.keys(fields).map(fieldPath);
    const query = new URLSearchParams(fieldPaths.map((path) => ["updateMask.fieldPaths", path]));
    query.append("currentDocument.updateTime", savedAt);
    if (String(query).length <= LONG) return request(`${DOCS}/_data/${uid}?${query}`, { method: "PATCH", headers, body: JSON.stringify({ fields }) });
    const write = { update: { name: `${ROOT}/_data/${uid}`, fields }, updateMask: { fieldPaths }, currentDocument: { updateTime: savedAt } };
    // Most of a megabyte: more time than a small one on a slow phone.
    return request(`${DOCS}:commit`, { method: "POST", headers, body: JSON.stringify({ writes: [write] }), signal: AbortSignal.timeout(90000) });
};

/**
 * Writes `changed` ({ key: raw value }) over `save`, all at once, and returns the save read back from the server.
 * An error's `code` says what is known: "changed" and "refused", nothing was saved; "unsure", the answer got lost.
 */
export const writeFields = async (save, changed) => {
    for (const key of Object.keys(changed)) {
        if (NEVER.test(key) || key === "CloudsaveTimer" || !(key in save.fields))
            throw fail(`The editor never changes ${key}. Nothing was saved.`, "refused");
    }
    // A save from a newer game than the lists the editor was made from (tools/game-lists.mjs) may hold what it can't know.
    if (Number(plain(save.fields.OptLacc)?.[241]) > GAME_VERSION)
        throw fail("Idleon updated. The editor needs an update first. Nothing was saved.", "refused");
    const broken = brokenIn(save.fields, changed);
    if (broken) throw fail(`${broken} Nothing was saved.`, "refused");
    const timer = Math.round(numberIn(save, "CloudsaveTimer")) + TIMER_RAISE;
    if (!Number.isSafeInteger(timer)) throw fail("This save has no save number. Nothing was saved.", "refused");
    const fields = {
        ...changed,
        CloudsaveTimer:
            "integerValue" in save.fields.CloudsaveTimer ? { integerValue: String(timer) } : { doubleValue: timer },
    };

    const { value, uid } = await getLogin();
    let ok;
    let after;
    try {
        ({ ok } = await send({ uid, value, savedAt: save.savedAt, fields }));
        after = await readSave();
    } catch {
        throw fail("The connection dropped while saving. Try again to check.", "unsure");
    }
    if (!ok) {
        // The server also refuses a number that isn't higher than its own, with the same answer as a missing
        // permission, so only the save itself tells an outdated write from a real refusal.
        if (after.savedAt === save.savedAt)
            throw fail("The game's server refused the save. Nothing was changed.", "refused");
        throw fail("Your save changed in the meantime.", "changed");
    }
    for (const key of Object.keys(fields))
        if (!isSame(after.fields[key], fields[key])) throw fail("The game saved over your changes.", "changed");
    return after;
};

/**
 * Looks again for a few minutes after saving, whether an open game wrote its old save over it. `before` is the save as it
 * was, `after` what writeFields gave back, `keys` what was written. Only asks when the save last changed, and reads all of
 * it once that moved. A game opened since saves too, with new values: only keys that are back at their old value, or a
 * save number below ours, say it was an old one.
 * Resolves to { state: "kept" | "overwritten" | "unsure", keys, save }: "unsure" when the last look didn't get through,
 * `keys` are the ones that went back. `signal` stops it early ("stopped").
 */
export const watchSave = async (before, after, keys, { minutes = 5, every = 30000, signal } = {}) => {
    let seen = after.savedAt;
    let looked = false;
    const raised = numberIn(after, "CloudsaveTimer");
    const changed = keys.filter((key) => !isSame(before.fields[key], after.fields[key]));
    for (let left = Math.ceil((minutes * 60000) / every); left; left--) {
        await new Promise((done) => {
            const timer = setTimeout(done, every);
            signal?.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
        });
        if (signal?.aborted) return { state: "stopped", keys: [] };
        try {
            const { value, uid } = await getLogin();
            // Another account is logged in by now: nothing to say about this one.
            if (uid !== after.uid) return { state: "stopped", keys: [] };
            const { ok, body } = await request(`${DOCS}/_data/${uid}?mask.fieldPaths=CloudsaveTimer`, { headers: { authorization: `Bearer ${value}` } });
            looked = ok;
            if (!ok || body.updateTime === seen) continue;
            const save = await readSave();
            const back = changed.filter((key) => key in save.fields && same(valueIn(save.fields[key]), valueIn(before.fields[key]), false));
            if (back.length || numberIn(save, "CloudsaveTimer") < raised) return { state: "overwritten", keys: back, save };
            seen = save.savedAt;
        } catch {
            looked = false;
        }
    }
    return { state: looked ? "kept" : "unsure", keys: [] };
};
