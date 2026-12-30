#!/usr/bin/env node
// Builds data/prices.json: recent Steam Market sale averages for every skin and
// weapon case, keyed by our own ids. Steam doesn't let web pages read its
// prices directly, so the deploy workflow runs this once a day.
//
//   node scripts/build-prices.mjs                    # download
//   node scripts/build-prices.mjs --from FILE        # use a local copy
//   node scripts/build-prices.mjs --previous URL     # last published prices.json,
//                                                    # reused if the source fails
//   node scripts/build-prices.mjs --steam-gaps       # also ask Steam for the Doppler
//                                                    # prices the source leaves out (several minutes)
//
// A failing source never breaks the deploy: without usable prices the site is
// published without them and "Compare pricing" says so.

import { readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPrices, CURRENCIES, CURRENCY, phaseGaps } from '../assets/pricing.js';
import { carryOver, oldestFirst, parseMoney, pickRates, settleDate, validatePrices } from './lib/prices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'prices.json');
const SOURCE = {
  name: 'CSGO Trader',
  url: 'https://csgotrader.app/',
  data: process.env.CS2_PRICES_URL || 'https://prices.csgotrader.app/latest/steam.json',
};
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SPACING_MS = 3500;
const PAUSE_MS = 120_000;
const MAX_PAUSES = 3;

// Steam only answers a limited number of these requests per address, so they
// are spaced out. When Steam says it's too many we wait once; if it still says
// so right after, we stop and the next run continues with what is left.
async function askSteam(names) {
  const found = {};
  let pauses = 0;
  let justPaused = false;
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (i) await sleep(SPACING_MS);
    const url = `https://steamcommunity.com/market/priceoverview/?appid=730&currency=1&market_hash_name=${encodeURIComponent(name)}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (res.status === 429) {
        if (justPaused || pauses >= MAX_PAUSES) {
          console.log(`Stopped at Steam's rate limit after ${i} of ${names.length} names`);
          break;
        }
        pauses++;
        justPaused = true;
        await sleep(PAUSE_MS);
        i--; // ask for the same name again
        continue;
      }
      justPaused = false;
      if (!res.ok) continue;
      const body = await res.json();
      const price = parseMoney(body?.median_price) ?? parseMoney(body?.lowest_price);
      if (body?.success) found[name] = { price, at: new Date().toISOString() };
    } catch (err) {
      console.log(`Skipped ${name}: ${err.message}`);
    }
  }
  return found;
}

async function main() {
  const data = JSON.parse(await readFile(path.join(ROOT, 'data', 'skins.json'), 'utf8'));
  const previous = await loadPrevious();
  try {
    const { json, modified } = await loadSource();
    const gaps = phaseGaps(json, data);
    const fresh = process.argv.includes('--steam-gaps') ? await askSteam(oldestFirst(gaps, previous?.direct)) : {};
    const direct = carryOver(gaps, fresh, previous?.direct);
    console.log(`${gaps.length} Doppler names missing from the source: ${Object.keys(fresh).length} answered by Steam now, ${Object.values(direct).filter((d) => d.price).length} priced in total`);
    for (const [name, { price }] of Object.entries(direct)) if (price) json[name] = { last_24h: price };
    const prices = buildPrices(json, data);
    const { pricedCases, pricedSkins } = validatePrices(prices, data);
    const rates = await loadRates(previous);
    const stamp = modified && !Number.isNaN(Date.parse(modified)) ? new Date(modified) : new Date();
    const next = { asOf: stamp.toISOString(), currency: CURRENCY, rates, source: { name: SOURCE.name, url: SOURCE.url }, direct, ...prices };
    next.asOf = settleDate(next, previous);
    await writeFile(OUT, JSON.stringify(next) + '\n');
    console.log(`Wrote data/prices.json: ${pricedSkins} skins, ${pricedCases} cases, prices from ${next.asOf}, rates ${JSON.stringify(rates)}`);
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
