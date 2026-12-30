// Pricing maths for "Compare pricing": Steam Market item names, case drop odds
// and the average cost of unboxing a skin. Pure functions, shared by the site,
// scripts/build-prices.mjs and the tests.

// Prices are stored in US dollars; other currencies are converted for display.
export const CURRENCY = 'USD';

// Every weapon case key costs the same in the in-game store. Valve sets this
// price per currency, so it is listed here instead of converted.
export const KEY_PRICES = { USD: 2.49, EUR: 2.35 };
export const CURRENCIES = Object.keys(KEY_PRICES);

// Valve's published odds per rarity tier for weapon cases.
export const TIER_ODDS = {
  milspec: 0.7992,
  restricted: 0.1598,
  classified: 0.032,
  covert: 0.0064,
  special: 0.0026, // knives and gloves
};

const isSpecial = (skin) => skin.category === 'Knives' || skin.category === 'Gloves';
export const tierOf = (skin) => (isSpecial(skin) ? 'special' : skin.rarity);

// Phases of a Doppler are one finish: Steam sells them under one name and
// their individual odds aren't published.
const dropKey = (skin) => `${skin.weapon}|${skin.finish}`;

// ---------- Steam Market names ----------
export const VARIANTS = ['normal', 'stattrak', 'souvenir'];

export function marketName(skin, variant, wearName) {
  const star = skin.name.startsWith('★ ');
  const base = star ? skin.name.slice(2) : skin.name;
  const prefix = variant === 'stattrak' ? 'StatTrak™ ' : variant === 'souvenir' ? 'Souvenir ' : '';
  return `${star ? '★ ' : ''}${prefix}${base}${wearName ? ` (${wearName})` : ''}`;
}

export const marketUrl = (name) => `https://steamcommunity.com/market/listings/730/${encodeURIComponent(name)}`;

// Variants a skin exists in, and its wears ([''] for vanilla knives).
export function variantsOf(skin) {
  return VARIANTS.filter((v) => v === 'normal' || (v === 'stattrak' ? skin.stattrak : skin.souvenir));
}
export const wearsOf = (skin) => (skin.wears.length ? skin.wears : ['']);

// ---------- Unlinked copies ----------
// Classic knife finishes exist twice in the game files. The copy nothing drops
// shares its market name with the real one, so it must not borrow its price.
export function unlinkedTwinIds(skins) {
  const key = (s) => `${s.weapon}|${s.finish}|${s.phase}`;
  const hasSource = (s) => s.collections.length > 0 || s.crates.length > 0;
  const linked = new Set(skins.filter(hasSource).map(key));
  return new Set(skins.filter((s) => !hasSource(s) && linked.has(key(s))).map((s) => s.id));
}

// ---------- Odds and cost ----------
// Chance of a case giving this skin (any wear, StatTrak included). Skins of the
// same tier are treated as equally likely.
export function dropChance(skin, crate, skinById) {
  if (!crate || crate.type !== 'Case' || !crate.skins.includes(skin.id)) return 0;
  const tier = tierOf(skin);
  const pool = new Set();
  for (const id of crate.skins) {
    const s = skinById.get(id);
    if (s && tierOf(s) === tier) pool.add(dropKey(s));
  }
  return pool.size ? (TIER_ODDS[tier] || 0) / pool.size : 0;
}

// Every priced weapon case with this skin, cheapest case first. averageCost is
// what it takes on average to unbox one: (case + key) / chance.
export function unboxOptions(skin, data, skinById, prices) {
  const keyPrice = KEY_PRICES[prices?.currency] ?? KEY_PRICES[CURRENCY];
  return skin.crates
    .map((id) => {
      const crate = data.crates[id];
      const chance = dropChance(skin, crate, skinById);
      const casePrice = priceValue(prices?.crates?.[id]);
      if (!chance || casePrice == null) return null;
      const openingCost = casePrice + keyPrice;
      return { id, crate, casePrice, keyPrice, openingCost, chance, averageCost: openingCost / chance };
    })
    .filter(Boolean)
    .sort((a, b) => a.casePrice - b.casePrice || a.averageCost - b.averageCost);
}

