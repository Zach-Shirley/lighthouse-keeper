'use strict';
// node --test tests/rules.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules.js');

const coast = (gold, fuel) => {
  const S = R.fresh(0);
  S.started = true;
  S.gold = gold;
  S.houses[0].fuel = fuel;
  return S;
};
const run = (S, seconds, ev) => {
  for (let t = 0; t < seconds; t += 0.1) R.step(S, 0.1, () => 0.5, ev);
};

test('spending the last gold with every lamp dark is not a dead end', () => {
  for (const stormUntil of [0, 1000]) {
    const S = coast(50.03, 0);
    S.stormUntil = stormUntil;
    assert.ok(R.buy(S, 'lens', 0));
    let relief = 0;
    run(S, 60, (kind) => kind === 'relief' && relief++);
    assert.ok(S.guided >= 1 && S.gold >= 1, `guided ${S.guided}, gold ${S.gold}`);
    assert.equal(relief, 1);
  }
});

test('no free oil while a lamp is lit or the gold can buy some', () => {
  const canBuy = coast(1, 0);
  run(canBuy, 60);
  assert.equal(canBuy.houses[0].fuel, 0);
  const second = coast(0, 0);
  second.houses.push(R.house());
  run(second, 5);
  assert.equal(second.houses[0].fuel, 0);
});
