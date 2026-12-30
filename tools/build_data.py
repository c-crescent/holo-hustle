"""Build src/data/cards.json: names, rarities, art links and starting prices.

Art links and card types come from TCGdex, today's prices from TCGCSV. Today's
single-card prices are divided by PRICE_DIVISOR to get a 1999 feel, so cards keep
their real value relative to each other. Sets from 2022 on keep today's prices, except that
expensive cards are toned down (see tame), so that no single card wins the game.

Where TCGdex has no picture, the one from pokemontcg.io is used, or else TCGplayer's.

Usage: python3 tools/build_data.py            every set, which also changes every price
       python3 tools/build_data.py neo2 lc    only these sets, and the rest stays as it is
"""
import concurrent.futures as cf, json, pathlib, re, statistics, sys, time, urllib.error, urllib.request

PRICE_DIVISOR = 15
# Later sets had smaller print runs, so they are worth more today than their packs would explain in this game.
DIVISORS = {"neo2": 17, "neo3": 20, "neo4": 38, "lc": 19, "ecard1": 57}
FLOOR_CENTS = 10
SETS = [  # TCGdex id, TCGCSV group, name, pack price in 1999 cents (invented), wrapper colour, number of the card on the wrapper
    ("base1", 604, "Base Set", 499, "#c9442f", 4),
    ("base2", 635, "Jungle", 349, "#3b7d46", 10),
    ("base3", 630, "Fossil", 349, "#3a6f94", 1),
    ("base4", 605, "Base Set 2", 399, "#2f7f8c", 4),
    ("base5", 1373, "Team Rocket", 349, "#4a3a52", 4),
    ("gym1", 1441, "Gym Heroes", 349, "#b9822b", 9),
    ("gym2", 1440, "Gym Challenge", 349, "#93304a", 2),
    ("neo1", 1396, "Neo Genesis", 399, "#5a6fb8", 9),
    ("neo2", 1434, "Neo Discovery", 399, "#7a4fa0", 13),
    ("neo3", 1389, "Neo Revelation", 399, "#c2622e", 7),
    ("neo4", 1444, "Neo Destiny", 399, "#2f3350", 6),
    ("lc", 1374, "Legendary Collection", 399, "#a58b3f", 3),
    ("ecard1", 1375, "Expedition", 399, "#5d6b78", 9),
    # Aquapolis is next. TCGdex has no picture for 40 of its cards, but pokemontcg.io has most of them.
]
MODERN = [  # the same, then the id on pokemontcg.io, and the bonus cards from the same packs: TCGdex id, TCGCSV group, pokemontcg.io id
    ("swsh9", 2948, "Brilliant Stars", 449, "#b8912f", 18, "swsh9", ("swsh9tg", 3020, "swsh9tg")),
    ("swsh10", 3040, "Astral Radiance", 449, "#3f5fa8", 40, "swsh10", ("swsh10tg", 3068, "swsh10tg")),
    ("swsh10.5", 3064, "Pokémon GO", 449, "#2f8f86", 31, "pgo", None),
    ("swsh11", 3118, "Lost Origin", 449, "#6a3f8f", 131, "swsh11", ("swsh11tg", 3172, "swsh11tg")),
    ("swsh12", 3170, "Silver Tempest", 449, "#7d8ea3", 139, "swsh12", ("swsh12tg", 17674, "swsh12tg")),
    ("swsh12.5", 17688, "Crown Zenith", 449, "#a8433a", 20, "swsh12pt5", ("swsh12.5gg", 17689, "swsh12pt5gg")),
    ("sv01", 22873, "Scarlet & Violet", 449, "#8c2f4f", 125, "sv1", None),
    ("sv02", 23120, "Paldea Evolved", 449, "#4d8a4a", 61, "sv2", None),
    ("sv03", 23228, "Obsidian Flames", 449, "#b5482a", 125, "sv3", None),
    ("sv03.5", 23237, "151", 449, "#3f7fae", 6, "sv3pt5", None),
    ("sv04", 23286, "Paradox Rift", 449, "#5a4fa3", 124, "sv4", None),
    ("sv04.5", 23353, "Paldean Fates", 449, "#b8586f", 54, "sv4pt5", None),
    ("sv05", 23381, "Temporal Forces", 449, "#3f8fa0", 123, "sv5", None),
    ("sv06", 23473, "Twilight Masquerade", 449, "#6f5a94", 25, "sv6", None),
    ("sv06.5", 23529, "Shrouded Fable", 449, "#7a3553", 39, "sv6pt5", None),
    ("sv07", 23537, "Stellar Crown", 449, "#3d7fb8", 128, "sv7", None),
    ("sv08", 23651, "Surging Sparks", 449, "#c08a1f", 57, "sv8", None),
    ("sv08.5", 23821, "Prismatic Evolutions", 449, "#8a6bb5", 75, "sv8pt5", None),
    ("sv09", 24073, "Journey Together", 449, "#4a7f5c", 98, "sv9", None),
    ("sv10", 24269, "Destined Rivals", 449, "#8c3a34", 81, "sv10", None),
    ("sv10.5b", 24325, "Black Bolt", 449, "#3c4458", 34, "zsv10pt5", None),
    ("sv10.5w", 24326, "White Flare", 449, "#b07a5a", 20, "rsv10pt5", None),
    ("me01", 24380, "Mega Evolution", 449, "#b0672f", 77, "me1", None),
    ("me02", 24448, "Phantasmal Flames", 449, "#4a5fb0", 13, "me2", None),
    ("me02.5", 24541, "Ascended Heroes", 449, "#a5782f", 152, "me2pt5", None),
    ("me03", 24587, "Perfect Order", 449, "#3f8a5f", 47, "me3", None),
    ("me04", 24655, "Chaos Rising", 449, "#2f6f96", 22, "me4", None),
    ("me05", 24688, "Pitch Black", 449, "#44405c", 48, "me5", None),
    ("30th", 24722, "30th Celebration", 449, "#b99a2e", 53, "me55", ("30th-c", 24837, "me55c")),
    ("me06", 24831, "Delta Reign", 449, "#2f7a4f", 84, "me6", None),
]
# Logos TCGdex doesn't have, as the Pokémon TCG API gives them.
LOGOS = {"sv05": "https://images.pokemontcg.io/sv5/logo.png", "30th": "https://assets.tcgdex.net/en/me/30th/logo.png", "me06": "https://images.scrydex.com/pokemon/me6-logo/logo"}
# What TCGdex calls the rarities of recent cards. Bonus cards are all illustration rares, unless they are secret.
TIERS = {
    "Common": "common", "Uncommon": "uncommon", "Rare": "rare", "Holo Rare": "holo",
    "Holo Rare V": "double", "Holo Rare VSTAR": "double", "Holo Rare VMAX": "double", "Radiant Rare": "double", "Double rare": "double",
    "Illustration rare": "illustration", "Ultra Rare": "ultra", "Full Art Trainer": "ultra",
    "Secret Rare": "secret", "Special illustration rare": "secret", "Hyper rare": "secret",
    "ACE SPEC Rare": "double", "Shiny rare": "illustration", "Shiny Ultra Rare": "ultra", "Mega Attack Rare": "ultra",
    "Black White Rare": "secret", "Mega Hyper Rare": "secret", "Futuristic Rare": "secret", "RGB Rare": "secret",
    "Pikachu Rare": "holo",   # one in every pack of 30th Celebration
    "None": "illustration",   # the Classic Collection in the same packs
}
SCARCE = {"RGB Rare"}   # so rare that hardly any pack has one, and nobody ever offers one for sale
TYPES = [  # name, colour, whether people collect it
    ("Grass", "#4c8c3f", True),
    ("Fire", "#d4502a", True),
    ("Water", "#2f79b5", True),
    ("Lightning", "#d9a514", True),
    ("Psychic", "#8a4f9e", True),
    ("Fighting", "#a0603a", True),
    ("Colorless", "#8b8579", True),
    ("Dragon", "#7f7a2e", True),
    ("Fairy", "#c46a9a", False),
    ("Darkness", "#4d4a5c", False),
    ("Metal", "#7b858f", False),
    ("Trainer", "#55657a", False),
    ("Energy", "#3f4552", False),
]
SHINING_DIVISOR = 20
RARITY = {"Holo Rare": "holo", "Rare": "rare", "Uncommon": "uncommon", "Common": "common"}
VARIANTS = ("Unlimited Holofoil", "Unlimited", "Holofoil", "Normal")  # never first edition
UA = {"User-Agent": "HoloHustle/1.0 (open-source hobby game)"}
OUT = pathlib.Path(__file__).parent.parent / "src" / "data" / "cards.json"

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)

