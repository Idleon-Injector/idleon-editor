// The saves as they were before the editor changed them, kept on this phone: the first one, and the last few.
const KEPT = 5;

const open = () =>
    new Promise((done, failed) => {
        const request = indexedDB.open("idleon-editor", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("backups", { keyPath: ["uid", "at"] });
        request.onsuccess = () => done(request.result);
        request.onerror = () => failed(request.error);
    });
const within = async (mode, task) => {
    const db = await open();
    try {
        return await new Promise((done, failed) => {
            const transaction = db.transaction("backups", mode);
            const request = task(transaction.objectStore("backups"));
            transaction.oncomplete = () => done(request?.result);
            transaction.onerror = transaction.onabort = () => failed(transaction.error);
        });
    } finally {
        db.close();
    }
};
const of = (uid) => IDBKeyRange.bound([uid, 0], [uid, Infinity]);

/** The account's backups, newest first: { uid, at, save }. */
export const readBackups = async (uid) => (await within("readonly", (store) => store.getAll(of(uid)))).reverse();

/**
 * Keeps a save once, however often saving is tried, and lets go of the oldest ones past the last five. The first one
 * stays: the save as it was before the editor ever changed it here.
 */
export const keepBackup = async (save) => {
    if ((await readBackups(save.uid))[0]?.save.savedAt === save.savedAt) return;
    // Asks the browser not to clear this site's storage when it runs low or after a week away (Safari). Not waited for:
    // a browser that asks the player first (Firefox) must not hold up the save.
    navigator.storage?.persist?.().catch(() => {});
    await within("readwrite", (store) => store.add({ uid: save.uid, at: Date.now(), save }));
    const old = (await readBackups(save.uid)).slice(KEPT, -1);
    if (old.length) await within("readwrite", (store) => old.map(({ uid, at }) => store.delete([uid, at]))[0]);
};

export const download = ({ at, save }) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(save)], { type: "application/json" }));
    link.download = `idleon-backup-${new Date(at).toISOString().slice(0, 16).replace(/[T:]/g, "-")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
