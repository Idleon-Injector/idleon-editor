// What's new on the site: one entry per update day, newest first. Each line is "Place: what changed", as the injector's
// release notes are; the page names each place once. A release adds its day at the top (see the README).
export const NEWS = [
    {
        date: "2026-12-28",
        title: "A new look, one search and easier numbers",
        lines: [
            "Pages: every page is a list of names now. Press one to change it.",
            "Pages: on a computer the numbers open beside the list.",
            "Pages: on a computer, point at a name to turn it on or off right there.",
            "Pages: Undo stands on everything you press, Set all too.",
            "Search: one search finds every page and everything on them, typos too.",
            "Numbers: type 1.2M or 8.44Q the way the game writes them.",
            "Numbers: one that would break your save is refused, and you see the most it can take.",
            "Storage: change what your chest and inventory hold, or add and remove items.",
            "Farming: change what grows on every plot.",
            "Breeding: the Fenceyard is new.",
            "Sushi Station: everything is on one page.",
        ],
    },
    {
        date: "2026-12-23",
        title: "Backups keep what you bought",
        lines: [
            "Backups: packs and gems you bought after a backup now stay when you restore it.",
            "Backups: a restore says what it left out.",
        ],
    },
    {
        date: "2026-12-21",
        title: "Apple login, safer saves and a Discord link",
        lines: [
            "Login: Apple works now, so iPhone players can log in too.",
            "Saving: the save is checked first. An edit that would break it is never sent.",
            "Saving: your first save offers a copy of the save to download.",
            "Backups: your very first backup now stays, however often you save.",
            "Discord: the injector's Discord is one tap away on every page.",
            "Bundles: packs you bought in the game now say Bought.",
            "Bundles: packs the game doesn't sell yet say Not out yet.",
            "Pages: a short amber line marks values the game shadowbans for.",
            "Pages: whole numbers show what gets saved, 86 and not 86.4.",
            "Storage: extra chest slots now load properly in the game.",
        ],
    },
    {
        date: "2026-12-19",
        title: "Email and Steam logins, game update 146",
        lines: [
            "Login: Email and Steam logins are here.",
            "Game update 146: its new hats, nametag and Giftmas pack are in.",
            "Daily Gifts: the MERRYXMAS code gives its 10 event plays.",
            "Cape Vine: counts every golden vine, and lists your capes again.",
            "Bundles: the Giftmas pack shows its name.",
        ],
    },
    {
        date: "2026-12-18",
        title: "Open to every account, with 70 pages",
        lines: [
            "Editor: open to every account, with 70 pages, Bundles among them.",
            "Backups: put an old save back, or import one you downloaded.",
            "Gambit, vials and Equinox: totals count what your save holds.",
        ],
    },
];

/* What this phone has seen: the newest day it opened What's new on. Kept in the browser only. */
const SEEN = "news-seen";
const seen = () => {
    try {
        return localStorage.getItem(SEEN);
    } catch {
        return null;
    }
};
/* Days this phone hasn't seen. Before the first look only the newest counts, not the whole history. */
export const unseen = () => {
    const at = seen();
    return at ? NEWS.filter((day) => day.date > at) : NEWS.slice(0, 1);
};
export const markSeen = () => {
    try {
        localStorage.setItem(SEEN, NEWS[0].date);
    } catch {
        /* private mode: the line just shows again next visit */
    }
};

const asDate = (date) => new Date(`${date}T12:00:00`);
export const shortDate = (date) => asDate(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const longDate = (date) => asDate(date).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
/** "Today", "Yesterday", "3 days ago"; nothing past a week, where the date says enough. */
export const ago = (date) => {
    const days = Math.round((new Date().setHours(12, 0, 0, 0) - asDate(date)) / 864e5);
    return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? `${days} days ago` : "";
};
/** The home New line: until this phone opens What's new, and never past 7 days from the newest day. */
export const showNew = () => unseen().length > 0 && (new Date().setHours(12, 0, 0, 0) - asDate(NEWS[0].date)) / 864e5 < 7;
