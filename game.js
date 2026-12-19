'use strict';
/* Lighthouse Keeper: keep the lamps lit, guide ships past the rocks, light the whole coast. */

const KEY = 'lighthouse-keeper.save.v1';
const MAX_AWAY = 8 * 3600;
const SITES = [
  { name: 'Gull Point', toll: 5, every: 7 },
  { name: 'Saltrock', toll: 12, every: 6.5 },
  { name: 'Widow Reef', toll: 28, every: 6 },
  { name: 'Cape Ember', toll: 65, every: 5.5 },
  { name: 'Northgate Shoals', toll: 150, every: 5 },
  { name: 'The Long Light', toll: 360, every: 4.5 },
];
const BUILD_COST = [0, 120, 600, 3000, 15000, 80000];
const OIL_PRICE = (i) => 0.12 * (1 + i * 0.6);
const STORM_EVERY = [110, 170];
const STORM_LEN = 28;

const cap = (h) => 60 * (1 + 0.6 * h.tank);
const burn = (storm) => (storm ? 2 : 1);
const tollOf = (i, h, storm) => Math.round(SITES[i].toll * (1 + 0.5 * h.lens) * (storm ? 2 : 1));
const lensCost = (i, h) => Math.round(SITES[i].toll * 8 * Math.pow(2.1, h.lens));
const tankCost = (i, h) => Math.round(SITES[i].toll * 5 * Math.pow(1.9, h.tank));
const keeperCost = (i) => Math.round(SITES[i].toll * 14);

function fresh() {
  return { v: 1, gold: 20, houses: [house()], stormAt: 90, stormUntil: 0, time: 0, saved: Date.now(), guided: 0, wrecked: 0, muted: false, started: false };
}
function house() {
  return { fuel: 60, lens: 0, tank: 0, keeper: false, next: 3 };
}

let S = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && Array.isArray(s.houses) && s.houses.length) return s;
  } catch (e) {
    /* storage blocked or corrupt: start fresh */
  }
  return fresh();
}
function save() {
  S.saved = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    /* not fatal */
  }
}

const storming = () => S.time < S.stormUntil;

/* ---------- Offline: what the coast earned while the game was closed ---------- */
function catchUp() {
  const away = Math.min(MAX_AWAY, Math.max(0, (Date.now() - S.saved) / 1000));
  if (!S.started || away < 30) return null;
  // Storms come and go; average them in (about 1 in 5 seconds is stormy).
  const stormShare = STORM_LEN / ((STORM_EVERY[0] + STORM_EVERY[1]) / 2 + STORM_LEN);
  const avgBurn = 1 + stormShare;
  let earned = 0, ships = 0, lost = 0, oil = 0;
  S.houses.forEach((h, i) => {
    const n = away / SITES[i].every;
    const tollAvg = SITES[i].toll * (1 + 0.5 * h.lens) * (1 + stormShare);
    let litFor;
    if (h.keeper) {
      litFor = away;
      const used = away * avgBurn;
      oil += used * OIL_PRICE(i);
    } else {
      litFor = Math.min(away, h.fuel / avgBurn);
      h.fuel = Math.max(0, h.fuel - away * avgBurn);
    }
    const lit = Math.floor(n * (litFor / away));
    ships += lit;
    lost += Math.floor(n) - lit;
    earned += lit * tollAvg;
  });
  const net = Math.max(0, Math.round(earned - oil));
  S.gold += net;
  S.guided += ships;
  S.wrecked += lost;
  S.houses.forEach((h) => h.keeper && (h.fuel = cap(h)));
  return { away, net, ships, lost };
}

/* ---------- Sound (quiet synthesized cues) ---------- */
let ac = null;
function tone(freq, dur, type = 'sine', vol = 0.05) {
  if (S.muted) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + dur);
  } catch (e) {
    /* no audio */
  }
}
const sfx = {
  toll: () => tone(880, 0.25, 'triangle', 0.035),
  wreck: () => tone(90, 0.5, 'sawtooth', 0.04),
  buy: () => tone(520, 0.12, 'square', 0.025),
  storm: () => tone(60, 1.2, 'sawtooth', 0.04),
};

