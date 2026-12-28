// Phone version: only the records the save keeps. The game counts the others as it runs (DNSM.h.TomeQTY), so the editor
// can't know them and leaves them out (Lumi's pick, 2026-12-18).
import tome from "./tome.injector.js";

export default {
    ...tome,
    component: () => {
        const page = tome.component();
        const [own, counted] = page.querySelector(".tome-records").children;
        counted.remove();
        own.querySelector(".account-section__header").remove();
        return page;
    },
};
