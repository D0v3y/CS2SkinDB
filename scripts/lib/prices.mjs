// Checks applied to a freshly built price file. Pure functions, no network.

export const MIN_CASE_SHARE = 0.9;
export const MIN_SKIN_SHARE = 0.75;

// Throws when a source returned something too incomplete to publish.
export function validatePrices(prices, data) {
  const cases = Object.values(data.crates).filter((c) => c.type === 'Case').length;
  const pricedCases = Object.keys(prices.crates).length;
  const pricedSkins = Object.keys(prices.skins).length;
  if (pricedCases < cases * MIN_CASE_SHARE) throw new Error(`only ${pricedCases} of ${cases} cases have a price`);
  if (pricedSkins < data.skins.length * MIN_SKIN_SHARE) throw new Error(`only ${pricedSkins} of ${data.skins.length} skins have a price`);
  return { pricedCases, pricedSkins };
}

const body = (p) => JSON.stringify([p.crates, p.skins]);

// Which date to show. If the numbers are identical to what is already
// published, the source has not updated, so the earlier date stays.
export function settleDate(next, previous) {
  if (previous?.asOf && previous.skins && previous.crates && body(previous) === body(next)) return previous.asOf;
  return next.asOf;
}

// "$1,387.48" -> 1387.48
export function parseMoney(text) {
  const n = Number(String(text ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Keeps the exchange rates we can show, ignoring anything implausible. Falls
// back to the last published rates.
export function pickRates(raw, currencies, previous = {}) {
  const out = {};
  for (const c of currencies) {
    const rate = [raw?.[c], previous?.[c]].find((r) => typeof r === 'number' && r > 0.5 && r < 2);
    if (rate) out[c] = Math.round(rate * 1e5) / 1e5;
  }
  return out;
}

const CARRY_DAYS = 7;

// Names Steam was never asked about come first, then the oldest answers.
export function oldestFirst(names, previous = {}) {
  const at = (n) => Date.parse(previous?.[n]?.at) || 0;
  return [...names].sort((a, b) => at(a) - at(b));
}

// Prices asked from Steam directly: today's answers, plus earlier ones for
// names Steam didn't answer for, as long as they are less than a week old.
// A null price records that Steam was asked and had none.
export function carryOver(names, fresh, previous = {}, now = Date.now()) {
  const out = {};
  for (const name of names) {
    const old = previous?.[name];
    if (fresh[name]) out[name] = fresh[name];
    else if (old && now - Date.parse(old.at) < CARRY_DAYS * 86400000) out[name] = old;
  }
  return out;
}