/* ---------- Scene ---------- */
const cv = document.getElementById('sea');
const ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1;
const ships = [];
const floats = [];
const drops = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() }));

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = cv.clientWidth;
  H = Math.round(Math.max(220, Math.min(420, W * (W < 640 ? 0.78 : 0.42))));
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.height = H + 'px';
}
window.addEventListener('resize', resize);

const slots = () => Math.min(SITES.length, S.houses.length + (S.houses.length < SITES.length ? 1 : 0));
const shoreY = () => H * 0.8;
const towerX = (i) => (W * (i + 0.5)) / slots();

function spawnShip(i) {
  const x = towerX(i), dir = i % 2 ? -1 : 1;
  ships.push({ i, t: 0, dur: 6, x0: x - dir * W * 0.35, y0: H * 0.12 + Math.random() * H * 0.1, x1: x + dir * 18, y1: shoreY() - 42, x2: x + dir * W * 0.6, y2: H * 0.3, done: false, wreck: false, dir });
}

function lit(h) {
  return h.fuel > 0;
}

function shipPos(s) {
  const k = s.t / s.dur;
  if (k < 0.55) {
    const u = k / 0.55;
    return { x: s.x0 + (s.x1 - s.x0) * u, y: s.y0 + (s.y1 - s.y0) * u };
  }
  if (s.wreck) return { x: s.x1, y: s.y1 + Math.min(14, (k - 0.55) * 40) };
  const u = (k - 0.55) / 0.45;
  return { x: s.x1 + (s.x2 - s.x1) * u, y: s.y1 + (s.y2 - s.y1) * u };
}