def works(url):
    try:
        urllib.request.urlopen(urllib.request.Request(url, headers=UA, method="HEAD"), timeout=60)
        return True
    except urllib.error.HTTPError:
        return False

def tame(usd):
    """Prices above $10 grow more slowly: $100 becomes $35, and $700 becomes $103."""
    return usd if usd <= 10 else 10 * (usd / 10) ** 0.55

def link(logo):
    """A logo's address. TCGdex lacks the .png of some."""
    try:
        urllib.request.urlopen(urllib.request.Request(logo + ".png", headers=UA, method="HEAD"), timeout=60)
        return logo + ".png"
    except urllib.error.HTTPError:
        return logo + ".webp"

def field(product, name):
    return next((e["value"] for e in product["extendedData"] if e["name"] == name), None)

def load(set_id, group):
    """A set's prices by card number, its details, and every card in it."""
    products = get(f"https://tcgcsv.com/tcgplayer/3/{group}/products")["results"]; time.sleep(1)
    rows = get(f"https://tcgcsv.com/tcgplayer/3/{group}/prices")["results"]; time.sleep(1)
    price = {(r["productId"], r["subTypeName"]): r["marketPrice"] or r["lowPrice"] for r in rows if r["marketPrice"] or r["lowPrice"]}
    info = get(f"https://api.tcgdex.net/v2/en/sets/{set_id}")
    with cf.ThreadPoolExecutor(4) as pool:
        details = list(pool.map(lambda c: get(f"https://api.tcgdex.net/v2/en/cards/{c['id']}"), info["cards"]))
    return products, price, info, details

