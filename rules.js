'use strict';
/*
 * Lighthouse Keeper rules: the economy with no drawing, so a script can play it (sim.js).
 * Loaded by the page as a plain script (globals) and by Node with require().
 */
(function (root) {
  const SITES = [
    { name: 'Gull Point', toll: 5, every: 7 },
    { name: 'Saltrock', toll: 12, every: 6.5 },
    { name: 'Widow Reef', toll: 28, every: 6 },
    { name: 'Cape Ember', toll: 65, every: 5.5 },
    { name: 'Northgate Shoals', toll: 150, every: 5 },
    { name: 'The Long Light', toll: 360, every: 4.5 },
    { name: 'Seal Island', toll: 850, every: 4.2 },
    { name: 'Fathom Bar', toll: 2000, every: 4 },
    { name: 'Stormhaven', toll: 4800, every: 3.8 },
    { name: 'The Last Lamp', toll: 11500, every: 3.6 },
  ];
  const BUILD_COST = [0, 150, 1200, 9000, 60000, 400000, 2400000, 12000000, 55000000, 240000000];
  /** Share of normal earnings a keeper brings in while the game is closed, by Harbour Office level. */
  const AWAY_SHARE = [0.2, 0.25, 0.3, 0.35, 0.4];
  const officeCost = (S) => (S.office < AWAY_SHARE.length - 1 ? Math.round(800 * Math.pow(12, S.office)) : Infinity);
  /** Achievements: each one adds 3% to every toll, for good. */
  const RENOWN = 0.03;
  const ACHIEVEMENTS = [
    { id: 'first', name: 'First light', text: 'Guide your first ship past the rocks', test: (S) => S.guided >= 1 },
    { id: 'ships100', name: 'Busy waters', text: 'Guide 100 ships', test: (S) => S.guided >= 100 },
    { id: 'ships1k', name: 'Safe harbour', text: 'Guide 1,000 ships', test: (S) => S.guided >= 1000 },
    { id: 'ships10k', name: 'Legend of the coast', text: 'Guide 10,000 ships', test: (S) => S.guided >= 10000 },
    { id: 'storm', name: 'Weathered', text: 'Keep every lamp lit through a whole storm', test: (S) => S.stormsHeld >= 1 },
    { id: 'storm10', name: 'Storm keeper', text: 'Keep every lamp lit through 10 storms', test: (S) => S.stormsHeld >= 10 },
    { id: 'keeper', name: 'An extra pair of hands', text: 'Hire a keeper', test: (S) => S.houses.some((h) => h.keeper) },
    { id: 'keepers5', name: 'The keepers\' guild', text: 'Have 5 keepers', test: (S) => S.houses.filter((h) => h.keeper).length >= 5 },
    { id: 'lh2', name: 'A second light', text: 'Rebuild a second lighthouse', test: (S) => S.houses.length >= 2 },
    { id: 'lh4', name: 'A string of lights', text: 'Light 4 lighthouses', test: (S) => S.houses.length >= 4 },
    { id: 'lh7', name: 'Beacon coast', text: 'Light 7 lighthouses', test: (S) => S.houses.length >= 7 },
    { id: 'lh10', name: 'The whole coast', text: 'Light all 10 lighthouses', test: (S) => S.houses.length >= 10 },
    { id: 'lens5', name: 'Polished glass', text: 'Raise any lens to level 5', test: (S) => S.houses.some((h) => h.lens >= 5) },
    { id: 'lens10', name: 'Great lens', text: 'Raise any lens to level 10', test: (S) => S.houses.some((h) => h.lens >= 10) },
    { id: 'tank3', name: 'Deep cellars', text: 'Raise any tank to level 3', test: (S) => S.houses.some((h) => h.tank >= 3) },
    { id: 'office', name: 'Harbour office', text: 'Open the Harbour Office', test: (S) => S.office >= 1 },
    { id: 'office4', name: 'Harbourmaster', text: 'Raise the Harbour Office to its top level', test: (S) => S.office >= 4 },
    { id: 'rich', name: 'Toll collector', text: 'Earn 1,000,000 gold in all', test: (S) => S.earned >= 1e6 },
    { id: 'richer', name: 'Lord of the tolls', text: 'Earn 1,000,000,000 gold in all', test: (S) => S.earned >= 1e9 },
    { id: 'away', name: 'The lights stay on', text: 'Come back to a coast your keepers ran', test: (S) => S.awayRuns >= 1 },
  ];
  const MAX_AWAY = 8 * 3600;
  const STORM_EVERY = [110, 170];
  const STORM_LEN = 28;
  /** Seconds from a ship appearing to it reaching the rocks. */
  const SAIL = 3.3;

  /** Free oil for the first lamp when every lamp is dark and there is no gold: enough for a ship or two, even in a storm. */
  const RELIEF_OIL = 20;

  const oilPrice = (i) => 0.12 * (1 + i * 0.6);
  const cap = (h) => 60 * (1 + 0.6 * h.tank);
  const burn = (storm) => (storm ? 2 : 1);
  const renown = (S) => 1 + RENOWN * (S.ach ? S.ach.length : 0);
  const tollOf = (i, h, storm, S) => Math.round(SITES[i].toll * (1 + 0.4 * h.lens) * (storm ? 2 : 1) * (S ? renown(S) : 1));
  const lensCost = (i, h) => Math.round(SITES[i].toll * 10 * Math.pow(1.75, h.lens));
  const tankCost = (i, h) => Math.round(SITES[i].toll * 5 * Math.pow(1.9, h.tank));
  const keeperCost = (i) => Math.round(SITES[i].toll * 14);
  const lit = (h) => h.fuel > 0;
  const storming = (S) => S.time < S.stormUntil;

  function house() {
    return { fuel: 60, lens: 0, tank: 0, keeper: false, next: 3 };
  }
  function fresh(now) {
    return migrate({ v: 1, gold: 20, houses: [{ ...house(), next: 0.5 }], stormAt: 90, stormUntil: 0, time: 0, saved: now, guided: 0, wrecked: 0, muted: false, started: false });
  }
  /** Bring an older save up to date. */
  function migrate(S) {
    S.ships = S.ships || [];
    S.nextShip = S.nextShip || 1;
    S.office = S.office || 0;
    S.ach = S.ach || [];
    S.earned = S.earned || 0;
    S.stormsHeld = S.stormsHeld || 0;
    S.awayRuns = S.awayRuns || 0;
    S.stormDark = !!S.stormDark;
    return S;
  }

  function fillCost(S, i) {
    const h = S.houses[i];
    return Math.ceil((cap(h) - h.fuel) * oilPrice(i));
  }
  /** Buy as much oil as you can afford, up to a full tank. */
  function fill(S, i) {
    const h = S.houses[i];
    const room = cap(h) - h.fuel;
    if (room < 0.5) return false;
    const units = Math.min(room, S.gold / oilPrice(i));
    if (units < 0.5) return false;
    S.gold -= units * oilPrice(i);
    h.fuel += units;
    return true;
  }

  const price = {
    lens: (S, i) => lensCost(i, S.houses[i]),
    tank: (S, i) => tankCost(i, S.houses[i]),
    keeper: (S, i) => (S.houses[i].keeper ? Infinity : keeperCost(i)),
    office: (S) => officeCost(S),
    build: (S) => (S.houses.length < SITES.length ? BUILD_COST[S.houses.length] : Infinity),
  };
  function buy(S, kind, i) {
    const cost = price[kind](S, i);
    if (!(S.gold >= cost)) return false;
    S.gold -= cost;
    if (kind === 'lens') S.houses[i].lens++;
    else if (kind === 'tank') S.houses[i].tank++;
    else if (kind === 'keeper') S.houses[i].keeper = true;
    else if (kind === 'office') S.office++;
    else S.houses.push(house());
    return true;
  }

  /**
   * Advance the coast. `ev` gets 'storm', ('ship', ship) when one appears, and
   * ('pass' | 'wreck', ship, toll) when it reaches the rocks, and 'relief' when the harbour gives free oil.
   */
  function step(S, dt, rnd, ev) {
    S.time += dt;
    let storm = storming(S);
    // A storm just ended: count it if no lamp went dark.
    if (!storm && S.inStorm) {
      S.inStorm = false;
      if (!S.stormDark) S.stormsHeld++;
    }
    if (!storm && S.time >= S.stormAt) {
      S.inStorm = true;
      S.stormDark = false;
      S.stormUntil = S.time + STORM_LEN;
      S.stormAt = S.stormUntil + STORM_EVERY[0] + rnd() * (STORM_EVERY[1] - STORM_EVERY[0]);
      storm = true;
      ev && ev('storm');
    }
    S.houses.forEach((h, i) => {
      if (h.fuel > 0) h.fuel = Math.max(0, h.fuel - burn(storm) * dt);
      if (storm && h.fuel <= 0) S.stormDark = true;
      if (h.keeper && h.fuel < cap(h) * 0.3) fill(S, i);
      h.next -= dt;
      if (h.next <= 0) {
        h.next = SITES[i].every * (0.8 + rnd() * 0.4);
        const ship = { id: S.nextShip++, i, at: S.time + SAIL };
        S.ships.push(ship);
        ev && ev('ship', ship);
      }
    });
    for (let k = 0; k < S.ships.length; k++) {
      const s = S.ships[k];
      if (S.time < s.at) continue;
      S.ships.splice(k--, 1);
      const h = S.houses[s.i];
      if (h && lit(h)) {
        const t = tollOf(s.i, h, storm, S);
        S.gold += t;
        S.earned += t;
        S.guided++;
        ev && ev('pass', s, t);
      } else {
        S.wrecked++;
        ev && ev('wreck', s, 0);
      }
    }
    // Every lamp dark and less than the 1 gold Fill needs: no toll could ever come in again.
    if (S.gold < 1 && !S.houses.some(lit)) {
      S.houses[0].fuel = RELIEF_OIL;
      ev && ev('relief');
    }
    checkAchievements(S, ev);
  }

  function checkAchievements(S, ev) {
    for (const a of ACHIEVEMENTS) {
      if (S.ach.includes(a.id) || !a.test(S)) continue;
      S.ach.push(a.id);
      ev && ev('achievement', a);
    }
  }

  /** What the coast earned while the game was closed. Changes S; returns a summary or null. */
  function offline(S, seconds) {
    const away = Math.min(MAX_AWAY, Math.max(0, seconds));
    if (!S.started || away < 30) return null;
    // Storms come and go; average them in.
    const stormShare = STORM_LEN / ((STORM_EVERY[0] + STORM_EVERY[1]) / 2 + STORM_LEN);
    const avgBurn = 1 + stormShare;
    let earned = 0, ships = 0, lost = 0, oil = 0;
    S.houses.forEach((h, i) => {
      const n = away / SITES[i].every;
      // Storm tolls are only doubled for a keeper who is there to collect them.
      const tollAvg = SITES[i].toll * (1 + 0.4 * h.lens) * (h.keeper ? 1 : 1 + stormShare) * renown(S);
      let litFor;
      if (h.keeper) {
        litFor = away;
        oil += away * avgBurn * oilPrice(i);
      } else {
        litFor = Math.min(away, h.fuel / avgBurn);
        h.fuel = Math.max(0, h.fuel - away * avgBurn);
      }
      const passed = Math.floor(n * (litFor / away));
      ships += passed;
      lost += Math.floor(n) - passed;
      // Keepers run the light, but nobody is chasing tolls: only a share is collected.
      earned += passed * tollAvg * (h.keeper ? AWAY_SHARE[S.office] : 1);
    });
    const net = Math.max(0, Math.round(earned - oil));
    S.earned += net;
    if (S.houses.some((h) => h.keeper)) S.awayRuns++;
    S.gold += net;
    S.guided += ships;
    S.wrecked += lost;
    S.houses.forEach((h) => h.keeper && (h.fuel = cap(h)));
    const before = S.ach.length;
    checkAchievements(S);
    return { away, net, ships, lost, share: AWAY_SHARE[S.office], newAch: S.ach.slice(before) };
  }

  const api = { SITES, BUILD_COST, AWAY_SHARE, ACHIEVEMENTS, RENOWN, renown, officeCost, MAX_AWAY, STORM_LEN, SAIL, RELIEF_OIL, oilPrice, cap, burn, tollOf, lensCost, tankCost, keeperCost, lit, storming, house, fresh, migrate, fillCost, fill, price, buy, step, offline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LK = api;
})(typeof self !== 'undefined' ? self : this);