function draw() {
  const storm = storming();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Sky and sea.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, storm ? '#0a0f1c' : '#0f1c33');
  g.addColorStop(0.55, storm ? '#13203a' : '#16304f');
  g.addColorStop(1, '#0b1626');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Waves.
  ctx.strokeStyle = storm ? 'rgba(150,180,230,0.22)' : 'rgba(150,190,235,0.14)';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 9; r++) {
    const y = H * 0.1 + r * (H * 0.075);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 12) {
      const yy = y + Math.sin(x * 0.03 + S.time * (storm ? 2.4 : 1.1) + r) * (storm ? 4 : 2);
      x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy);
    }
    ctx.stroke();
  }
  // Beams (behind the towers).
  S.houses.forEach((h, i) => {
    if (!lit(h)) return;
    const x = towerX(i), y = shoreY() - 58;
    const a = S.time * 0.9 + i * 1.7;
    const len = Math.max(W, H) * 0.9;
    const spread = 0.16;
    const bg = ctx.createRadialGradient(x, y, 4, x, y, len);
    bg.addColorStop(0, 'rgba(255,226,140,0.42)');
    bg.addColorStop(1, 'rgba(255,226,140,0)');
    ctx.fillStyle = bg;
    for (const off of [0, Math.PI]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, len, a + off - spread, a + off + spread);
      ctx.closePath();
      ctx.fill();
    }
  });
  // Ships.
  for (const s of ships) {
    const p = shipPos(s);
    const fade = s.wreck ? Math.max(0, 1 - (s.t / s.dur - 0.55) * 2.2) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(p.x, p.y);
    ctx.scale(s.dir * (s.t / s.dur > 0.55 && !s.wreck ? -1 : 1), 1);
    if (s.wreck) ctx.rotate(0.5);
    ctx.fillStyle = '#5b3b26';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.lineTo(9, 6);
    ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -1);
    ctx.lineTo(11, -1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3a2a1e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.restore();
  }
  // Rocks and shore.
  const sy = shoreY();
  ctx.fillStyle = '#1d1a17';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, sy + 6);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, sy + Math.sin(x * 0.05) * 5 + 4);
  ctx.lineTo(W, H);
  ctx.fill();
  for (let i = 0; i < slots(); i++) {
    const x = towerX(i);
    ctx.fillStyle = '#2a2622';
    for (const [dx, dy, r] of [[-26, -30, 7], [22, -34, 6], [-8, -40, 5], [30, -24, 5]]) {
      ctx.beginPath();
      ctx.arc(x + dx, sy + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Towers.
  for (let i = 0; i < slots(); i++) {
    const x = towerX(i), h = S.houses[i];
    const scale = Math.min(1, W / slots() / 70);
    ctx.save();
    ctx.translate(x, sy);
    ctx.scale(scale, scale);
    if (!h) {
      // A ruin waiting to be rebuilt.
      ctx.fillStyle = '#3a3631';
      ctx.fillRect(-9, -26, 18, 26);
      ctx.fillStyle = '#8fa0b8';
      ctx.font = '600 11px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('ruin', 0, 14);
      ctx.restore();
      continue;
    }
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(-7, -52);
    ctx.lineTo(7, -52);
    ctx.lineTo(11, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c8323c';
    ctx.fillRect(-9.5, -20, 19, 7);
    ctx.fillRect(-8, -40, 16, 6);
    ctx.fillStyle = '#2b3442';
    ctx.fillRect(-10, -55, 20, 4);
    const on = lit(h);
    const low = on && h.fuel < cap(h) * 0.2;
    ctx.fillStyle = on ? (low && Math.sin(S.time * 12) > 0 ? '#a8823a' : '#ffd86b') : '#33302b';
    ctx.fillRect(-6, -64, 12, 9);
    if (on) {
      ctx.fillStyle = 'rgba(255,216,107,0.25)';
      ctx.beginPath();
      ctx.arc(0, -60, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2b3442';
    ctx.beginPath();
    ctx.moveTo(-8, -64);
    ctx.lineTo(0, -72);
    ctx.lineTo(8, -64);
    ctx.fill();
    if (h.keeper) {
      ctx.fillStyle = '#9fc4ff';
      ctx.beginPath();
      ctx.arc(16, -6, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(14, -2, 4, 6);
    }
    ctx.restore();
  }
  // Rain.
  if (storm) {
    ctx.strokeStyle = 'rgba(190,210,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      const x = ((d.x * W + S.time * 60 * d.s) % W + W) % W;
      const y = ((d.y * H + S.time * 400 * d.s) % H + H) % H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 12);
    }
    ctx.stroke();
    if (Math.sin(S.time * 1.3) > 0.995) {
      ctx.fillStyle = 'rgba(220,230,255,0.25)';
      ctx.fillRect(0, 0, W, H);
    }
  }
  // Floating toll numbers.
  ctx.textAlign = 'center';
  ctx.font = '700 14px system-ui';
  for (const f of floats) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.4);
    ctx.fillStyle = f.good ? '#ffd86b' : '#ff7b84';
    ctx.fillText(f.text, f.x, f.y - f.t * 26);
  }
  ctx.globalAlpha = 1;
}

/* ---------- Simulation ---------- */
let paused = false;
function step(dt) {
  S.time += dt;
  const storm = storming();
  if (!storm && S.time >= S.stormAt) {
    S.stormUntil = S.time + STORM_LEN;
    S.stormAt = S.stormUntil + STORM_EVERY[0] + Math.random() * (STORM_EVERY[1] - STORM_EVERY[0]);
    sfx.storm();
  }
  S.houses.forEach((h, i) => {
    if (h.fuel > 0) h.fuel = Math.max(0, h.fuel - burn(storm) * dt);
    if (h.keeper && h.fuel < cap(h) * 0.3) fill(i, true);
    h.next -= dt;
    if (h.next <= 0) {
      h.next = SITES[i].every * (0.8 + Math.random() * 0.4);
      spawnShip(i);
    }
  });
  for (const s of ships) {
    s.t += dt;
    if (!s.done && s.t / s.dur >= 0.55) {
      s.done = true;
      const h = S.houses[s.i];
      if (h && lit(h)) {
        const t = tollOf(s.i, h, storm);
        S.gold += t;
        S.guided++;
        floats.push({ text: '+' + fmt(t), x: s.x1, y: s.y1 - 20, t: 0, good: true });
        sfx.toll();
      } else {
        s.wreck = true;
        S.wrecked++;
        floats.push({ text: 'wrecked', x: s.x1, y: s.y1 - 20, t: 0, good: false });
        sfx.wreck();
      }
    }
  }
  for (let k = ships.length - 1; k >= 0; k--) if (ships[k].t >= ships[k].dur) ships.splice(k, 1);
  for (let k = floats.length - 1; k >= 0; k--) if ((floats[k].t += dt) > 1.4) floats.splice(k, 1);
}

/* ---------- Actions ---------- */
function fillCost(i) {
  const h = S.houses[i];
  return Math.ceil((cap(h) - h.fuel) * OIL_PRICE(i));
}
function fill(i, auto) {
  const h = S.houses[i];
  const room = cap(h) - h.fuel;
  if (room < 0.5) return false;
  // Buy as much oil as you can afford.
  const units = Math.min(room, S.gold / OIL_PRICE(i));
  if (units < 0.5) return false;
  S.gold -= units * OIL_PRICE(i);
  h.fuel += units;
  if (!auto) sfx.buy();
  return true;
}
function buy(cost, fn) {
  if (S.gold < cost) return;
  S.gold -= cost;
  fn();
  sfx.buy();
  render(true);
  save();
}
const act = {
  fill: (i) => {
    fill(i, false);
    render(true);
  },
  lens: (i) => buy(lensCost(i, S.houses[i]), () => S.houses[i].lens++),
  tank: (i) => buy(tankCost(i, S.houses[i]), () => S.houses[i].tank++),
  keeper: (i) => buy(keeperCost(i), () => (S.houses[i].keeper = true)),
  build: () => buy(BUILD_COST[S.houses.length], () => S.houses.push(house())),
};

/* ---------- Cards ---------- */
const fmt = (n) => {
  n = Math.floor(n);
  if (n < 10000) return String(n);
  if (n < 1e6) return (n / 1e3).toFixed(n < 1e5 ? 1 : 0) + 'k';
  return (n / 1e6).toFixed(2) + 'M';
};
const cards = document.getElementById('cards');
let lastHtml = '';
function render(force) {
  document.getElementById('gold').textContent = fmt(S.gold);
  const storm = storming();
  const w = document.getElementById('weather');
  w.className = 'weather' + (storm ? ' storm' : '');
  w.textContent = storm ? `Storm! Oil burns 2× · tolls 2× · ${Math.ceil(S.stormUntil - S.time)}s` : `Calm seas · next storm in ${Math.max(0, Math.ceil(S.stormAt - S.time))}s · ${fmt(S.guided)} ships guided`;
  const html =
    S.houses
      .map((h, i) => {
        return `<div class="card" data-card="${i}">
        <h3>${SITES[i].name}<span data-oil="${i}"></span></h3>
        <div class="fuel"><div data-bar="${i}"></div></div>
        <div class="meta">Toll <b data-toll="${i}"></b> · a ship every ~${SITES[i].every}s · tank ${Math.round(cap(h))}${h.keeper ? ' · keeper refills' : ''}</div>
        <div class="row">
          <button data-a="fill" data-i="${i}">Fill<small data-fs="${i}"></small></button>
          <button data-a="lens" data-i="${i}">Lens ${h.lens + 1}<small>${fmt(lensCost(i, h))} · +50% toll</small></button>
          <button data-a="tank" data-i="${i}">Tank ${h.tank + 1}<small>${fmt(tankCost(i, h))} · +60% oil</small></button>
          ${h.keeper ? '' : `<button data-a="keeper" data-i="${i}">Hire keeper<small>${fmt(keeperCost(i))} · auto-refill</small></button>`}
        </div></div>`;
      })
      .join('') +
    (S.houses.length < SITES.length
      ? `<div class="card build"><h3 style="justify-content:center">Rebuild ${SITES[S.houses.length].name}</h3><div class="meta">Tolls of ${fmt(SITES[S.houses.length].toll)} and more ships</div><div class="row"><button class="primary" data-a="build">Build · ${fmt(BUILD_COST[S.houses.length])} gold</button></div></div>`
      : `<div class="card build"><h3 style="justify-content:center">The whole coast is lit</h3><div class="meta">${fmt(S.guided)} ships guided · ${fmt(S.wrecked)} lost</div></div>`);
  if (force || html !== lastHtml) {
    cards.innerHTML = html;
    lastHtml = html;
  }
  // Which buttons you can afford also changes by the moment.
  const price = { lens: (i) => lensCost(i, S.houses[i]), tank: (i) => tankCost(i, S.houses[i]), keeper: (i) => keeperCost(i), build: () => BUILD_COST[S.houses.length] };
  cards.querySelectorAll('button[data-a]').forEach((b) => {
    const a = b.dataset.a, i = Number(b.dataset.i);
    b.disabled = a === 'fill' ? fillCost(i) < 1 || S.gold < 1 : S.gold < price[a](i);
  });
  S.houses.forEach((h, i) => {
    const fs = cards.querySelector(`[data-fs="${i}"]`);
    if (fs) fs.textContent = fillCost(i) < 1 ? 'full' : `${fmt(Math.min(fillCost(i), S.gold))} gold`;
  });
  // Numbers that change every moment are patched in place, so buttons never get rebuilt under a finger.
  S.houses.forEach((h, i) => {
    const bar = cards.querySelector(`[data-bar="${i}"]`);
    cards.querySelector(`[data-card="${i}"]`)?.classList.toggle('dark', !lit(h));
    const toll = cards.querySelector(`[data-toll="${i}"]`);
    if (toll) toll.textContent = fmt(tollOf(i, h, storm));
    if (bar) bar.style.width = `${(100 * h.fuel) / cap(h)}%`;
    const oil = cards.querySelector(`[data-oil="${i}"]`);
    if (oil) oil.textContent = lit(h) ? `lit · ${Math.floor(h.fuel / burn(storm))}s of oil · fill ${fmt(fillCost(i))}g` : 'DARK: ships are wrecking';
  });
}
cards.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b || b.disabled) return;
  act[b.dataset.a](Number(b.dataset.i));
});
// Tapping a tower fills it.
cv.addEventListener('pointerdown', (e) => {
  const r = cv.getBoundingClientRect();
  const x = e.clientX - r.left;
  for (let i = 0; i < S.houses.length; i++) if (Math.abs(x - towerX(i)) < Math.max(26, W / slots() / 2.5) && e.clientY - r.top > H * 0.45) act.fill(i);
});

