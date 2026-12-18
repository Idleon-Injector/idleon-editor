// Login and save access for the player's own Idleon account. Everything runs in the browser: the only servers it talks
// to are Google's login and the game's own Firebase project. Errors carry a message written for the player.

// The game's public web settings and the Google login its desktop version uses; both ship inside the game.
const API_KEY = "AIzaSyAU62kOE6xhSrFqoXQPv6_WHxYilmoUxDk";
const GOOGLE_ID = "267901585099-u6fjd75v6k9gefq7bcokcndv99riir5j";
const GOOGLE_SECRET = "HzoZF-UKUNfFwBuz4vafwsaR";
const DOCS = "https://firestore.googleapis.com/v1/projects/idlemmo/databases/(default)/documents";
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
        response = await fetch(url, { cache: "no-store", ...options });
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
    const login = await request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${API_KEY}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            postBody: new URLSearchParams({ id_token: body.id_token, providerId: "google.com" }).toString(),
            requestUri: "http://localhost",
            returnSecureToken: true,
            // A login the player never used in the game must not make a new, empty account.
            autoCreate: false,
        }),
    });
    if (!login.ok || !login.body?.idToken) {
        const missing = /USER_NOT_FOUND|EMAIL_NOT_FOUND/.test(login.body?.error?.message ?? "");
        throw new Error(
            missing
                ? "No Idleon account uses this Google login. Use the same login as in the game."
                : "The game's server refused this login. Try again later."
        );
    }
    keepLogin({
        idToken: login.body.idToken,
        uid: login.body.localId,
        refreshToken: login.body.refreshToken,
        seconds: login.body.expiresIn,
    });
    return "done";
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
    if (save.status === 404) throw new Error("This account has no save. Use the same login as in the game.");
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
const NEVER = /^(bun_|ban_|bon_|bin_|ServerGems|CSver|DoOnceREAL|CharSAVED_|TimeAway|PTimeAway_)/;
/** The keys the editor never writes: also left out when a backup goes back in. */
export const neverWritten = (key) => NEVER.test(key) || key === "CloudsaveTimer";
// The packs the game has handed out: one more may come, none goes.
const onlyAdds = (before, after) => {
    const [had, has] = [before, after].map((raw) => JSON.parse(raw?.stringValue ?? "{}"));
    return Object.entries(had).every(([code, got]) => Number(got) !== 1 || Number(has[code]) === 1);
};

// The server gives a map's fields back in its own order.
const inOrder = (value) =>
    Array.isArray(value)
        ? value.map(inOrder)
        : value && typeof value === "object"
          ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, inOrder(value[key])]))
          : value;
const isSame = (a, b) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));

/**
 * Writes `changed` ({ key: raw value }) over `save`, all at once, and returns the save read back from the server.
 * An error's `code` says what is known: "changed" and "refused", nothing was saved; "unsure", the answer got lost.
 */
export const writeFields = async (save, changed) => {
    for (const key of Object.keys(changed)) {
        if (NEVER.test(key) || key === "CloudsaveTimer" || !(key in save.fields))
            throw fail(`The editor never changes ${key}. Nothing was saved.`, "refused");
        if (key === "BundlesReceived" && !onlyAdds(save.fields[key], changed[key]))
            throw fail("The editor never takes a pack away. Nothing was saved.", "refused");
    }
    const timer = Math.round(numberIn(save, "CloudsaveTimer")) + TIMER_RAISE;
    if (!Number.isSafeInteger(timer)) throw fail("This save has no save number. Nothing was saved.", "refused");
    const fields = {
        ...changed,
        CloudsaveTimer:
            "integerValue" in save.fields.CloudsaveTimer ? { integerValue: String(timer) } : { doubleValue: timer },
    };

    const { value, uid } = await getLogin();
    // Only these keys, and only if nothing was saved since `save` was read.
    const query = new URLSearchParams(Object.keys(fields).map((key) => ["updateMask.fieldPaths", fieldPath(key)]));
    query.append("currentDocument.updateTime", save.savedAt);
    let ok;
    let after;
    try {
        ({ ok } = await request(`${DOCS}/_data/${uid}?${query}`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${value}`, "content-type": "application/json" },
            body: JSON.stringify({ fields }),
        }));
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
