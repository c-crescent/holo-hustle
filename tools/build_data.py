"""Build src/data/cards.json: names, rarities, art links and invented 1999 prices.

Art links and card types come from TCGdex, today's prices from TCGCSV. Today's
single-card prices are divided by PRICE_DIVISOR to get a 1999 feel, so cards keep
their real value relative to each other.

Usage: python3 tools/build_data.py            every set, which also changes every price
       python3 tools/build_data.py neo2 lc    only these sets, and the rest stays as it is
"""
import concurrent.futures as cf, json, pathlib, statistics, sys, time, urllib.error, urllib.request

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
    # Aquapolis is next, but TCGdex has no picture for 40 of its cards.
]
TYPES = [  # name, colour, whether people collect it
    ("Grass", "#4c8c3f", True),
    ("Fire", "#d4502a", True),
    ("Water", "#2f79b5", True),
    ("Lightning", "#d9a514", True),
    ("Psychic", "#8a4f9e", True),
    ("Fighting", "#a0603a", True),
    ("Colorless", "#8b8579", True),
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

def link(logo):
    """A logo's address. TCGdex lacks the .png of some."""
    try:
        urllib.request.urlopen(urllib.request.Request(logo + ".png", headers=UA, method="HEAD"), timeout=60)
        return logo + ".png"
    except urllib.error.HTTPError:
        return logo + ".webp"

def field(product, name):
    return next((e["value"] for e in product["extendedData"] if e["name"] == name), None)

cards, sets = [], []
only = sys.argv[1:]
kept = json.loads(OUT.read_text()) if only else {"sets": [], "cards": []}
for set_id, group, set_name, pack, color, cover in SETS:
    if only and set_id not in only:
        sets += [s for s in kept["sets"] if s["id"] == set_id]
        cards += [c for c in kept["cards"] if c["set"] == set_id]
        continue
    products = get(f"https://tcgcsv.com/tcgplayer/3/{group}/products")["results"]; time.sleep(1)
    rows = get(f"https://tcgcsv.com/tcgplayer/3/{group}/prices")["results"]; time.sleep(1)
    price = {(r["productId"], r["subTypeName"]): r["marketPrice"] or r["lowPrice"] for r in rows if r["marketPrice"] or r["lowPrice"]}
    today = {}
    for p in products:
        number = field(p, "Number")
        found = next((price[p["productId"], v] for v in VARIANTS if (p["productId"], v) in price), None)
        rarity = "shining" if p["name"].startswith("Shining ") else RARITY.get(field(p, "Rarity"))
        if number and found and rarity:
            today[number.split("/")[0].lstrip("0")] = (found, rarity)
    info = get(f"https://api.tcgdex.net/v2/en/sets/{set_id}")
    listed = info["cards"]
    with cf.ThreadPoolExecutor(4) as pool:
        details = list(pool.map(lambda c: get(f"https://api.tcgdex.net/v2/en/cards/{c['id']}"), listed))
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

types = [{"name": n, "color": c} if loved else {"name": n, "color": c, "loved": False} for n, c, loved in TYPES]

OUT.write_text('{"sets":' + json.dumps(sets) + ',\n"types":' + json.dumps(types) + ',\n"cards":[\n' +
               ",\n".join(json.dumps(c, ensure_ascii=False) for c in cards) + "\n]}\n")
print(len(cards), "cards,", OUT.stat().st_size, "bytes")
