'use strict';
/* Lighthouse Keeper: keep the lamps lit, guide ships past the rocks, light the whole coast. The economy lives in rules.js. */

const { SITES, AWAY_SHARE, ACHIEVEMENTS, RENOWN, cap, burn, lit, lensCost, tankCost, keeperCost, officeCost, fillCost: costToFill } = LK;
const tollOf = (i, h, storm) => LK.tollOf(i, h, storm, S);
const fillCost = (i) => costToFill(S, i);
const storming = () => LK.storming(S);
const KEY = 'lighthouse-keeper.save.v1';

let S = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    // Saves from v1 load as they are; new fields are filled in.
    if (s && s.v === 1 && Array.isArray(s.houses) && s.houses.length) return LK.migrate(s);
  } catch (e) {
    /* storage blocked or corrupt: start fresh */
  }
  return LK.fresh(Date.now());
}
function save() {
  S.saved = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    /* not fatal */
  }
}

/* ---------- Offline: what the coast earned while the game was closed ---------- */
function catchUp() {
  const now = Date.now();
  const r = LK.offline(S, (now - S.saved) / 1000);
  // This time is paid for now. A page opened in a background tab counts again when it is first shown.
  S.saved = now;
  return r;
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

function spawnShip(i, id) {
  const x = towerX(i), dir = i % 2 ? -1 : 1;
  ships.push({ id, i, t: 0, dur: 6, x0: x - dir * W * 0.35, y0: H * 0.12 + Math.random() * H * 0.1, x1: x + dir * 18, y1: shoreY() - 42, x2: x + dir * W * 0.6, y2: H * 0.3, done: false, wreck: false, dir });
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
// True only when the player pressed Pause, not when leaving the window paused the night.
let pausedByPlayer = false;
function step(dt) {
  LK.step(S, dt, Math.random, (kind, x, toll) => {
    if (kind === 'storm') sfx.storm();
    else if (kind === 'ship') spawnShip(x.i, x.id);
    else if (kind === 'achievement') achieved(x);
    else if (kind === 'relief') toast('Out of oil and gold', `The harbour gave ${SITES[0].name} a little free oil.`);
    else {
      // A ship reached the rocks: its picture is wherever it is now (none after a reload).
      const v = ships.find((k) => k.id === x.id);
      const at = v || { x1: towerX(x.i), y1: shoreY() - 42 };
      if (v) v.wreck = kind === 'wreck';
      floats.push(kind === 'pass' ? { text: '+' + fmt(toll), x: at.x1, y: at.y1 - 20, t: 0, good: true } : { text: 'wrecked', x: at.x1, y: at.y1 - 20, t: 0, good: false });
      kind === 'pass' ? sfx.toll() : sfx.wreck();
    }
  });
  for (const v of ships) v.t += dt;
  for (let k = ships.length - 1; k >= 0; k--) if (ships[k].t >= ships[k].dur) ships.splice(k, 1);
  for (let k = floats.length - 1; k >= 0; k--) if ((floats[k].t += dt) > 1.4) floats.splice(k, 1);
}

/* ---------- Achievements ---------- */
const toasts = document.getElementById('toasts');
function toast(title, text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<b>${title}</b><span>${text}</span>`;
  toasts.appendChild(el);
  setTimeout(() => el.remove(), 4000);
  // One message at a time.
  while (toasts.children.length > 1) toasts.firstChild.remove();
}
function achieved(a) {
  sfx.buy();
  toast(a.name, `${a.text} · tolls +${Math.round(RENOWN * 100)}%`);
  renderLog();
}
function renderLog() {
  document.getElementById('log-count').textContent = `${S.ach.length}/${ACHIEVEMENTS.length}`;
  document.getElementById('log-list').innerHTML =
    `<p class="muted">Each one adds ${Math.round(RENOWN * 100)}% to every toll, for good. Now: +${Math.round(RENOWN * 100 * S.ach.length)}%.</p>` +
    ACHIEVEMENTS.map((a) => `<li class="${S.ach.includes(a.id) ? 'got' : ''}"><b>${S.ach.includes(a.id) ? '★' : '☆'} ${a.name}</b><span>${a.text}</span></li>`).join('');
}

/* ---------- Actions ---------- */
function buy(kind, i) {
  if (!LK.buy(S, kind, i)) return;
  sfx.buy();
  render(true);
  save();
}
const act = {
  fill: (i) => {
    if (LK.fill(S, i)) sfx.buy();
    render(true);
  },
  lens: (i) => buy('lens', i),
  tank: (i) => buy('tank', i),
  keeper: (i) => buy('keeper', i),
  office: () => buy('office'),
  build: () => buy('build'),
};

/* ---------- Cards ---------- */
const fmt = (n) => {
  n = Math.floor(n);
  if (n < 10000) return String(n);
  if (n < 1e6) return (n / 1e3).toFixed(n < 1e5 ? 1 : 0) + 'k';
  if (n < 1e9) return (n / 1e6).toFixed(n < 1e8 ? 2 : 1) + 'M';
  return (n / 1e9).toFixed(2) + 'B';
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
          <button data-a="lens" data-i="${i}">Lens ${h.lens + 1}<small>${fmt(lensCost(i, h))} · +40% toll</small></button>
          <button data-a="tank" data-i="${i}">Tank ${h.tank + 1}<small>${fmt(tankCost(i, h))} · +60% oil</small></button>
          ${h.keeper ? '' : `<button data-a="keeper" data-i="${i}">Hire keeper<small>${fmt(keeperCost(i))} · auto-refill</small></button>`}
        </div></div>`;
      })
      .join('') +
    (S.houses.length < SITES.length
      ? `<div class="card build"><h3 style="justify-content:center">Rebuild ${SITES[S.houses.length].name}</h3><div class="meta">Tolls of ${fmt(SITES[S.houses.length].toll)} and more ships</div><div class="row"><button class="primary" data-a="build">Build · ${fmt(LK.BUILD_COST[S.houses.length])} gold</button></div></div>`
      : `<div class="card build"><h3 style="justify-content:center">The whole coast is lit</h3><div class="meta">${fmt(S.guided)} ships guided · ${fmt(S.wrecked)} lost</div></div>`) +
    // The Harbour Office opens once you have a keeper: it decides how much keepers collect while you are away.
    (S.houses.some((h) => h.keeper)
      ? `<div class="card office"><h3>Harbour Office<span>level ${S.office}</span></h3><div class="meta">While the game is closed, keepers collect <b>${Math.round(AWAY_SHARE[S.office] * 100)}%</b> of the tolls (for up to 8 hours).</div><div class="row">${
          S.office < AWAY_SHARE.length - 1 ? `<button data-a="office">Expand the office<small>${fmt(officeCost(S))} · ${Math.round(AWAY_SHARE[S.office + 1] * 100)}% away</small></button>` : '<span class="meta">Fully staffed.</span>'
        }</div></div>`
      : '');
  if (force || html !== lastHtml) {
    cards.innerHTML = html;
    lastHtml = html;
  }
  // Which buttons you can afford also changes by the moment.
  cards.querySelectorAll('button[data-a]').forEach((b) => {
    const a = b.dataset.a, i = Number(b.dataset.i);
    b.disabled = a === 'fill' ? fillCost(i) < 1 || S.gold < 1 : S.gold < LK.price[a](S, i);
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
function setPaused(p, byPlayer = true) {
  paused = p;
  pausedByPlayer = p && byPlayer;
  $('btn-pause').textContent = p ? 'Resume' : 'Pause';
  $('paused').classList.toggle('hidden', !p);
}
function setMuted(m, keep = true) {
  S.muted = m;
  $('btn-mute').textContent = m ? 'Muted' : 'Sound';
  if (keep) save();
}
$('btn-pause').onclick = () => setPaused(!paused);
$('btn-mute').onclick = () => setMuted(!S.muted);
$('btn-help').onclick = () => $('help').classList.remove('hidden');
$('btn-log').onclick = () => {
  renderLog();
  $('log').classList.remove('hidden');
};
$('log-close').onclick = () => $('log').classList.add('hidden');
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
  else if (!pausedByPlayer) {
    const r = catchUp();
    if (r) showAway(r);
  }
});
// A hidden page was saved when it was hidden; saving again would lose the time since then.
window.addEventListener('pagehide', () => {
  if (document.visibilityState !== 'hidden') save();
});

/* ---------- Leaving the window ---------- */
// Clicking into another window (or another tab) pauses a running night. It only ever pauses, so a blur
// and a hidden tab together leave it paused; press Resume (or Space) to carry on.
const menuOpen = () => ['intro', 'help', 'log', 'away'].some((id) => !$(id).classList.contains('hidden'));
let refocusing = false, swallowClick = false;
function holdNight() {
  if (!S.started || menuOpen()) return;
  refocusing = true;
  if (!paused) setPaused(true, false);
}
window.addEventListener('blur', holdNight);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') holdNight();
});
window.addEventListener('focus', () => setTimeout(() => (refocusing = false), 400));
// The click that brings the window back presses nothing in the game.
window.addEventListener(
  'pointerdown',
  (e) => {
    if (!refocusing) return;
    refocusing = false;
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 1000);
    e.stopPropagation();
    e.preventDefault();
  },
  { capture: true },
);
window.addEventListener(
  'click',
  (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  },
  { capture: true },
);

function showAway(r) {
  const h = Math.floor(r.away / 3600), m = Math.floor((r.away % 3600) / 60);
  const capped = r.away >= LK.MAX_AWAY - 1 ? ' (the most your keepers can cover)' : '';
  $('away-text').innerHTML = `You were gone ${h ? h + 'h ' : ''}${m}m${capped}. Your keepers guided <b>${fmt(r.ships)}</b> ships and collected <b>${fmt(r.net)} gold</b> after oil, at ${Math.round(r.share * 100)}% of the usual tolls. Expand the Harbour Office to raise that.${r.lost ? ` ${fmt(r.lost)} ships were lost on dark rocks: hire keepers to keep every lamp lit while you are away.` : ''}`;
  for (const id of r.newAch) achieved(ACHIEVEMENTS.find((a) => a.id === id));
  $('away').classList.remove('hidden');
  render(true);
}

/* ---------- Start ---------- */
// Not saved here: saving stamps the time, and the time away has not been counted yet.
setMuted(S.muted, false);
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
  if (!paused && S.started && !menuOpen()) {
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
renderLog();
requestAnimationFrame(frame);
window.__lk = { get S() { return S; }, step, act };
