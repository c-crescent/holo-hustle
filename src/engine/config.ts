import type { Rarity } from './catalog';

/** Every number that shapes the balance lives here. Money is in cents, time in in-game hours. */
export const CONFIG = {
  startCash: 10_000,
  goal: 100_000,
  /** The calendar date of hour 0. */
  startDate: Date.UTC(1999, 10, 1),
  /** Real milliseconds per in-game day at normal speed. */
  msPerDay: 10_000,

  feeRate: 0.1,
  listingSlots: 10,
  pocketMoney: 200,
  deliveryDays: [2, 4],

  /** What is inside a pack. The last card is a holo at this chance, otherwise a plain rare. */
  pack: { common: 7, uncommon: 3, holoChance: 1 / 3 },
  /** A soft start: if none of the first packs held a holo, the last of them always does. */
  protectedPacks: 3,

  /** New listings by simulated sellers. */
  arrivalsPerDay: 22,
  listingLifeDays: [7, 21],
  /** A new game always opens with this many affordable bargains on the first page. */
  openingBargains: 3,
  /** How sellers price against the guide: [share of sellers, lowest, highest]. */
  sellers: [
    [0.5, 1.0, 1.15],
    [0.2, 1.15, 1.6],
    [0.23, 0.78, 0.97],
    [0.07, 0.5, 0.78],
  ] as [number, number, number][],

  /** Chance per day that someone buys an item offered at exactly its true price. */
  buyRate: 0.25,
  /** How strongly buyers react to the asking price. */
  buySensitivity: 6,
  buyRateMax: 0.7,
  /** Buyers mostly pick the cheapest copy on offer. */
  undercutPenalty: 0.35,
  demand: { common: 0.7, uncommon: 0.8, rare: 1, holo: 1.25, pack: 1.4 } as Record<Rarity, number>,
  supply: { common: 0.12, uncommon: 0.15, rare: 0.27, holo: 0.29, pack: 0.17 } as Record<Rarity, number>,

  /** Prices. Growth takes today's values over the 27 years since 1999. */
  cardGrowthPerYear: 0.105,
  packGrowthPerYear: 0.2,
  growthSpread: 0.25,
  /** Share of a short-term price move that is still there a day later. */
  moveMemory: 0.97,
  /** Daily noise by price band, matched to weekly TCGplayer price moves from 2024 to 2026. */
  noise: [[33, 0.038], [167, 0.016], [Infinity, 0.012]] as [number, number][],
  spikesPerDay: 0.0012,
  spikeSize: [0.25, 0.7],
  spikeUpShare: 0.75,
  /** The public price guide trails the true price by about this many days. */
  guideLagDays: 7,
};
