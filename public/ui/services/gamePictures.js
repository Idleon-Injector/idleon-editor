// Phone version: the editor has none of the game's pictures, so every page shows its words, as the injector does while the
// game hands none over.
import van from "../vendor/van-1.6.0.js";

export const NOTHING = "";
export const art = { get: () => null, has: () => true, set() {}, [Symbol.iterator]: () => [][Symbol.iterator]() };
export const artReady = van.state(0);
export const loadArt = async () => {};
