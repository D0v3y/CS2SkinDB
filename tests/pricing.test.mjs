import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as PR from '../assets/pricing.js';
import { carryOver, oldestFirst, parseMoney, pickRates, settleDate, validatePrices } from '../scripts/lib/prices.mjs';

const data = JSON.parse(await readFile(new URL('../data/skins.json', import.meta.url), 'utf8'));
const byId = new Map(data.skins.map((s) => [s.id, s]));
const find = (name, phase = null) => data.skins.find((s) => s.name === name && s.phase === phase && s.crates.length);
const crateId = (name) => Object.keys(data.crates).find((k) => data.crates[k].name === name);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} ${a} vs ${b}`);

test('market names match Steam', () => {
  assert.equal(PR.marketName(find('AK-47 | Redline'), 'normal', 'Field-Tested'), 'AK-47 | Redline (Field-Tested)');
  assert.equal(PR.marketName(find('AK-47 | Redline'), 'stattrak', 'Field-Tested'), 'StatTrak™ AK-47 | Redline (Field-Tested)');
  assert.equal(PR.marketName(find('★ Karambit | Fade'), 'stattrak', 'Factory New'), '★ StatTrak™ Karambit | Fade (Factory New)');
  assert.equal(PR.marketName(find('★ Karambit'), 'normal', undefined), '★ Karambit');
  assert.equal(PR.marketName(find('AWP | Dragon Lore'), 'souvenir', 'Factory New'), 'Souvenir AWP | Dragon Lore (Factory New)');
});

test('the odds of every weapon case add up to 100%', () => {
  near(Object.values(PR.TIER_ODDS).reduce((a, b) => a + b, 0), 1);
  for (const [, crate] of Object.entries(data.crates).filter(([, c]) => c.type === 'Case')) {
    const seen = new Set();
    let total = 0;
    for (const id of crate.skins) {
      const s = byId.get(id);
      const key = `${s.weapon}|${s.finish}`;
      if (seen.has(key)) continue; // Doppler phases share one chance
      seen.add(key);
      total += PR.dropChance(s, crate, byId);
    }
    near(total, 1, crate.name);
  }
});

test('drop chance splits a tier evenly', () => {
  const fever = data.crates[crateId('Fever Case')];
  near(PR.dropChance(find('M4A4 | Choppa'), fever, byId), 0.7992 / 7);
  const chroma = data.crates[crateId('Chroma Case')];
  near(PR.dropChance(find('★ Karambit | Doppler', 'Ruby'), chroma, byId), 0.0026 / 30, 'phases count as one finish');
  assert.equal(PR.dropChance(find('AK-47 | Redline'), fever, byId), 0, 'not in this case');
  const terminal = data.crates[crateId('Sealed Genesis Terminal')];
  assert.equal(PR.dropChance(byId.get(terminal.skins[0]), terminal, byId), 0, 'terminals have no drop odds');
});

test('unbox options start with the cheapest case and average (case + key) / chance', () => {
  const fade = find('★ Karambit | Fade');
  const prices = { crates: Object.fromEntries(fade.crates.map((id, i) => [id, 50 - i])) };
  const options = PR.unboxOptions(fade, data, byId, prices);
  assert.equal(options.length, fade.crates.length);
  assert.ok(options.every((o, i) => !i || options[i - 1].casePrice <= o.casePrice));
  const [best] = options;
  assert.equal(best.id, fade.crates.at(-1));
  near(best.averageCost, (best.casePrice + 2.49) / best.chance);

  const one = { crates: { [fade.crates[0]]: [3, 30] } };
  assert.equal(PR.unboxOptions(fade, data, byId, one).length, 1, 'cases without a price are left out');
  assert.deepEqual(PR.unboxOptions(fade, data, byId, { crates: {} }), []);
});

test('skins outside weapon cases say why', () => {
  const reason = (s) => PR.noCaseReason(s, data);
  assert.equal(reason(find('AK-47 | Redline')), null);
  assert.equal(reason(byId.get(data.crates[crateId('Sealed Genesis Terminal')].skins[0])), 'terminal');
  assert.equal(reason(find('AWP | Dragon Lore')), 'souvenir');
  assert.equal(reason(data.skins.find((s) => s.name === 'M4A4 | Howl')), 'none');
});

test('only recent sales count as a price', () => {
  assert.equal(PR.pickPrice({ last_24h: 142.58, last_7d: 126.93, last_30d: 5 }), 142.58, 'today beats the weekly average');
  assert.equal(PR.pickPrice({ last_24h: 9, last_7d: 1.234, last_30d: 5 }), 1.23, 'a one-off sale does not');
  assert.equal(PR.pickPrice({ last_24h: 3 }), 3);
  assert.deepEqual(PR.pickPrice({ last_7d: null, last_30d: 5 }), [5, 30]);
  assert.deepEqual(PR.pickPrice({ steam: { last_7d: null, last_30d: null, last_90d: 7.5 } }), [7.5, 90]);
  assert.equal(PR.pickPrice({ last_7d: null, last_30d: null, last_90d: null, last_ever: 363 }), null);
  assert.equal(PR.pickPrice(undefined), null);
  assert.equal(PR.priceValue([5, 30]), 5);
  assert.equal(PR.priceWindow(5), 7);
});

test('building prices maps market names to our skins', () => {
  const redline = find('AK-47 | Redline');
  const out = PR.buildPrices(
    {
      'AK-47 | Redline (Field-Tested)': { last_7d: 40 },
      'AK-47 | Redline (Well-Worn)': { last_7d: 35 },
      'StatTrak™ AK-47 | Redline (Field-Tested)': { last_30d: 110 },
      '★ Bayonet | Blue Steel (Factory New)': { last_7d: 300 },
      'Fever Case': { last_7d: 0.9 },
      'Sealed Genesis Terminal': { last_7d: 0.1 },
    },
    data,
  );
  assert.deepEqual(out.skins[redline.id], { normal: { FT: 40, WW: 35 }, stattrak: { FT: [110, 30] } });
  assert.deepEqual(PR.cheapestListing(redline, out), { wear: 'WW', price: 35, entry: 35 });
  assert.deepEqual(out.crates, { [crateId('Fever Case')]: 0.9 }, 'only weapon cases are priced');

  const steel = data.skins.filter((s) => s.name === '★ Bayonet | Blue Steel');
  assert.equal(steel.length, 2);
  assert.deepEqual(steel.map((s) => Boolean(out.skins[s.id])), steel.map((s) => s.crates.length > 0), 'the unobtainable copy gets no price');
});

test('incomplete or frozen price data is caught', () => {
  assert.throws(() => validatePrices({ skins: {}, crates: {} }, data), /cases have a price/);
  const crates = Object.fromEntries(Object.entries(data.crates).filter(([, c]) => c.type === 'Case').map(([k]) => [k, 1]));
  assert.throws(() => validatePrices({ skins: { a: 1 }, crates }, data), /skins have a price/);

  const prev = { asOf: '2026-01-01T00:00:00Z', skins: { a: 1 }, crates: { b: 2 } };
  assert.equal(settleDate({ asOf: '2026-02-01T00:00:00Z', skins: { a: 1 }, crates: { b: 2 } }, prev), prev.asOf, 'unchanged numbers keep their date');
  assert.equal(settleDate({ asOf: '2026-02-01T00:00:00Z', skins: { a: 3 }, crates: { b: 2 } }, prev), '2026-02-01T00:00:00Z');
  assert.equal(settleDate({ asOf: 'now', skins: {}, crates: {} }, null), 'now');
});

test('Doppler prices missing from the source are filled from Steam', () => {
  const gaps = PR.phaseGaps({ '★ Karambit | Doppler (Factory New)': { last_7d: 1400 } }, data);
  assert.ok(!gaps.includes('★ Karambit | Doppler (Factory New)'), 'already priced');
  assert.ok(gaps.includes('★ StatTrak™ Karambit | Doppler (Factory New)'));
  assert.ok(gaps.every((n) => /Doppler/.test(n)));

  assert.equal(parseMoney('$1,387.48'), 1387.48);
  assert.equal(parseMoney(undefined), null);

  const now = Date.parse('2026-12-30');
  assert.deepEqual(oldestFirst(['a', 'b', 'c'], { a: { at: '2026-12-29' }, c: { at: '2026-12-20' } }), ['b', 'c', 'a']);
  const old = { a: { price: 1, at: '2026-12-28' }, b: { price: 2, at: '2026-12-01' }, c: { price: 3, at: '2026-12-29' }, gone: { price: 9, at: '2026-12-29' } };
  assert.deepEqual(carryOver(['a', 'b', 'c'], { a: { price: 5, at: '2026-12-30' } }, old, now), { a: { price: 5, at: '2026-12-30' }, c: old.c });
});

test('euros convert every price but use the real euro key price', () => {
  const redline = find('AK-47 | Redline');
  const phoenix = crateId('Operation Phoenix Weapon Case');
  const usd = { currency: 'USD', rates: { EUR: 0.9 }, crates: { [phoenix]: 4 }, skins: { [redline.id]: { normal: { FT: 30, WW: [20, 30] } } } };
  assert.deepEqual(PR.availableCurrencies(usd), ['USD', 'EUR']);
  assert.equal(PR.inCurrency(usd, 'USD'), usd);

  const eur = PR.inCurrency(usd, 'EUR');
  assert.equal(eur.currency, 'EUR');
  near(eur.skins[redline.id].normal.FT, 27);
  near(PR.cheapestListing(redline, eur).price, 18);
  assert.equal(PR.priceWindow(eur.skins[redline.id].normal.WW), 30, 'the age of a price is kept');
  const [option] = PR.unboxOptions(redline, data, byId, eur);
  near(option.casePrice, 3.6);
  near(option.openingCost, 3.6 + 2.35);
  assert.equal(usd.skins[redline.id].normal.FT, 30, 'the original is untouched');

  const noRate = { ...usd, rates: {} };
  assert.deepEqual(PR.availableCurrencies(noRate), ['USD']);
  assert.equal(PR.inCurrency(noRate, 'EUR'), noRate, 'without a rate it stays in dollars');
});

test('exchange rates are checked before use', () => {
  assert.deepEqual(pickRates({ EUR: 0.9431301925 }, ['EUR']), { EUR: 0.94313 });
  assert.deepEqual(pickRates(null, ['EUR'], { EUR: 0.95 }), { EUR: 0.95 }, 'falls back to the published rate');
  assert.deepEqual(pickRates({ EUR: 94 }, ['EUR'], { EUR: 0.95 }), { EUR: 0.95 }, 'ignores implausible rates');
  assert.deepEqual(pickRates({ EUR: '0.9' }, ['EUR']), {});
});
