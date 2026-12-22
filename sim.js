'use strict';
/*
 * Balance check: simulated keepers play the real rules (rules.js).
 *   node sim.js            all styles, several seeds
 * Styles:
 *   engaged  plays 30 min, leaves for 2 h, repeats; checks every 10 s
 *   casual   plays 10 min, leaves for 4 h
 *   lazy     plays 3 min, leaves for 8 h (overnight style)
 * Also reports active vs away gold per hour at the same coast.
 */
const R = require('./rules.js');

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Income per second of the coast as it stands, with lamps lit (used to judge whether to save up). */
function rate(S) {
  return S.houses.reduce((t, h, i) => t + R.tollOf(i, h, false) / R.SITES[i].every - R.oilPrice(i), 0);
}

/** One look at the coast: what a sensible player taps. */
function think(S) {
  for (let i = 0; i < S.houses.length; i++) if (!S.houses[i].keeper && S.houses[i].fuel < R.cap(S.houses[i]) * 0.35) R.fill(S, i);
  for (let guard = 0; guard < 50; guard++) {
    const opts = [];
    const bc = R.price.build(S);
    if (bc < Infinity) opts.push({ kind: 'build', i: 0, cost: bc, value: (R.SITES[S.houses.length].toll / R.SITES[S.houses.length].every) * 1.6 });
    S.houses.forEach((h, i) => {
      if (!h.keeper) opts.push({ kind: 'keeper', i, cost: R.keeperCost(i), value: (R.tollOf(i, h, false) / R.SITES[i].every) * 3 });
      opts.push({ kind: 'lens', i, cost: R.lensCost(i, h), value: (0.5 * R.SITES[i].toll) / R.SITES[i].every });
      if (!h.keeper) opts.push({ kind: 'tank', i, cost: R.tankCost(i, h), value: (R.tollOf(i, h, false) / R.SITES[i].every) * 0.3 });
    });
    if (R.officeCost && R.officeCost(S) < Infinity && S.houses.some((h) => h.keeper)) opts.push({ kind: 'office', i: 0, cost: R.officeCost(S), value: rate(S) * 0.1 * 0.6 });
    opts.sort((a, b) => a.cost / a.value - b.cost / b.value);
    const best = opts[0];
    if (!best) return;
    // Save up for the best option if it comes within 3 minutes; otherwise take something cheaper now.
    const pick = S.gold >= best.cost ? best : best.cost - S.gold < rate(S) * 180 ? null : opts.find((o) => S.gold >= o.cost && o.cost < S.gold * 0.5);
    if (!pick || !R.buy(S, pick.kind, pick.i)) return;
  }
}

function run(style, seed, hours) {
  const rnd = mulberry(seed);
  const S = R.fresh(0);
  S.started = true;
  const plan = { engaged: [1800, 7200], casual: [600, 14400], lazy: [180, 28800] }[style];
  let wall = 0, played = 0;
  const built = [];
  const log = [];
  while (wall < hours * 3600) {
    // A session.
    const g0 = S.gold;
    for (let t = 0; t < plan[0]; t += 0.5) {
      R.step(S, 0.5, rnd);
      if (t % 10 === 0) think(S);
      if (S.houses.length > built.length) built.push({ wallH: +(wall / 3600 + t / 3600).toFixed(2), playedM: Math.round((played + t) / 60) });
    }
    wall += plan[0];
    played += plan[0];
    think(S);
    const activeRate = (S.gold - g0) / plan[0];
    // Away.
    const g1 = S.gold;
    const r = R.offline(S, plan[1]);
    S.time += 0; // the in-game clock does not run while closed
    wall += plan[1];
    log.push({ wall: wall / 3600, houses: S.houses.length, activePerH: activeRate * 3600, awayPerH: r ? ((S.gold - g1) / plan[1]) * 3600 : 0, lost: r ? r.lost : 0 });
    think(S);
  }
  return { built, log, S };
}

/** Same coast, one hour of active play vs one hour closed. */
function compare(S, seed) {
  const a = JSON.parse(JSON.stringify(S));
  const b = JSON.parse(JSON.stringify(S));
  const rnd = mulberry(seed);
  const g = a.gold;
  for (let t = 0; t < 3600; t += 0.5) {
    R.step(a, 0.5, rnd);
    if (t % 10 === 0) for (let i = 0; i < a.houses.length; i++) if (!a.houses[i].keeper) R.fill(a, i);
  }
  const gb = b.gold;
  R.offline(b, 3600);
  return { active: Math.round(a.gold - g), away: Math.round(b.gold - gb) };
}

const seeds = [1, 2, 3, 4, 5];
const HOURS = Number(process.env.HOURS || 72);
for (const style of ['engaged', 'casual', 'lazy']) {
  console.log(`\n== ${style}`);
  for (const seed of seeds) {
    const { built, log, S } = run(style, seed, HOURS);
    const at = (h) => log.find((l) => l.wall >= h) || log[log.length - 1];
    const fmt = (l) => `${l.houses}lh act ${Math.round(l.activePerH)}/h away ${Math.round(l.awayPerH)}/h`;
    console.log(`seed ${seed}: ach ${S.ach ? S.ach.length : '-'} office ${S.office ?? '-'} built ${built.map((b) => `${b.wallH}h(${b.playedM}m)`).join(' ')} | 12h: ${fmt(at(12))} | end: ${fmt(at(HOURS))} | lens ${S.houses.map((h) => h.lens).join(',')} gold ${Math.round(S.gold)}`);
    if (seed === 1) {
      const c = compare(S, 9);
      console.log(`   same coast, 1 h: active ${c.active} vs closed ${c.away} (${Math.round((100 * c.away) / c.active)}%)`);
    }
  }
}
