#!/usr/bin/env node
// Builds data/prices.json: recent Steam Market sale averages for every skin and
// weapon case, keyed by our own ids. Steam doesn't let web pages read its
// prices directly, so the deploy workflow runs this once a day.
//
//   node scripts/build-prices.mjs                    # download
//   node scripts/build-prices.mjs --from FILE        # use a local copy of the Steam averages
//   node scripts/build-prices.mjs --previous URL     # last published prices.json,
//                                                    # reused if the source fails
//
// A failing source never breaks the deploy: without usable prices the site is
// published without them and "Compare pricing" says so.

import { readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPrices, CURRENCIES, CURRENCY, isEstimated } from '../assets/pricing.js';
import { pickRates, settleDate, validatePrices } from './lib/prices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'prices.json');
const SOURCE = {
  name: 'CSGO Trader',
  url: 'https://csgotrader.app/',
  data: process.env.CS2_PRICES_URL || 'https://prices.csgotrader.app/latest/steam.json',
};
// The service's own estimates, the only source with a price per Doppler phase.
const ESTIMATES_URL = process.env.CS2_ESTIMATES_URL || 'https://prices.csgotrader.app/latest/csgotrader.json';
const MAX_ESTIMATE_AGE_DAYS = 7;
// US dollars to other currencies, from the same service.
const RATES_URL = process.env.CS2_RATES_URL || 'https://prices.csgotrader.app/latest/exchange_rates.json';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1];
}

async function download(url, attempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { json: await res.json(), modified: res.headers.get('last-modified') };
    } catch (err) {
      if (attempt >= attempts) throw new Error(`${url}: ${err.cause?.code || err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

async function loadSource() {
  const file = arg('--from');
  if (file) return { json: JSON.parse(await readFile(file, 'utf8')), modified: null };
  return download(SOURCE.data);
}

// Without estimates the Dopplers are published without a price.
async function loadEstimates() {
  try {
    const { json, modified } = await download(ESTIMATES_URL, 3);
    const age = modified ? (Date.now() - Date.parse(modified)) / 86400000 : 0;
    if (age > MAX_ESTIMATE_AGE_DAYS) throw new Error(`last updated ${Math.round(age)} days ago`);
    return json;
  } catch (err) {
    console.log(`::warning::Doppler estimates failed (${err.message}); publishing Dopplers without prices`);
    return {};
  }
}

async function loadRates(previous) {
  let raw = null;
  try {
    raw = (await download(RATES_URL, 3)).json;
  } catch (err) {
    console.log(`::warning::Exchange rates failed (${err.message}); using the last published ones if there are any`);
  }
  return pickRates(raw, CURRENCIES.filter((c) => c !== CURRENCY), previous?.rates);
}

async function loadPrevious() {
  const url = arg('--previous');
  if (!url) return null;
  try {
    const { json } = await download(url, 2);
    return json?.skins && json?.crates && json?.asOf ? json : null;
  } catch (err) {
    console.log(`No previously published prices (${err.message})`);
    return null;
  }
}

async function main() {
  const data = JSON.parse(await readFile(path.join(ROOT, 'data', 'skins.json'), 'utf8'));
  const previous = await loadPrevious();
  try {
    const { json, modified } = await loadSource();
    const prices = buildPrices(json, data, await loadEstimates());
    const { pricedCases, pricedSkins } = validatePrices(prices, data);
    const rates = await loadRates(previous);
    const stamp = modified && !Number.isNaN(Date.parse(modified)) ? new Date(modified) : new Date();
    const next = { asOf: stamp.toISOString(), currency: CURRENCY, rates, source: { name: SOURCE.name, url: SOURCE.url }, ...prices };
    next.asOf = settleDate(next, previous);
    await writeFile(OUT, JSON.stringify(next) + '\n');
    const dopplers = data.skins.filter((s) => isEstimated(s) && prices.skins[s.id]).length;
    console.log(`Wrote data/prices.json: ${pricedSkins} skins (${dopplers} Dopplers estimated), ${pricedCases} cases, prices from ${next.asOf}, rates ${JSON.stringify(rates)}`);
  } catch (err) {
    if (previous) {
      await writeFile(OUT, JSON.stringify(previous) + '\n');
      console.log(`::warning::Price source failed (${err.message}); keeping the prices from ${previous.asOf}`);
    } else {
      await rm(OUT, { force: true });
      console.log(`::warning::Price source failed (${err.message}); publishing without prices`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
