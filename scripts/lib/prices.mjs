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
