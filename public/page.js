// The bare test page: proves login, reading and saving on a phone. Not the editor.
import {
    checkGoogleLogin,
    isLoggedIn,
    logOut,
    numberIn,
    readSave,
    startGoogleLogin,
    writeNumbers,
} from "./idleon.js";

const PENDING_KEY = "pending-login";
const el = (id) => document.getElementById(id);
const say = (text) => (el("message").textContent = text);
let save = null;
let nextCheck = 0;
let checking = false;

const show = () => {
    const pending = sessionStorage.getItem(PENDING_KEY);
    el("login").hidden = isLoggedIn();
    el("google").hidden = Boolean(pending);
    el("code-step").hidden = !pending;
    el("account").hidden = !isLoggedIn() || !save;
    if (pending) {
        const { userCode, url } = JSON.parse(pending);
        el("code").textContent = userCode;
        el("open").href = url;
    }
    if (!save) return;
    el("names").textContent = save.names.join(", ");
    el("coins").textContent = numberIn(save, "MoneyBANK").toLocaleString("en-US");
    el("saved").textContent = new Date(save.savedAt).toLocaleTimeString();
};

// Runs one thing at a time, with every button off until it ends, and says what went wrong.
const run = async (task) => {
    const buttons = [...document.querySelectorAll("button")];
    if (buttons[0].disabled) return;
    buttons.forEach((button) => (button.disabled = true));
    say("Working…");
    try {
        say((await task()) ?? "");
    } catch (error) {
        say(error.message);
    } finally {
        buttons.forEach((button) => (button.disabled = false));
        show();
    }
};

const load = async () => {
    save = null;
    const read = await readSave();
    if (!read.names.length || !read.names.every((name) => /^SchiKrom/i.test(name))) {
        logOut();
        throw new Error("This page only works with the SchiKrom test account. You're logged out again.");
    }
    save = read;
};

const checkPending = async () => {
    clearTimeout(nextCheck);
    const stored = sessionStorage.getItem(PENDING_KEY);
    if (!stored || checking) return;
    checking = true;
    const pending = JSON.parse(stored);
    try {
        const state = await checkGoogleLogin(pending);
        if (state === "done") {
            sessionStorage.removeItem(PENDING_KEY);
            await run(load);
            return;
        }
        if (state === "slower") {
            pending.interval += 5;
            sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
        }
        say("");
    } catch (error) {
        say(error.message);
        // A lost connection passes; any other answer ends this code.
        if (!error.message.startsWith("No connection")) {
            sessionStorage.removeItem(PENDING_KEY);
            show();
            return;
        }
    } finally {
        checking = false;
    }
    nextCheck = setTimeout(checkPending, pending.interval * 1000);
};

el("google").onclick = () =>
    run(async () => {
        const pending = await startGoogleLogin();
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
        nextCheck = setTimeout(checkPending, pending.interval * 1000);
    });
el("copy").onclick = async () => {
    try {
        await navigator.clipboard.writeText(el("code").textContent);
        say("Copied.");
    } catch {
        say("Couldn't copy. Hold the code to copy it.");
    }
};
el("form").onsubmit = (event) => {
    event.preventDefault();
    run(async () => {
        save = await writeNumbers(save, { MoneyBANK: el("new-coins").valueAsNumber });
        return "Saved. Open the game and look at your storage coins.";
    });
};
el("refresh").onclick = () => run(load);
el("backup").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(save)], { type: "application/json" }));
    link.download = "idleon-backup.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
el("log-out").onclick = () => {
    logOut();
    save = null;
    say("Logged out.");
    show();
};
// Phones pause a page in the background, so a waiting login is checked as soon as the player is back.
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkPending();
});

show();
if (isLoggedIn()) run(load);
else checkPending();
