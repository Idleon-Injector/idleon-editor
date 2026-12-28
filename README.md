# Idleon editor

Edit your Legends of Idleon save in the browser, on phone and PC: https://idleon-editor.com. Not made by or connected to the game's developer.

Everything runs in your browser: your login and your save go between your phone and the game's own servers. Only an Apple login passes through this site's own relay (`worker.js`), which keeps nothing.

Something broke, or you want to use it with the game running? Ask on [Discord](https://discord.gg/ySH2Rfk7SN), or see the [Idleon Injector](https://github.com/Idleon-Injector/Idleon-Injector).

- Run it: `npx wrangler dev`
- Test it: `node --test`
- Phone tests (the editor in a phone-sized browser on a fake game server): `tests/phone/run.mjs`, setup and settings at its top
- See it in your own browser on the fake game server, logged in with the test save: `node tests/phone/preview.mjs`
- Every page saved (part of the phone tests, about 10 minutes): `tests/phone/pages.mjs`. Every line +1, to its max and to 0, every page button once, each saved and checked; failures it expects are in `pages-known.json`
- A real round trip on a test account (the maintainer's injector test rigs only): `tests/phone/roundtrip.mjs`

## How it fits together

The pages are the Idleon Injector's own, so a page is built and fixed once. `public/ui` holds copies of them; the files there that start with `// Phone version` are ours and stand in for the injector's file of the same name.

- `public/pages.js`: the pages the editor opens.
- `public/draft.js`: the changes that aren't saved yet, and the save's own format.
- `public/store.js`: runs the pages, and knows what each of their lines was and is.
- `public/idleon.js`: login, reading and saving.
- `public/app.js`, `dock.js`, `pieces.js`: the screens, the bar under the thumb, and what they are made of.
- `public/field.js`: a number to type or step, in the bar and beside a pressed thing.
- `public/search.js`: finds pages and everything on them, with the injector's own search.
- `public/game/`: the game's own lists, made by `tools/game-lists.mjs` from the game's code.

- `public/news.js`: What's new.

Add a What's new day: put it at the top of `NEWS` in `public/news.js`, as `{ date: "2026-12-21", title: "Short summary", lines: ["Place: what changed.", ...] }`. Each line starts with its place and `: `; the page names each place once with its lines under it. A newer date shows the New line on home again for a week.

A page is a list of names. A press on one opens what can be changed: beside the list on a wide screen, in a sheet over the bar on a phone. The editor shows no game pictures, so a page that is a board of pictures in the injector (the farm, the printer, storage) is a list here.

Add a page, or take the injector's newest: name it in `tools/list-pages.mjs`, then run `node tools/list-pages.mjs <injector folder> [commit]` and `node tools/copy-pages.mjs <injector folder> [commit]`. The first writes `pages.js`, the second copies the pages and notes the commit in `public/ui/COPIED.md`. Words that are only true in a running game are swapped by `WORDS` in `copy-pages.mjs`. What a page reads has to be known in `draft.js` (the save), `ui/services/api.js` (the game's own lists) and `formulas.js` (what the game works out).
