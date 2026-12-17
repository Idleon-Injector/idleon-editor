// Phone version: the search in the bar under the thumb says which rows it found on the open page.
import van from "../vendor/van-1.6.0.js";

export const searchHits = van.state(null);
export const isSearching = () => searchHits.val !== null;
export const shownBySearch = (row) => searchHits.val === null || searchHits.val.has(row);