// Why there is nothing to unbox, for skins that no weapon case drops.
export function noCaseReason(skin, data) {
  const types = new Set(skin.crates.map((id) => data.crates[id]?.type));
  if (types.has('Case')) return null;
  if (types.has('Terminal')) return 'terminal';
  if (types.has('Souvenir')) return 'souvenir';
  if (skin.collections.length || skin.crates.length) return 'collection';
  return 'none';
}

// ---------- Price entries ----------
// An entry is a number (average sale in the last day, or week when few were
// sold) or [price, days] when there were no sales that recently.
export const priceValue = (entry) => (Array.isArray(entry) ? entry[0] : typeof entry === 'number' ? entry : null);
export const priceWindow = (entry) => (Array.isArray(entry) ? entry[1] : typeof entry === 'number' ? 7 : null);

// Currencies this price file can be shown in.
export const availableCurrencies = (prices) => CURRENCIES.filter((c) => c === CURRENCY || prices?.rates?.[c] > 0);

// The same price file with every amount in another currency.
export function inCurrency(prices, currency) {
  if (currency === CURRENCY || !availableCurrencies(prices).includes(currency)) return prices;
  const rate = prices.rates[currency];
  const convert = (entry) => (Array.isArray(entry) ? [entry[0] * rate, entry[1]] : entry * rate);
  const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));
  return {
    ...prices,
    currency,
    crates: mapValues(prices.crates, convert),
    skins: mapValues(prices.skins, (variants) => mapValues(variants, (wears) => mapValues(wears, convert))),
  };
}

// The cheapest way to buy the skin outright (normal version, any wear).
export function cheapestListing(skin, prices) {
  const entries = prices?.skins?.[skin.id]?.normal || {};
  let best = null;
  for (const wear of wearsOf(skin)) {
    const price = priceValue(entries[wear]);
    if (price != null && (!best || price < best.price)) best = { wear, price, entry: entries[wear] };
  }
  return best;
}

// ---------- Building the price file ----------
const round = (n) => Math.round(n * 100) / 100;

// A day's average this many times off the week's is a one-off sale (stickers,
// rare patterns, typos), not the going rate.
const OUTLIER = 1.5;

// Picks the most recent average with sales. Older "last ever" sales are
// ignored: a price from months or years ago is not a current price.
export function pickPrice(record) {
  const r = record && typeof record === 'object' && record.steam && typeof record.steam === 'object' ? record.steam : record;
  if (!r || typeof r !== 'object') return null;
  const value = (field) => (typeof r[field] === 'number' && r[field] > 0 ? r[field] : null);
  const day = value('last_24h');
  const week = value('last_7d');
  if (day && (!week || Math.max(day / week, week / day) <= OUTLIER)) return round(day);
  if (week) return round(week);
  if (value('last_30d')) return [round(value('last_30d')), 30];
  if (value('last_90d')) return [round(value('last_90d')), 90];
  return null;
}

// Market names of Doppler-style skins the bulk source has no price for. It
// leaves most of them out, although Steam lists them.
export function phaseGaps(raw, data) {
  const wearName = Object.fromEntries(data.wearTiers.map((t) => [t.code, t.name]));
  const names = new Set();
  for (const s of data.skins) {
    if (!s.phase) continue;
    for (const variant of variantsOf(s)) for (const wear of wearsOf(s)) names.add(marketName(s, variant, wearName[wear]));
  }
  return [...names].filter((n) => pickPrice(raw[n]) == null).sort();
}

// Turns { marketName: { last_24h, last_7d, … } } into prices keyed by our ids.
export function buildPrices(raw, data) {
  const wearName = Object.fromEntries(data.wearTiers.map((t) => [t.code, t.name]));
  const twins = unlinkedTwinIds(data.skins);
  const skins = {};
  for (const s of data.skins) {
    if (twins.has(s.id)) continue;
    const out = {};
    for (const variant of variantsOf(s)) {
      const found = {};
      for (const wear of wearsOf(s)) {
        const price = pickPrice(raw[marketName(s, variant, wearName[wear])]);
        if (price != null) found[wear] = price;
      }
      if (Object.keys(found).length) out[variant] = found;
    }
    if (Object.keys(out).length) skins[s.id] = out;
  }
  const crates = {};
  for (const [id, c] of Object.entries(data.crates)) {
    if (c.type !== 'Case') continue;
    const price = pickPrice(raw[c.name]);
    if (price != null) crates[id] = price;
  }
  return { skins, crates };
}