plain = lambda number: number.split("/")[0].lstrip("0")
bare = lambda name: re.sub(r" \(.*|\W", "", name.lower().replace(" lv.x", ""))

def by_name(products, details):
    """The Classic Collection has its cards' first numbers at TCGplayer, so names have to do. Two cards share one, in the same order."""
    left = sorted((p for p in products if field(p, "Number")), key=lambda p: p["productId"])
    found = {}
    for d in details:
        p = next(p for p in left if bare(p["name"]) == bare(d["name"]))
        left.remove(p); found[plain(d["localId"])] = p
    return found

def modern(set_id, group, pt, into, bonus):
    """Cards of a set from 2022 on, or of the bonus cards in its packs, which count as part of it."""
    products, price, info, details = load(set_id, group)
    usd = {}
    for p in sorted(products, key=lambda p: "(" in p["name"]):   # special printings share the number of the ordinary card
        number, found = field(p, "Number"), next((price[p["productId"], v] for v in VARIANTS if (p["productId"], v) in price), None)
        if number and found:
            usd.setdefault(plain(number), found)
    shop = {plain(field(p, "Number")): p for p in reversed(products) if field(p, "Number")}   # TCGplayer's own listings
    if set_id == "30th-c":
        shop = by_name(products, details)
        usd = {n: next(price[p["productId"], v] for v in VARIANTS if (p["productId"], v) in price) for n, p in shop.items()}
    found = []
    for d in details:
        number = plain(d["localId"])
        if number not in usd:
            print("no price, skipped:", d["id"], d["name"]); continue
        art, tier = d.get("image"), TIERS[d["rarity"]]
        if not art or not works(art + "/low.webp"):
            art = f"https://images.pokemontcg.io/{pt}/{number}.png"
            if not works(art):
                art = f"https://tcgplayer-cdn.tcgplayer.com/product/{shop[number]['productId']}_in_600x600.jpg"
            if not works(art):
                print("no picture:", d["id"], d["name"]); art = None
        found.append({
            "id": d["id"], "set": into, "num": f"CC{d['localId'][1:]}" if set_id == "30th-c" else d["localId"] if bonus or not d["localId"].isdigit() else int(d["localId"]), "name": d["name"],
            "rarity": tier if not bonus or tier == "secret" else "illustration", "type": (d.get("types") or [d["category"]])[0], "art": art,
            "cents": max(FLOOR_CENTS, round(tame(usd[number]) * 100)),
            **({"scarce": True} if d["rarity"] in SCARCE else {}),
        })
    return info, found

