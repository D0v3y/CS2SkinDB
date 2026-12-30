# CS2 Skin DB

A searchable database of every Counter-Strike 2 weapon, knife and glove skin. It is about the items and their in-game details; prices stay out of the way until you open **Compare pricing** on a skin.

It is a static site with no backend, no build step and no dependencies. Open it, type, filter.

## What's in it

**2,246 skins** across 63 weapons, 94 collections and 196 cases, terminals and souvenir packages. Each skin entry has:

| Field | Notes |
| --- | --- |
| Name, weapon, finish, Doppler/Gamma Doppler phase | |
| Rarity and category | Consumer → Covert, Extraordinary (gloves), Contraband |
| Float range and possible wears | Shown as a bar over the FN / MW / FT / WW / BS bands |
| StatTrak™ and Souvenir availability | Souvenir is derived from the souvenir packages that contain the skin |
| Team | CT, T or both |
| Weapon model | Whether the finish is made for the CS2 weapon model or still uses the legacy CS:GO model |
| Collections and every case or package it drops from | Linked, so one click shows the whole collection |
| Approximate release date | Date of the earliest collection or case that contains it |
| Paint index, finish code, weapon def. index | Useful for workshop and config work |
| In-game description and flavor text | |
| Special notes | e.g. why the M4A4 Howl became Contraband |

## Searching

- Search matches skin names, weapons, finishes, phases, collections, cases and rarities. Every word has to match, and matches in the skin's own name rank highest.
- Separate terms with commas to search for several things at once: `ak redline, awp asiimov, howl` shows all three. Each term shows as a chip and can be removed on its own. This also works on the Collections and Cases tabs and in the loadout picker.
- Punctuation is optional: `ak47 redline` and `m4a1s hot rod` both work.
- Common nicknames work: `deagle`, `bfk`, `scout`, `krieg`, `dualies`, `zeus`.
- `#44` looks up a paint index (here, Case Hardened).
- Press `/` to jump to the search box. In the detail view, `←` / `→` step through the current results and `Esc` closes.

Filters: category, weapon, rarity, collection, case/package, which wear tiers exist, StatTrak™, Souvenir, has a drop source, team, weapon model (CS2 or legacy CS:GO) and release year. Sort by newest, oldest, rarity, weapon or finish name.

The **Collections** and **Cases** tabs list every collection and container with release dates and a rarity breakdown. Clicking one opens its skins.

Every view, filter and open skin is in the URL, so any search can be bookmarked or shared.

## Loadouts

The **Loadouts** tab lets you plan your in-game loadout. Each side (CT and T) has the same structure as in CS2:

- **Knife, gloves and Zeus x27**, each with an optional skin.
- **Three columns of 5 slots:** Pistols, SMGs & heavy, and Rifles.
- **Pistol slot 1** is the starter pistol: USP-S or P2000 on CT, Glock-18 on T. Starter pistols can't go in any other slot.
- **Side-specific weapons:** each column only offers weapons that side can buy (e.g. AK-47, MAC-10 and Sawed-Off on T; M4s, MP9 and MAG-7 on CT).
- **One slot per weapon:** a weapon fits in one slot at a time. Picking a weapon that's already in another slot swaps the two.

New loadouts start empty. To fill a slot, click it, pick a weapon, then pick a skin, or choose **Default finish** for no skin. The skin list can be filtered by name and, for weapons with both kinds, by CS2 or legacy CS:GO model.

- **Add while browsing:** every skin's detail view has an **Add to loadout** section with one button per side the skin can be used on. It says where the skin will go: an existing slot, the next free slot, or replacing the starter pistol. It also warns when a column is full.
- **Copy shared to CT/T** copies the knife, gloves and Zeus, plus any weapons both sides can use, into the other side.
- **Share link** copies a URL that holds the whole loadout. Whoever opens it sees a read-only copy and can save it.
- **Export / Import** saves and loads JSON files, for backups or moving to another device.

Loadouts are saved in the browser's `localStorage`. They stay on that device and browser and are never uploaded. Skins are stored by the game's own identity (`<weapon def index>-<paint index>`, e.g. `7-282` for AK-47 | Redline), so saved loadouts and links keep working when the data is refreshed. Loadouts and links from the first version of this feature (one skin per weapon) are converted automatically.

## Compare pricing

Every skin's detail view has a **Compare pricing** button that sets unboxing a skin against buying it:

- **Unbox it:** the cheapest weapon case that contains the skin, the case price plus the key, the chance of getting the skin, and the average cost to unbox one: `(case + key) / chance`.
- **Buy it on Steam:** the current Steam Market price for every wear, in normal, StatTrak™ and Souvenir versions, each linked to its live listings.

How the numbers work:

- **Odds** are Valve's published ones per rarity: Mil-Spec 79.92%, Restricted 15.98%, Classified 3.2%, Covert 0.64%, knives and gloves 0.26%. They are split evenly between the skins of that rarity in the case. That even split is an assumption, as Valve doesn't publish odds per skin.
- **Average cost** is for any wear, StatTrak™ included. It doesn't subtract what the other drops would be worth.
- **Doppler phases** share one name on Steam, which has no price per phase. Their prices are CSGO Trader's own estimates for each phase, marked with ≈. The unboxing chance covers all phases together, so unboxing one particular phase costs more than the average shown.
- **Skins outside weapon cases** (terminals, souvenir packages, map and Armory collections) only show Steam prices. Terminals and souvenir packages need no key and have no published odds.
- **Steam prices** are average sale prices from the last day, or the last week when few were sold. A small `30d` or `90d` marks older averages.
- **Currency:** a switch shows everything in US dollars or euros, and your choice is remembered. Euro amounts are converted at the current exchange rate, so Steam may show slightly different ones. The key uses its actual in-game price in each currency ($2.49 / €2.35).

## Running locally

The page loads `data/skins.json` with `fetch`, so serve it over HTTP instead of opening the file directly:

```sh
npm start            # http://localhost:8080 (zero-dependency Node server)
# or: python3 -m http.server 8080
```

Requires Node 18+ for the scripts. Nothing to install.

## Updating the data

```sh
npm run build:data                      # download the latest upstream data
node scripts/build-data.mjs --from DIR  # or use skins.json / collections.json / crates.json from DIR
npm run build:prices                    # download current Steam prices to data/prices.json
npm test
```

`data/prices.json` is not committed, because it is out of date within a day. Without it, everything else works and Compare pricing says prices aren't available.

The committed `data/skins.json` is a snapshot, with one record per line so diffs stay readable.

## Deploying

`.github/workflows/pages.yml` publishes the site to GitHub Pages on every push to `main`. It also runs twice a day to rebuild the data and prices, so new cases appear without a commit. If the price source is down, the prices already on the live site are kept, with their original date. To turn it on, go to **Settings → Pages** and set **Source** to **GitHub Actions**.

Any static host works: upload `index.html`, `assets/` and `data/`.

## Where the data comes from

Item data comes from [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) (MIT), which is generated from the CS2 game files. `scripts/build-data.mjs` downloads it and `scripts/lib/transform.mjs` reshapes it:

- **Market fields are dropped.** `data/skins.json` never contains prices, market names or similar fields. A test checks this. Prices live in their own file.
- **Souvenir availability is derived** from souvenir package contents, because the upstream `souvenir` flag also marks plain case skins.
- **Wear tiers are computed** from the float range.
- **Dates are filled in where possible.** Terminals take their collection's release date. Souvenir packages take the year from the event name.
- **IDs are shortened.** Weapons are keyed by name (`ak-47`, `karambit`), because upstream uses two different internal IDs for the same knife.

Prices come from [CSGO Trader](https://csgotrader.app/), which publishes Steam Market sale averages for every item. Doppler phases use its own per-phase estimates, because Steam doesn't separate them.

Images are loaded from Valve's Steam image CDN (and a few from the upstream image tracker) and are © Valve. This project is not affiliated with Valve.

### Known quirks

- 120 knife entries (six classic finishes such as Blue Steel and Case Hardened, on every knife) appear twice. The second copy is a separate paint kit in the game files that isn't linked to any case. These are shown with "No drop source" and can be hidden with the **Has a drop source** filter.
- Release dates are approximate: a skin added to an existing collection later shows the collection's date.

## Project layout

```
index.html               page shell
assets/app.js            UI: routing, filters, rendering, detail view
assets/search.js         search index and scoring (shared with tests)
assets/loadouts-store.js loadout model, validation, storage, share links, import/export
assets/pricing.js        case odds, unboxing cost, market names, price file format
assets/styles.css        styles, light and dark themes
data/skins.json          generated dataset
data/prices.json         generated prices (not committed)
scripts/build-data.mjs   fetches upstream data and writes data/skins.json
scripts/build-prices.mjs fetches Steam prices and writes data/prices.json
scripts/lib/prices.mjs   checks for incomplete or outdated prices
scripts/lib/transform.mjs  pure transform from upstream to our schema
scripts/serve.mjs        local static server
tests/                   node:test suites (npm test)
```

### `data/skins.json` schema

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "ISO timestamp",
  "counts": { "skins": 2246, ... },
  "wearTiers":  [{ "code": "FN", "name": "Factory New", "min": 0, "max": 0.07 }, ...],
  "categories": ["Rifles", "Pistols", ...],
  "rarities":   { "covert": { "name": "Covert", "color": "#eb4b4b", "order": 6 }, ... },
  "weapons":    { "ak-47": { "name": "AK-47", "category": "Rifles", "defIndex": 7 }, ... },
  "collections": { "set-community-3": { "name", "releaseDate", "image", "crates": [], "skins": [] } },
  "crates":     { "4017": { "name", "type", "firstSaleDate", "year", "image", "skins": [] } },
  "skins": [{
    "id", "name", "weapon", "finish", "finishCode", "paintIndex", "phase", "rarity", "category",
    "minFloat", "maxFloat", "wears", "stattrak", "souvenir", "team", "legacyModel", "released",
    "description", "flavor", "collections", "crates", "notes", "image"
  }]
}
```
