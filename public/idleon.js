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

const request = async (url, options) => {
    let response;
    try {
        response = await fetch(url, { cache: "no-store", ...options });
    } catch {
        throw new Error("No connection. Try again.");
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
    if (!refreshToken) throw new Error("You're logged out. Log in again.");
    const { ok, status, body } = await postForm(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
    });
    if (!ok) {
        if (status === 400) {
            logOut();
            throw new Error("Your login ran out. Log in again.");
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
    const [names, save] = await Promise.all([
        request(`https://idlemmo.firebaseio.com/_uid/${uid}.json?auth=${value}`),
        request(`${DOCS}/_data/${uid}`, { headers: { authorization: `Bearer ${value}` } }),
    ]);
    if (save.status === 404) throw new Error("This account has no save. Use the same login as in the game.");
    if (!names.ok || !save.ok) throw new Error("Couldn't read your save. Try again.");
    return { names: Object.values(names.body ?? {}), fields: save.body.fields, savedAt: save.body.updateTime };
};

const readNumber = (field) => Number(field.integerValue ?? field.doubleValue);
export const numberIn = (save, key) => readNumber(save.fields[key]);

// Firestore keeps whole numbers and decimals apart; a key stays the kind the game wrote.
const numberLike = (old, value) =>
    "integerValue" in old && Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value };

/** Writes `numbers` ({ key: number }) over `save`, all at once, and returns the save read back from the server. */
export const writeNumbers = async (save, numbers) => {
    const fields = {};
    for (const [key, value] of Object.entries(numbers)) {
        if (!(key in save.fields)) throw new Error("Your save doesn't have this value. Not saved.");
        if (!Number.isFinite(value)) throw new Error("That isn't a number. Not saved.");
        fields[key] = numberLike(save.fields[key], value);
    }
    const timer = Math.round(numberIn(save, "CloudsaveTimer")) + TIMER_RAISE;
    fields.CloudsaveTimer = numberLike(save.fields.CloudsaveTimer, timer);

    const { value, uid } = await getLogin();
    // Only these keys, and only if nothing was saved since `save` was read.
    const query = new URLSearchParams(Object.keys(fields).map((key) => ["updateMask.fieldPaths", key]));
    query.append("currentDocument.updateTime", save.savedAt);
    const { ok } = await request(`${DOCS}/_data/${uid}?${query}`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${value}`, "content-type": "application/json" },
        body: JSON.stringify({ fields }),
    });
    const after = await readSave();
    if (!ok) {
        // The server also refuses a number that isn't higher than its own, with the same answer as a missing
        // permission, so only the save itself tells an outdated write from a real refusal.
        throw new Error(
            after.savedAt === save.savedAt
                ? "The game's server refused the save. Nothing was changed."
                : "Your save changed in the meantime. Close the game, read it again, then save. Nothing was changed."
        );
    }
    for (const key of Object.keys(fields)) {
        if (numberIn(after, key) !== readNumber(fields[key])) {
            throw new Error("The game saved over your change. Close the game, then try again.");
        }
    }
    return after;
};
