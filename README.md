# Idleon editor

Edit your Legends of Idleon save from your phone. Not made by or connected to the game's developer.

Everything runs in your browser: your login and your save go between your phone and the game's own servers, and are never sent to us.

**Status:** being built. It opens any account.

- Run it: `npx wrangler dev`
- Test it: `node --test`
- Phone tests (the editor in a phone-sized browser on a fake game server): `tests/phone/run.mjs`, setup and settings at its top. `WIDTH=1366` runs them in a PC window.
- Every page saved (part of the phone tests, about 10 minutes): `tests/phone/pages.mjs`. Every line +1, to its max and to 0, every page button once, each saved and checked; failures it expects are in `pages-known.json`
- A real round trip on a test account (the maintainer's injector test rigs only): `tests/phone/roundtrip.mjs`

## How it fits together

The pages are the Idleon Injector's own, so a page is built and fixed once. `public/ui` holds copies of them; the files there that start with `// Phone version` are ours and stand in for the injector's file of the same name.

- `public/pages.js`: the pages the editor opens.
- `public/draft.js`: the changes that aren't saved yet, and the save's own format.
- `public/store.js`: runs the pages, and knows what each of their lines was and is.
- `public/idleon.js`: login, reading and saving.
- `public/save-keys.js`: every key of the save, and whether it moves to another account, stays, or is never written.
- `public/move.js`, `public/fresh.js`: moving a save to another account and starting fresh, as the keys to write, with the way back (`undo`). No screen uses them yet.
- `public/app.js`, `dock.js`, `pieces.js`: the screens, the bar under the thumb, and what they are made of.

- `public/news.js`: What's new.

Add a What's new day: put it at the top of `NEWS` in `public/news.js`, as `{ date: "2026-12-21", title: "Short summary", lines: ["Place: what changed.", ...] }`. Each line starts with its place and `: `; the page names each place once with its lines under it. A newer date shows the New line on home again for a week.

Add a page: put it in `pages.js`, then `node tools/copy-pages.mjs <injector folder>`. What it reads has to be known in `draft.js` (the save) and `ui/services/api.js` (the game's own lists, from `tools/game-lists.mjs`).

After a game update: `node tools/game-lists.mjs <N.js>`, then `node --test`. A key or account option the game added fails `save-keys.test.mjs` until `public/save-keys.js` has a rule for it. Until then a move says it found something unknown and leaves it alone.

`public/fresh-save.js` is what "start fresh" writes. `tools/fresh-save.mjs` made it from a first save of game v144 and brought it to v146 by the game's code. No v146 game has loaded it yet. A first save from v146 or later would replace that guess: a new account, the tutorial played, its save read once. What to compare then: `KLA_0[32]` (kept from v144), `DailyGift`, `DailyGiftPlush` and `ResFund` (written empty, the game fills them), `Research[19]` and `[20]`, and `OptLacc` from 519 up.
