# Holo Hustle

A free, open-source browser game about dealing trading cards. You have $100 and no cards. Buy, sell and trade on a simulated online marketplace, open packs, and work your way up to owning a card shop.

You can buy, sell and trade on the simulated marketplace, follow new sets as they come out, haggle over prices, open packs from a store that restocks weekly, bid and sell in timed auctions, inspect cards, look out for fakes, get cards graded by one of three companies, rent a small shop where customers buy sealed packs, plan trade nights and tournaments, get to know your regulars, borrow money, advertise, complete sets, chase milestones, and take the crooked way at your own risk.

## What’s in it

- A simulated marketplace with listings and offers in cash, cards or both
- 43 sets in two lines side by side: classic sets from 1999 to 2002 and recent ones from 2022 to 2026. Both are there from the start and move on side by side. After its newest set, each line starts over with its oldest, so every set comes back
- No dates: the game starts on Day 1 and counts days, weeks and years from there
- A market that moves differently in every game
- News and rumours that make cards more or less wanted for a while
- A goal of $1,000 in cash and cards, then a shop of your own and bigger goals

The game runs entirely in the browser, with no accounts and no server.

## Run it

You need Node.js 22 or newer.

```sh
npm install
npm run dev       # play while you edit
npm test          # check the rules
npm run balance   # let automated players show how hard the game is
npm run packs     # show what opening packs earns
npm run shop      # show what running a shop earns
npm run staff     # show what each person in the shop earns
npm run news      # show whether following the news pays
npm run fuzz      # play random moves and look for broken games
npm run build     # make dist/index.html, one file that runs anywhere
npm run test:browser  # play the built game in Chromium (first: npx playwright install chromium)
```

- `src/engine` holds the rules and has no display code. Every balance number is in `src/engine/config.ts`.
- `src/ui` is the screen, written with Preact.
- `src/data/cards.json` holds all set data and art links. `python3 tools/build_data.py` rebuilds it.

See [CONTRIBUTING.md](CONTRIBUTING.md) to help out, or to play with your own card sets.

## Data and art

- Card names, set lists and art links come from [TCGdex](https://tcgdex.dev), and links to pictures it doesn't have from the [Pokémon TCG API](https://pokemontcg.io) and TCGplayer. Art is loaded by link and is not stored in this repository.
- Booster packs are drawn by the game from the set logo and one card picture, both loaded by link from the same place.
- Relative card values are based on TCGplayer prices published by [TCGCSV](https://tcgcsv.com). The prices of classic sets in the game are invented. Recent sets start from today's prices, with the most expensive cards brought down a lot.
- The typeface is [Figtree](https://github.com/erikdkennedy/figtree), under the SIL Open Font License.
- How often recent packs hold which rarity follows counts by DigitalTQ for [Obsidian Flames](https://www.digitaltq.com/obsidian-flames-pull-rates-pokemon-tcg) and [Lost Origin](https://www.digitaltq.com/lost-origin-pull-rates-pokemon-tcg), about 1,200 packs in all, rounded. Sets with clearly different packs follow counts for [Paldean Fates](https://www.digitaltq.com/paldean-fates-pull-rates-pokemon-tcg), [Prismatic Evolutions](https://pokebeach.com/2025/01/prismatic-evolutions-pull-rates-revealed-special-illustration-rares-twice-as-easy-to-pull), [Black Bolt and White Flare](https://cardcodex.com/blog/black-bolt-white-flare-pull-rates/), [Mega Evolution](https://www.pokebeach.com/2025/09/mega-evolution-pull-rates-revealed) and [30th Celebration](https://read.tomecollective.com/p/set-overview-pokemon-tcg-30th-celebration).

## License and rights

The code is under the [MIT license](LICENSE). That license does not cover card names, card art or price data, which belong to their owners.

This is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by Nintendo, The Pokémon Company, Creatures, Game Freak, Wizards of the Coast or TCGplayer.
