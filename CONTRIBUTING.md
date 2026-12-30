# Contributing

Bug reports, ideas and pull requests are welcome. For anything bigger than a small fix, open an issue first so we can agree on the idea before you spend time on it.

## Before you open a pull request

```sh
npm install
npm test              # the rules
npm run build         # type check, then dist/index.html
npm run test:browser  # the built game (first: npx playwright install chromium)
```

If you change prices, chances or rewards, also run `npm run balance` and `npm run shop`, and put the numbers from before and after in the pull request. A relaxed honest player should reach $1,000 in about 40 minutes.

## How the code is laid out

- `src/engine` holds the rules. It never touches the screen, and all chance comes from a number stored in the save, so a game can be replayed exactly.
- `src/engine/config.ts` holds every balance number.
- `src/engine/save.ts` reads and writes saves. `test/saves` has real games from old versions, and a new version must open all of them. If you add something to the save, give it a sensible value when it is missing.
- `src/ui` is the screen, written with Preact. It calls the engine and never changes the rules itself.
- `tools` has the automated players and the script that builds the card data.

## A few rules for the screen

- Menus and messages never move the list under them.
- Search and filters stay on screen while the list scrolls, and stay chosen when you leave the page.
- Colour is never the only sign for something. Add a word, an arrow or a shape.
- Buttons can be reached with the keyboard and are big enough for a thumb.

## Use other card sets

The whole game reads its cards from one file, `src/data/cards.json`. Replace it to play with other sets, including ones you made up. Then run `npm test -- data`, which says what the game can't use.

**Sets**, in the order they come out:

| Field | What it is |
| --- | --- |
| `id`, `name` | A short id without spaces, and the name on screen |
| `released` | The real date, like `1999-06-16`. The game only uses it for the order of the sets and the time between them, and shows the year next to the set. Sets from before November 1999, or November 2022 in the `2022` line, are there from the first day. At least one must be |
| `line` | Which line the set belongs to: `2022` for recent sets, or leave it out for the classic ones. Recent sets of 2022 come out next to classic ones of 1999, those of 2023 next to 2000, and so on. After its last set a line starts over with its first, if it has more than three |
| `packCents` | What a booster pack costs, in cents |
| `color`, `logo`, `cover` | The wrapper: its colour, a link to a logo, and the id of the card shown on it |

**Types**, with a `name` and a `color`. Add `"loved": false` to types that nobody should ask for.

**Cards:**

| Field | What it is |
| --- | --- |
| `id`, `set`, `num`, `name` | The card, its set and its number. The number can be text, like `TG05` |
| `rarity` | `common`, `uncommon`, `rare`, `holo`, `shining`, `double`, `illustration`, `ultra` or `secret` |
| `type` | One of the types |
| `art` | A link to a picture (`.webp`, `.png`, `.jpg` or `.svg`), a TCGdex card link without an ending, or `null` for a drawn card |
| `cents` | The starting price in cents |
| `scarce` | `true` for a card that hardly any pack has and nobody ever offers. Leave it out otherwise |

A classic pack holds 7 commons, 3 uncommons and 1 rare, and one rare in three is a holo. A recent one holds 5 commons, 4 uncommons and 1 rare or better. The chances are under `lines` in `src/engine/config.ts`, and a set with different packs gets its own entry under `packs`. Each set needs at least that many different cards. Rarities a set doesn't have pass their chance on to the next one. `shining`, `illustration`, `ultra` and `secret` cards don't count toward completing a set.

Saves only make sense with the sets they were played with, so start a new game after a swap. Please don't add card pictures to this repository. Link to them instead.
