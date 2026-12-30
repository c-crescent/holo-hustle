import type { Rarity } from './catalog';

/** What a pack holds: so many of each, and the chances for its last card, rarest first. */
export interface Pack { common: number; uncommon: number; holo?: number; best: [Rarity, number][] }

/** Every number that shapes the balance lives here. Money is in cents, time in in-game hours. */
export const CONFIG = {
  startCash: 10_000,
  goal: 100_000,
  /** The last milestone. The game goes on after it. */
  fortune: 1_000_000,
  /** Where the game starts among the release dates in the card data. Only the order and spacing of the sets come from it. Players never see a date. */
  startDate: Date.UTC(1999, 10, 1),
  /** Real milliseconds per in-game day at normal speed. */
  msPerDay: 10_000,

  feeRate: 0.1,
  pocketMoney: 200,
  deliveryDays: [2, 4],

  /**
   * Sets come out in two lines side by side. Each starts from its own year, which stands next to the year the game
   * starts in, so 2023 comes together with 2000. After its newest set a line starts over with its oldest. `pack` is what a pack holds: the last card has these chances, rarest
   * first, and is a plain rare otherwise. What a set doesn't have goes to the next in the list.
   * The chances from 2022 on follow counts of about 1,200 opened packs, rounded so that one list fits every set.
   * `packs` has the sets whose packs are clearly different, also by counts of opened packs. `holo` cards are in every pack.
   */
  lines: {
    1999: { pack: { common: 7, uncommon: 3, best: [['shining', 1 / 72], ['holo', 1 / 3 - 1 / 72]] } },
    2022: { pack: { common: 5, uncommon: 4, best: [['secret', 0.035], ['ultra', 0.055], ['illustration', 0.08], ['double', 0.18], ['holo', 0.2]] } },
  } as Record<number, { pack: Pack }>,
  packs: {
    // Every fourth pack has a shiny Pokémon, which counts as an illustration rare here.
    'sv04.5': { common: 5, uncommon: 4, best: [['secret', 0.022], ['ultra', 0.165], ['illustration', 0.33], ['double', 0.13]] },
    'sv08.5': { common: 5, uncommon: 4, best: [['secret', 0.028], ['ultra', 0.077], ['double', 0.23]] },
    ...Object.fromEntries(['sv10.5b', 'sv10.5w'].map(id => [id, { common: 5, uncommon: 4, best: [['secret', 0.015], ['ultra', 0.065], ['illustration', 0.167], ['double', 0.2]] }])),
    ...Object.fromEntries(['me01', 'me02', 'me02.5', 'me03', 'me04', 'me05', 'me06'].map(id => [id, { common: 5, uncommon: 4, best: [['secret', 0.013], ['ultra', 0.083], ['illustration', 0.111], ['double', 0.2]] }])),
    // Small packs without uncommons. Each has one of 30 Pikachu, and every tenth a card of the Classic Collection.
    '30th': { common: 3, uncommon: 0, holo: 1, best: [['secret', 0.058], ['illustration', 0.3], ['double', 0.25]] },
  } as Record<string, Pack>,
  /** How often a secret rare from a pack is one of the scarce ones, in sets that have them: about 1 pack in 3,200. */
  scarce: 0.0054,
  /** A soft start: if none of the first packs held a holo or better, the last of them always does. */
  protectedPacks: 3,
  /** Added to the data's starting price, so an ordinary pack is still worth about what it cost. */
  priceBoost: { common: 10, uncommon: 25, rare: 70, holo: 40, shining: 0, double: 40, illustration: 40, ultra: 40, secret: 0, pack: 0 } as Record<Rarity, number>,
  /** No card of a rarity starts below this, which keeps unlucky packs from being worthless. */
  priceFloor: { common: 20, uncommon: 35, rare: 145, holo: 260, shining: 1000, double: 280, illustration: 350, ultra: 350, secret: 800, pack: 0 } as Record<Rarity, number>,
  /**
   * What sealed packs cost, set by what their contents sell for after fees. At 0 a pack costs what
   * one without a holo brings in. At 1 it costs the average of all packs, so opening earns nothing.
   */
  packPriceShare: 0.3,
  /** Share of the gap to that price that closes each day. */
  packPricePull: 0.03,
  /** Commons and uncommons can be sold at once, without a listing, for this share of the guide price. */
  bulkRate: 0.75,

  /**
   * Reputation grows with everything the player sells, counted in cents of value, so dumping cheap
   * cards earns little. It never drops. Each level sets how many packs of every set the local game
   * shop gets each week, which it sells at guide price, and how many things can be up for sale at once.
   */
  reputation: [
    { name: 'Newcomer', sold: 0, packs: 1, slots: 10 },
    { name: 'Regular', sold: 40_000, packs: 2, slots: 12 },
    { name: 'Trusted seller', sold: 120_000, packs: 3, slots: 15 },
    { name: 'Power seller', sold: 200_000, packs: 5, slots: 20 },
    { name: 'Top dealer', sold: 500_000, packs: 6, slots: 25 },
  ],

  /** Shops only stock this many of the newest sets from each line. */
  stockedSets: 3,
  /** How far above its usual level a new set starts, as a log ratio, for its cards and for its packs. It fades within weeks. */
  launch: { card: 0.2, pack: 0.12 },
  /** What sealed packs of a set gain each year once shops no longer have it, and how often somebody lists one, per day and set. */
  retiredPerYear: 0.4, retiredListings: 0.6, /** At most this many a day for all sets together, or old packs would fill the market later on. */ retiredPerDay: 8,

  /** For this many days before a set comes back, its cards fall back to their first prices and its packs to what those are worth. */
  returnDays: 42,

  /** New listings by simulated sellers come in one batch a day, at this hour, give or take a fifth. */
  arrivalsPerDay: 22,
  arrivalHour: 9,
  /** Nobody else buys a new listing for this many hours, so looking once a day misses nothing. */
  firstLook: 24,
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
  demand: { common: 0.7, uncommon: 0.8, rare: 1, holo: 1.25, shining: 1.25, double: 1.25, illustration: 1.25, ultra: 1.25, secret: 1.25, pack: 1.4 } as Record<Rarity, number>,
  supply: { common: 0.15, uncommon: 0.18, rare: 0.32, holo: 0.345, shining: 0.005 } as Partial<Record<Rarity, number>>,
  /** Wherever someone has a holo, how often it is one of these instead. */
  better: { double: 0.25, illustration: 0.08, ultra: 0.08, secret: 0.04 } as Partial<Record<Rarity, number>>,

  /** Deals between you and a stranger, with no fee. Pairs are the lowest and highest share. */
  offers: {
    /** How far below their price sellers will go, normally and when they already ask too little. */
    give: [0.03, 0.15] as [number, number], giveCheap: [0, 0.04] as [number, number],
    /** What people think cards are worth against the guide, if they match their taste or not. */
    liked: 1.15, other: 0.85,
    /** The most strangers pay for your cards against the guide, and how much of that they open with. */
    payLiked: [1, 1.3] as [number, number], pay: [0.85, 1.05] as [number, number], opening: [0.78, 0.98] as [number, number],
    /** What strangers ask for their own cards. */
    sale: [0.72, 1.05] as [number, number],
    patience: 3, days: 3, mostOpen: 6,
    perItemPerDay: 0.06, perDayMax: 0.6, salesPerDay: 0.25,
    /** Cards worth less than this draw no offers. Deals below `big` can be settled by a rule. */
    smallest: 100, big: 500,
  },

  /** Timed auctions. `level` is the reputation level that opens selling by auction, counted from 0. */
  auctions: {
    level: 1,
    /** New auctions by simulated sellers each morning, and how many days they run. */
    perDay: 6, days: [2, 5] as [number, number],
    supply: { common: 0.04, uncommon: 0.08, rare: 0.33, holo: 0.53, shining: 0.02 } as Partial<Record<Rarity, number>>,
    /** Share of them that come with a grade, and where bidding starts against the guide. */
    graded: 0.2, startAt: [0.1, 0.5] as [number, number],
    /** Bidders on an auction: a base, and more for the square root of its days. */
    crowd: [1.5, 1.7] as [number, number],
    /** Other sellers draw fewer people than the player does, so some of their auctions end cheap. */
    quiet: 0.7,
    /** Share of bidders put off by a starting price at full value. */
    scare: 0.5,
    /** The most bidders will pay against the true price, for most people and for fans of the card. */
    pays: [0.5, 1.1] as [number, number], fans: 0.15, fanPays: [1.05, 1.5] as [number, number],
    /** Share of bidders who wait for the last six hours. */
    late: 0.45,
    /** Days the player can choose from. */
    lengths: [1, 3, 7],
    /** Smallest raise by price: [below this price, raise]. */
    steps: [[100, 5], [500, 25], [2500, 50], [10_000, 100], [Infinity, 250]] as [number, number][],
  },

  /** Grading. `level` is the reputation level that opens it, and `fastLevel` the one that opens faster service. */
  grading: {
    level: 2, fastLevel: 3,
    /**
     * `shift` moves the condition they see, so less is stricter. `trust` is how much of a good grade's extra value
     * buyers believe, `catches` the share of fakes they notice, and `fast` the fee and days of the faster service.
     */
    companies: [
      { id: 'lantern', name: 'Lanternfish Grading', fee: 300, days: 10, fast: { fee: 900, days: 3 }, shift: 0, trust: 1, catches: 0.95, says: 'Fair, and most buyers trust it.' },
      { id: 'pocket', name: 'Pocket Slabs', fee: 120, days: 7, fast: { fee: 350, days: 2 }, shift: 0.03, trust: 0.5, catches: 0.7, says: 'Cheap and generous. Buyers know that, so its grades add less.' },
      { id: 'north', name: 'Northlight Authentic', fee: 800, days: 20, fast: { fee: 2_000, days: 7 }, shift: -0.015, trust: 1.35, catches: 1, says: 'Strict and slow. Its grades add the most.' },
    ],
    /** The lowest condition for each grade from 2 to 10. Cards fresh from a pack are at 0.6 or better. */
    steps: [0.05, 0.12, 0.2, 0.3, 0.42, 0.55, 0.68, 0.82, 0.95],
    /** What grades 1 to 10 are worth against an ungraded copy. */
    value: [0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 0.8, 1, 1.5, 3],
    /** How much of the extra value of a high grade each rarity gets. */
    premium: { common: 0.7, uncommon: 0.7, rare: 0.9, holo: 1, shining: 1, double: 1, illustration: 1, ultra: 1, secret: 1, pack: 0 } as Record<Rarity, number>,
    /** How far off the player's own look can be, with the card in hand and from photos. */
    handError: 0.05, photoError: 0.15,
  },

  /** Counterfeits among strangers' cards, from a reputation level and a guide price up. */
  fakes: {
    level: 1, from: 500, chance: 0.06,
    /** Their prices are often too good: what strangers ask for them, and what bidders pay compared with a real one. */
    sale: [0.5, 0.8] as [number, number], bids: 0.85,
    /** For each of four checks, the chance that a fake looks clearly wrong and that it looks at least odd. */
    hand: [0.35, 0.7] as [number, number], photo: [0.2, 0.5] as [number, number],
    /** The chance for each check that a real card looks odd. */
    odd: 0.12,
  },

  /** Copies the player can order and pass off as real, from this reputation level on. */
  copies: {
    level: 2, aWeek: 3, from: 500, condition: 0.9,
    /** What each quality costs, as a base and a share of the guide price, how long it takes, and how often people notice. */
    qualities: [
      { name: 'Rough', base: 200, share: 0.1, days: 4, noticed: 0.5 },
      { name: 'Good', base: 400, share: 0.3, days: 7, noticed: 0.25 },
      { name: 'Fine', base: 800, share: 0.52, days: 12, noticed: 0.12 },
    ],
    /** What being caught adds to suspicion, plus more for every $10 the card is worth, and what fades each day. */
    suspicion: [14, 1.5] as [number, number], fades: 0.7,
    /** Share of the reputation lost each time, on top of the value of the card. */
    reputation: 0.04,
    /** Suspicion that leads to a ban, what it is afterwards, and how many days each ban takes. One more ends the game. */
    banAt: 50, afterBan: 30, bans: [14, 30],
  },

  /** The player's own shop. `level` is the reputation level that opens it, counted from 0. */
  shop: {
    level: 3, deposit: 20_000, rent: 4_500,
    /** Every hour the shop is open costs this much for lights and heating. */
    hourCost: 30, openFrom: [9, 10, 11, 12], openTo: [17, 18, 19, 20, 21],
    packsPerBox: 36, packsPerShelf: 72, boxesPerShelf: 4,
    shelves: 3, mostShelves: 6, shelfCost: 6_000,
    /** Boxes of every set the distributor sells the player each week, by reputation level. */
    boxes: [0, 0, 1, 1, 2], mostStored: 6,
    /** Boxes the player may take home to open each week. More would beat selling them every time. */
    homeAWeek: 1,
    /** What a box costs, and what it sells for, against the guide price of its packs. */
    wholesale: 0.8, boxRate: 0.95,
    /** The price a new shelf starts with, as a percentage of the guide. */
    percent: 120,
    /** What customers will pay against the guide: the average, and how much it differs between people. */
    pays: [1.25, 0.15] as [number, number],
    /** Customers in an ordinary hour, then how busy each hour from 9 AM and each day from Monday is. */
    customers: 1.2, byHour: [0.4, 0.6, 0.8, 1.1, 1, 0.9, 1.1, 1.4, 1.4, 1.1, 0.8, 0.5], byDay: [0.8, 0.8, 0.85, 0.9, 1.3, 1.8, 1.5],
    /** More kinds of stock on the shelves bring more people: a base, and more for each kind. */
    variety: [0.7, 0.1] as [number, number],
    boxBuyers: 0.08, flexible: 0.7, mostPacks: 5,
    /** Box buyers who would pay at least this share of the price leave an offer. */
    askFrom: 0.75, mostAsks: 3,
  },

  /** Single cards in the player's shop. */
  singles: {
    places: 24, mostPlaces: 60, growBy: 12, growCost: 5_000,
    /** Cards worth less than this don't go into the case, and ones that cost more are haggled over. */
    least: 100, big: 2_000,
    /** Price rules by what a card is worth, with the percentage of the guide each starts at. */
    bands: [{ below: 200, percent: 120 }, { below: 500, percent: 115 }, { below: 2_000, percent: 110 }, { below: Infinity, percent: 110 }],
    /** How sales in the case compare with a listing online: how often, and how much more people pay. */
    saleRate: 1.1, pays: 1.1,
    /** People who bring one card, by rarity. From `talk` up, they come to the counter. */
    sellersPerDay: 1.8, brings: { common: 0.1, uncommon: 0.2, rare: 0.45, holo: 0.25 } as Partial<Record<Rarity, number>>, talk: 500,
    /** The least people take for a cheap card, against the guide: the average and how much it differs. */
    floor: [0.6, 0.1] as [number, number],
    collectionsPerDay: 0.12, mostSellers: 4,
    /** Cards in a collection: the smallest, then the largest by reputation level. `guess` is what an owner thinks an unseen card is worth. */
    collection: { sizes: [20, 40, 50, 60, 120], shown: 5, guess: 70 },
  },

  /** Evenings in the player's shop, regulars, and big tournaments elsewhere. */
  events: {
    /**
     * What each costs, how many people come on a good day, how many more walk in that day, the chance for each person
     * to become a regular, and how many cards in the case people look at, for each of them.
     */
    kinds: {
      trade: { name: 'Trade night', level: 3, cost: 1_000, people: 12, crowd: 1.25, meets: 0.1, browse: 0.35 },
      party: { name: 'Release party', level: 3, cost: 2_000, people: 18, crowd: 1.8, meets: 0.06, browse: 0.2 },
      cup: { name: 'Tournament', level: 4, cost: 1_500, people: 14, crowd: 1.35, meets: 0.06, browse: 0.2 },
    },
    /** The hour they start, how many days ahead they can be planned, and how long a new set is worth a party. */
    hour: 16, ahead: 14, partyDays: 10,
    /** Share of people who come without notice, and what each day of notice adds. */
    notice: [0.5, 0.1] as [number, number],
    /** The same event within this many days draws fewer people, by this factor. */
    rest: 7, tired: 0.55,
    byDay: [0.8, 0.8, 0.85, 0.9, 1.1, 1.3, 1.1],
    /** What players can be asked to pay for a tournament, and how that changes how many come. */
    fees: [300, 500, 800], feeTurnout: [1.15, 1, 0.65], playersPerPrize: 2,
    /** How much more people at an event pay for packs, on top of what customers usually do. */
    keen: 0.15,
    /** Cards people bring to a trade night, for each of them, and the most who wait at the counter then. */
    bring: 1, tradeSellers: 6,
    /** Regulars: how many there can be by level, how fast the player meets them, and how often each comes by. */
    mostRegulars: [0, 0, 0, 5, 8], meetADay: 0.07, visitsAWeek: 2, regularsCome: 0.4,
    /** What they pay against the guide without a heart, and what each heart adds. */
    pays: [1.2, 0.05] as [number, number], buys: 0.6,
    /** The chance they ask for a card when nothing in the case suits them, and what such cards are worth, by level. */
    asks: 0.5, mostWishes: 3, wishDays: 14, wishes: [[0, 0], [0, 0], [0, 0], [200, 2_000], [300, 6_000]] as [number, number][],
    /** Days between big tournaments on average, how early people hear, and the last days in which prices climb each day. */
    cupEvery: 30, cupNotice: 14, cupBuild: 12, cupPull: 0.022,
  },

  /**
   * News. `share` is how many of the stories are of that kind, and `size` how far prices go up at most. Bad news
   * takes them down as far as it takes to undo that, so prices stay level over time.
   */
  news: {
    kinds: {
      pokemon: { share: 0.4, size: 0.63 },
      set: { share: 0.3, size: 0.18 },
      type: { share: 0.2, size: 0.18 },
      all: { share: 0.1, size: 0.085 },
    },
    /** Days between stories on average, while there is room for one. No more than `most` move prices at a time, big tournaments included. */
    every: 7, most: 2,
    /** The day of the first story, and the hour they come out. */
    from: 6, hour: 7,
    /** Days until prices have moved all the way, until they start to come back, and until it's over. */
    days: [4, 8, 14] as [number, number, number],
    /** How many are rumours, how many of those are true, and after how many days that shows. */
    rumours: 0.4, trueRumours: 0.65, shows: 3,
    /** Extra listings a day for each new story, and how many times as many customers ask for a set with good news. */
    listings: 3, customers: 2,
    /** How many stories the game remembers. */
    kept: 12,
  },

  /**
   * People who work in the shop. `percent` and `most` are the limits they start with: a price against the market
   * price, and the biggest deal they settle alone. The other numbers are what they add while they work.
   */
  staff: {
    /** Nobody is paid, and nothing is bought, if it would leave the player with less than this. */
    reserve: 30_000,
    /** Days ahead the host plans, days before the seller lowers a price, and what is left of it then. */
    notice: 5, staleDays: 10, cut: 0.92,
    /** The most letters in a name. */
    longest: 16,
    people: {
      clerk: { name: 'Robin', title: 'Clerk', wage: 2_000, percent: 95, most: 20_000 },
      buyer: { name: 'Marty', title: 'Buyer', wage: 1_000, percent: 70, most: 6_000 },
      host: { name: 'June', title: 'Event host', wage: 1_000, percent: 100, most: 10_000 },
      seller: { name: 'Theo', title: 'Seller', wage: 1_000, percent: 90, most: 3_000 },
    },
    customers: 1.25,
    singles: 2, collections: 3,
    turnout: 1.5, crowd: 1.4, meets: 2,
    slots: 5, feeRate: 0.05, bulkRate: 1,
  },

  /** Loans, in cents. Limits are by reputation level. */
  loans: {
    limits: [0, 0, 0, 40_000, 100_000], smallest: 5_000, weeks: 8,
    /** Paid each week on what is still owed. */
    interest: 0.02,
    /** Days with unpaid bills before the player goes bankrupt. */
    graceDays: 21,
    /** What the shop and cards count for when the bank takes them. */
    seizedAt: 0.7,
  },

  /**
   * Advertising for the shop. `crowd` multiplies the customers, `boxes` the share who want a whole box,
   * and `price` every shelf price while it runs.
   */
  ads: {
    flyers: { name: 'Flyers', level: 3, cost: 1_200, days: 5, crowd: 1.45, boxes: 1, price: 1 },
    magazine: { name: 'Magazine ad', level: 4, cost: 5_000, days: 14, crowd: 1.7, boxes: 2.5, price: 1 },
    sale: { name: 'Sale week', level: 3, cost: 500, days: 7, crowd: 1.6, boxes: 1, price: 0.9 },
  },

  /** Prices. Holos grow fastest, so lucky packs pay more as time passes. Packs follow their contents. */
  growthPerYear: { common: 0.105, uncommon: 0.105, rare: 0.105, holo: 0.25, shining: 0.25, double: 0.25, illustration: 0.25, ultra: 0.25, secret: 0.25, pack: 0 } as Record<Rarity, number>,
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
