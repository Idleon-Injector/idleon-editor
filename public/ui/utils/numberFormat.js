// Phone version: 999.9T rounds up to 1Q. The injector's own stops at "1000T".
import { formatNumber as injectors } from "./numberFormat.injector.js";
export * from "./numberFormat.injector.js";

const LETTERS = ["K", "M", "B", "T", "Q", "QQ", "QQQ"];
export const formatNumber = (value) =>
    injectors(value).replace(/^(-?)1000([KMBTQ]+)$/, (_, minus, letter) => minus + (LETTERS[LETTERS.indexOf(letter) + 1] ? `1${LETTERS[LETTERS.indexOf(letter) + 1]}` : "1.00E24"));