/* ---------- Controls ---------- */
const $ = (id) => document.getElementById(id);
function setPaused(p) {
  paused = p;
  $('btn-pause').textContent = p ? 'Resume' : 'Pause';
  $('paused').classList.toggle('hidden', !p);
}
function setMuted(m) {
  S.muted = m;
  $('btn-mute').textContent = m ? 'Muted' : 'Sound';
  save();
}
$('btn-pause').onclick = () => setPaused(!paused);
$('btn-mute').onclick = () => setMuted(!S.muted);
$('btn-help').onclick = () => $('help').classList.remove('hidden');
$('help-close').onclick = () => $('help').classList.add('hidden');
$('away-close').onclick = () => $('away').classList.add('hidden');
$('start').onclick = () => {
  S.started = true;
  $('intro').classList.add('hidden');
  save();
};
window.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault();
    setPaused(!paused);
  } else if (e.key === 'm' || e.key === 'M') setMuted(!S.muted);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save();
  else {
    const r = catchUp();
    if (r) showAway(r);
  }
});
window.addEventListener('pagehide', save);

function showAway(r) {
  const h = Math.floor(r.away / 3600), m = Math.floor((r.away % 3600) / 60);
  $('away-text').innerHTML = `You were gone ${h ? h + 'h ' : ''}${m}m. Your coast guided <b>${fmt(r.ships)}</b> ships and earned <b>${fmt(r.net)} gold</b> after oil.${r.lost ? ` ${fmt(r.lost)} ships were lost on dark rocks: hire keepers to keep the lamps lit while you are away.` : ''}`;
  $('away').classList.remove('hidden');
  render(true);
}

/* ---------- Start ---------- */
setMuted(S.muted);
resize();
if (S.started) {
  $('intro').classList.add('hidden');
  const r = catchUp();
  if (r) showAway(r);
}
let last = performance.now(), saveT = 0, uiT = 0;
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  if (!paused && S.started && $('away').classList.contains('hidden')) {
    step(dt);
    saveT += dt;
    if (saveT > 5) {
      saveT = 0;
      save();
    }
  }
  draw();
  if ((uiT += dt) > 0.25) {
    uiT = 0;
    render(false);
  }
  requestAnimationFrame(frame);
}
render(true);
requestAnimationFrame(frame);
window.__lk = { get S() { return S; }, step, act };
