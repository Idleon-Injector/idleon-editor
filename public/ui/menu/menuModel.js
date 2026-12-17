// Phone version: the editor lists its pages in pages.js.
const NAMES = ["Blunder Hills", "Yum-Yum Desert", "Frostbite Tundra", "Hyperion Nebula", "Smolderin' Plateau", "Spirited Valley", "Shimmerfin Deep"];
export const WORLDS = NAMES.map((name, i) => ({ id: i + 1, code: `W${i + 1}`, label: `World ${i + 1}`, name }));

export const definePage = (page) => page;
export const whenShown = () => {};
export const whenLeft = () => {};