cards, sets = [], []
only = sys.argv[1:]
kept = json.loads(OUT.read_text()) if only else {"sets": [], "cards": []}
for set_id, group, set_name, pack, color, cover in SETS:
    if only and set_id not in only:
        sets += [s for s in kept["sets"] if s["id"] == set_id]
        cards += [c for c in kept["cards"] if c["set"] == set_id]
        continue
    products, price, info, details = load(set_id, group)
    today = {}
    for p in products:
        number = field(p, "Number")
        found = next((price[p["productId"], v] for v in VARIANTS if (p["productId"], v) in price), None)
        rarity = "shining" if p["name"].startswith("Shining ") else RARITY.get(field(p, "Rarity"))
        if number and found and rarity:
            today[plain(number)] = (found, rarity)
    for d in details:
        match = today.get(d["localId"].lstrip("0"))
        if not match:
            print("no price, skipped:", d["id"], d["name"]); continue
        usd, rarity = match
        cards.append({
            "id": d["id"], "set": set_id, "num": int(d["localId"]), "name": d["name"], "rarity": rarity,
            "type": (d.get("types") or [d["category"]])[0], "art": d["image"],
            "cents": max(FLOOR_CENTS, round(usd * 100 / (SHINING_DIVISOR if rarity == "shining" else DIVISORS.get(set_id, PRICE_DIVISOR)))),
        })
    mean = lambda r: statistics.mean(c["cents"] for c in cards if c["set"] == set_id and c["rarity"] == r)
    value = 7 * mean("common") + 3 * mean("uncommon") + mean("rare") * 2 / 3 + mean("holo") / 3
    print(f"{set_name}: pack {pack} cents, average contents {value:.0f} cents")
    sets.append({"id": set_id, "name": set_name, "released": info["releaseDate"], "packCents": pack,
                 "color": color, "logo": link(info["logo"]), "cover": f"{set_id}-{cover}"})

for set_id, group, set_name, pack, color, cover, pt, bonus in MODERN:
    if only and set_id not in only:
        sets += [s for s in kept["sets"] if s["id"] == set_id]
        cards += [c for c in kept["cards"] if c["set"] == set_id]
        continue
    info, found = modern(set_id, group, pt, set_id, False)
    if bonus:
        found += modern(bonus[0], bonus[1], bonus[2], set_id, True)[1]
    cards += found
    print(f"{set_name}: {len(found)} cards, " + ", ".join(f"{sum(c['rarity'] == r for c in found)} {r}" for r in dict.fromkeys(TIERS.values())))
    sets.append({"id": set_id, "name": set_name, "released": info["releaseDate"], "line": 2022, "packCents": pack,
                 "color": color, "logo": LOGOS.get(set_id) or link(info["logo"]), "cover": f"{set_id}-{cover:03}"})

types = [{"name": n, "color": c} if loved else {"name": n, "color": c, "loved": False} for n, c, loved in TYPES]

OUT.write_text('{"sets":' + json.dumps(sets) + ',\n"types":' + json.dumps(types) + ',\n"cards":[\n' +
               ",\n".join(json.dumps(c, ensure_ascii=False) for c in cards) + "\n]}\n")
print(len(cards), "cards,", OUT.stat().st_size, "bytes")
