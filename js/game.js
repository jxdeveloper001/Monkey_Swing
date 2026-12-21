'use strict';
/* ============================================================
   MONKEY SWING — core game
   One-touch endless pendulum swinging. Vanilla Canvas, no build.

   World coordinates (shared with art.js):
     y DOWN, ground y = 0, up is negative.
     Vine anchors y ≈ -480..-600, flights can reach y ≈ -750.
     camX/camY = world coordinate at the screen's top-left.
     scale = world px -> CSS px.
   Distance: 50 world px = 1 metre.

   Physics, in short:
     - Fixed 1/120 s timestep with an accumulator.
     - Swinging is a true pendulum: theta from vertical, omega,
       alpha = -(g/L)·sin(theta) - damping·omega + pump.
       Position x = ax + L·sin(theta), y = ay + L·cos(theta).
       (Monkey rotation rot = -theta, so the local gripping hand
        at (0,-30) points exactly up the vine to the anchor.)
     - On grab, air velocity is projected onto the rope tangent, so
       momentum is preserved; the rope then reels smoothly to its
       target length instead of teleporting the monkey.
     - Holding pumps tangentially in the direction of travel, so
       swings gain energy like a real monkey working the vine.
     - Release hands back the exact tangential velocity.
     - Holding in mid-air with no vine in reach = dive.
   ============================================================ */

window.MS = window.MS || {};

/* ---- safe fallbacks so the core never hard-crashes if a sibling
        script is missing (real art/audio replace these) ---- */
(function ensureInterfaces() {
  const A = window.MS.Art = window.MS.Art || {};
  const noop = () => {};
  if (!A.drawBackground) A.drawBackground = (ctx, v) => {
    const g = ctx.createLinearGradient(0, 0, 0, v.h);
    g.addColorStop(0, '#8fd3e8'); g.addColorStop(0.65, '#cdeec0'); g.addColorStop(1, '#2e7d46');
    ctx.fillStyle = g; ctx.fillRect(0, 0, v.w, v.h);
  };
  if (!A.drawGround) A.drawGround = (ctx, v) => {
    const gy = (0 - v.camY) * v.scale;
    ctx.fillStyle = '#256b35'; ctx.fillRect(0, gy, v.w, v.h - gy + 4);
  };
  ['drawForeground', 'drawSparkle', 'drawLeafParticle', 'drawCanopyPuff'].forEach(k => { if (!A[k]) A[k] = noop; });
  if (!A.drawVine) A.drawVine = (ctx, v, t, ex, ey) => {
    ctx.strokeStyle = '#2f6b24'; ctx.lineWidth = 6; ctx.beginPath();
    ctx.moveTo(v.x, v.y); ctx.lineTo(ex == null ? v.x : ex, ey == null ? v.y + v.len : ey); ctx.stroke();
  };
  if (!A.drawMonkey) A.drawMonkey = (ctx, m) => {
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.rot || 0);
    ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(0, 4, 24, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8c39a'; ctx.beginPath(); ctx.arc(4, -8, 15, 0, 7); ctx.fill(); ctx.restore();
  };
  if (!A.drawBanana) A.drawBanana = (ctx, x, y, t, s, big) => {
    ctx.fillStyle = '#ffd93b'; ctx.beginPath(); ctx.arc(x, y, big ? 22 : 13, 0, 7); ctx.fill();
  };
  if (!A.drawRock) A.drawRock = (ctx, x, y, r) => { ctx.fillStyle = '#6d7278'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  if (!A.drawSpike) A.drawSpike = (ctx, x, y) => {
    ctx.fillStyle = '#1e5c2a'; ctx.beginPath(); ctx.moveTo(x - 22, y); ctx.lineTo(x, y - 58); ctx.lineTo(x + 22, y); ctx.fill();
  };
  if (!A.drawTrunkObstacle) A.drawTrunkObstacle = (ctx, x, y, h) => { ctx.fillStyle = '#6d451c'; ctx.fillRect(x - 24, y - h, 48, h); };
  if (!A.drawMagnet) A.drawMagnet = (ctx, x, y) => { ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(x, y, 20, 0, 7); ctx.fill(); };
  if (!A.drawStar) A.drawStar = (ctx, x, y) => { ctx.fillStyle = '#ffd93b'; ctx.beginPath(); ctx.arc(x, y, 19, 0, 7); ctx.fill(); };
  if (!A.drawSign) A.drawSign = (ctx, x, y, text) => {
    ctx.fillStyle = '#7c4511'; ctx.fillRect(x - 55, y - 110, 110, 52);
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 17px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, x, y - 78);
  };
  const Au = window.MS.Audio = window.MS.Audio || {};
  ['init', 'startMusic', 'stopMusic', 'setMuted', 'setVolume', 'setMusicVolume', 'setSfxVolume', 'sfx']
    .forEach(k => { if (!Au[k]) Au[k] = noop; });
  if (!Au.isMuted) Au.isMuted = () => false;
})();

const Art = window.MS.Art;
const Snd = window.MS.Audio;
function sfx(name, opts) { try { Snd.sfx(name, opts); } catch (e) { /* audio must never break the game */ } }

/* ================= constants ================= */
const PX_PER_M = 50;
const GRAVITY = 1620;            // px/s^2
const STEP = 1 / 120;            // fixed physics timestep
const SWING_DAMPING = 0.055;     // 1/s, very light
const PUMP_ACCEL = 740;          // px/s^2 tangential, while holding
const GRAB_RADIUS = 345;         // to the vine segment — forgiving on purpose
const DIVE_ACCEL = 1280;         // extra downward accel while diving
const MAX_OMEGA = 4.0;           // rad/s
const REEL_SPEED = 250;          // px/s rope reels to target length
const GROUND_Y = -20;            // monkey centre here = touched the ground
const SAVE_KEY = 'monkey-swing-v1';

const ENVS = [
  { id: 'forest',    name: 'Emerald Forest', from: 0,    mult: 1, tag: 'Fresh vines, easy bananas' },
  { id: 'waterfall', name: 'Waterfall Falls', from: 250, mult: 2, tag: 'Banana value ×2' },
  { id: 'ancient',   name: 'Ancient Ruins',  from: 550,  mult: 2, tag: 'Watch for falling rocks' },
  { id: 'heights',   name: 'Sky Heights',    from: 900,  mult: 3, tag: 'Banana value ×3 · longer gaps' },
  { id: 'wild',      name: 'The Wild',       from: 1300, mult: 4, tag: 'Banana value ×4 · hold on tight' },
];
const CYCLE_M = 1700;

const UPGRADES = [
  { id: 'vines',  icon: 'i-vine',   name: 'Longer Vines', costs: [120, 300, 650, 1200, 2200],
    desc: l => `Vines grow longer and your grab reach stretches. Reach +${l * 24}px${l < 5 ? ` → +${(l + 1) * 24}px` : ''}.` },
  { id: 'boost',  icon: 'i-bolt',   name: 'Swing Boost',  costs: [150, 350, 750, 1400, 2500],
    desc: l => `Pump the vine harder, launch higher and faster. Power +${l * 16}%${l < 5 ? ` → +${(l + 1) * 16}%` : ''}.` },
  { id: 'magnet', icon: 'i-magnet', name: 'Magnet Time',  costs: [100, 250, 550, 1000, 1800],
    desc: l => `Banana magnets pull for longer, from further. ${8 + l * 2.5}s${l < 5 ? ` → ${8 + (l + 1) * 2.5}s` : ''}.` },
  { id: 'shield', icon: 'i-shield', name: 'Extra Life',   costs: [400, 1200, 3000],
    desc: l => l === 0 ? 'A star shield bounces you back into the sky once per run.'
                       : `${l} shield save${l > 1 ? 's' : ''} every run${l < 3 ? ` → ${l + 1}` : ''}.` },
  { id: 'head',   icon: 'i-rocket', name: 'Head Start',   costs: [200, 500, 1000, 1900, 3400],
    desc: l => l === 0 ? 'Blast off the starting rock and fly deep into the jungle.'
                       : `Launch flight ${(0.7 + l * 0.55).toFixed(1)}s${l < 5 ? ` → ${(0.7 + (l + 1) * 0.55).toFixed(1)}s` : ''}.` },
];

const MISSION_DEFS = {
  dist:         { tiers: [200, 400, 700, 1000, 1500, 2200, 3200], reward: t => 70 + t * 60,
                  text: v => `Travel ${v}m in one run`, fmt: v => `${Math.floor(v)}m` },
  swings:       { tiers: [10, 20, 35, 55, 80, 120], reward: t => 60 + t * 55,
                  text: v => `Swing on ${v} vines in one run`, fmt: v => `${Math.floor(v)}` },
  bananas:      { tiers: [30, 75, 150, 250, 400, 650], reward: t => 60 + t * 55,
                  text: v => `Collect ${v} bananas in one run`, fmt: v => `${Math.floor(v)}` },
  big:          { tiers: [1, 2, 3, 5], reward: t => 80 + t * 70,
                  text: v => v === 1 ? 'Grab a giant banana' : `Grab ${v} giant bananas in one run`, fmt: v => `${Math.floor(v)}` },
  high:         { tiers: [9, 10, 11, 12], reward: t => 70 + t * 70,
                  text: v => `Fly ${v}m up into the sky`, fmt: v => `${v.toFixed(1)}m` },
  magnet:       { tiers: [1, 2, 3], reward: t => 70 + t * 70,
                  text: v => v === 1 ? 'Catch a banana magnet' : `Catch ${v} magnets in one run`, fmt: v => `${Math.floor(v)}` },
  totalBananas: { tiers: [200, 600, 1500, 3500, 8000], reward: t => 100 + t * 90, total: true,
                  text: v => `Collect ${v.toLocaleString()} bananas in total`, fmt: v => `${Math.floor(v)}` },
  totalDist:    { tiers: [1000, 3000, 8000, 20000], reward: t => 100 + t * 90, total: true,
                  text: v => `Swing ${v.toLocaleString()}m in total`, fmt: v => `${Math.floor(v)}m` },
};

/* ================= utils ================= */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
const $ = id => document.getElementById(id);
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry(1234567);
const rand = (a, b) => a + rng() * (b - a);
const pick = arr => arr[Math.floor(rng() * arr.length)];

/* ================= save ================= */
function defaultSave() {
  return {
    best: 0, bank: 0, totalBananas: 0, totalDistance: 0, runs: 0,
    upgrades: { vines: 0, boost: 0, magnet: 0, shield: 0, head: 0 },
    missions: [], missionTiers: {},
    settings: { muted: false, music: 0.7, sfx: 0.9 },
    rotateDismissed: false,
  };
}
let save = defaultSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    const p = JSON.parse(raw), d = defaultSave();
    save = Object.assign(d, p);
    save.upgrades = Object.assign(d.upgrades, p.upgrades || {});
    save.settings = Object.assign(d.settings, p.settings || {});
    if (!Array.isArray(save.missions)) save.missions = [];
  }
} catch (e) { save = defaultSave(); }
let saveTimer = 0;
function persist(now) {
  if (!now) { saveTimer = 0.6; return; }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}

/* ================= canvas / view ================= */
const canvas = $('game'), ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, scale = 1, viewW = 1000, viewH = 680;
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = clamp(window.devicePixelRatio || 1, 1, 2);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  // ~680 world px tall on desktop/landscape; portrait keeps >=600 px of width
  scale = clamp(Math.min(H / 680, W / 600), 0.5, 1.6);
  viewW = W / scale; viewH = H / scale;
  updateRotateHint();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 60));

/* ================= state ================= */
let mode = 'menu';               // menu | playing | paused | dying | gameover
let time = 0, timeScale = 1, fps = 60;
let camX = 0, camY = -600, shake = 0;
let vines = [], bananas = [], pickups = [], obstacles = [], rocks = [], signs = [], particles = [], floaters = [];
let nextVineX = 0, lastVineGen = null, vineCount = 0, nextSignM = 500, rockTimer = 5, cleanupT = 0;

const monkey = {
  x: 0, y: -260, vx: 0, vy: 0, rot: 0, state: 'idle', armAngle: 0, reach: 0, scale: 1.25,
  swinging: false, vine: null, theta: 0, omega: 0, L: 300, targetL: 300,
  lastVine: null, lastVineT: 0, invuln: 0, launchT: 0, dead: false,
};
const run = {
  bananas: 0, swings: 0, big: 0, magnets: 0, stars: 0, distance: 0, maxX: 0,
  maxHeightM: 0, airTime: 0, swingTime: 0, magnetT: 0, shields: 0,
  oldBest: 0, passedBest: false, envKey: '', completed: [], ended: false,
  deathCause: '', newBest: false, trailT: 0, missionT: 0,
};
let pointerHeld = false, spaceHeld = false, testHeld = false;
const bot = { on: false, held: false, wait: 0 };
const holding = () => pointerHeld || spaceHeld || testHeld || (bot.on && bot.held);

const up = id => save.upgrades[id] || 0;
const grabRadius = () => GRAB_RADIUS + up('vines') * 24;
const magnetDuration = () => 8 + up('magnet') * 2.5;
const magnetRadius = () => 285 + up('magnet') * 28;

function envAt(m) {
  m = Math.max(0, m);
  const cycle = Math.floor(m / CYCLE_M), local = m - cycle * CYCLE_M;
  let idx = 0;
  for (let i = 0; i < ENVS.length; i++) if (local >= ENVS[i].from) idx = i;
  const segEnd = idx + 1 < ENVS.length ? ENVS[idx + 1].from : CYCLE_M;
  const next = ENVS[(idx + 1) % ENVS.length];
  const left = segEnd - local;
  return {
    id: ENVS[idx].id, name: ENVS[idx].name, tag: ENVS[idx].tag, idx, cycle,
    nextId: next.id, t: left < 40 ? clamp((40 - left) / 40, 0, 1) : 0,
    mult: ENVS[idx].mult + cycle, world: cycle * ENVS.length + idx + 1,
    key: cycle + ':' + idx,
  };
}
const currentEnv = () => envAt(monkey.x / PX_PER_M);

/* ================= missions ================= */
function missionAbsolute(type) {
  if (type === 'totalBananas') return save.totalBananas;
  if (type === 'totalDist') return save.totalDistance + (mode === 'playing' || mode === 'dying' ? run.distance : 0);
  return 0;
}
function makeMission(type) {
  const def = MISSION_DEFS[type];
  const tier = clamp(save.missionTiers[type] || 0, 0, def.tiers.length - 1);
  return { type, tier, target: def.tiers[tier], prog: 0, reward: def.reward(tier),
           base: def.total ? missionAbsolute(type) : 0 };
}
function ensureMissions() {
  save.missions = (save.missions || []).filter(m => MISSION_DEFS[m.type]);
  const starter = ['dist', 'swings', 'bananas'];
  let guard = 0;
  while (save.missions.length < 3 && guard++ < 40) {
    const active = save.missions.map(m => m.type);
    let type = starter.find(t => !active.includes(t));
    if (!type) {
      const pool = Object.keys(MISSION_DEFS).filter(t => !active.includes(t));
      type = pool[Math.floor(Math.random() * pool.length)];
    }
    if (!type) break;
    save.missions.push(makeMission(type));
  }
}
function missionValue(m) {
  switch (m.type) {
    case 'dist': return run.distance;
    case 'swings': return run.swings;
    case 'bananas': return run.bananas;
    case 'big': return run.big;
    case 'high': return run.maxHeightM;
    case 'magnet': return run.magnets;
    case 'totalBananas': return save.totalBananas - m.base;
    case 'totalDist': return missionAbsolute('totalDist') - m.base;
    default: return 0;
  }
}
function checkMissions(quiet) {
  ensureMissions();
  for (let i = 0; i < save.missions.length; i++) {
    const m = save.missions[i];
    m.prog = Math.max(m.prog || 0, missionValue(m));
    if (m.prog >= m.target) {
      const def = MISSION_DEFS[m.type];
      save.bank += m.reward;
      save.missionTiers[m.type] = Math.min((save.missionTiers[m.type] || 0) + 1, def.tiers.length - 1);
      run.completed.push({ text: def.text(m.target), reward: m.reward });
      if (!quiet) { toast('Mission complete!', `+${m.reward} bananas`, 'gold'); sfx('mission'); }
      const active = save.missions.filter((x, j) => j !== i).map(x => x.type);
      const pool = Object.keys(MISSION_DEFS).filter(t => !active.includes(t) && t !== m.type);
      save.missions[i] = makeMission(pool.length ? pool[Math.floor(Math.random() * pool.length)] : m.type);
      persist();
    }
  }
}

/* ================= world generation =================
   Reachability by construction: spacing tops out ~540px, grab reach
   is 345px+ to the vine segment, and a normal release already lands
   the monkey ~200px past its anchor — the next vine is in reach
   almost immediately, every time. Obstacles sit low and between
   vines, never on the only line. */
function makeVine(x, y, len) {
  const v = { x, y, len, seed: Math.floor(rng() * 1e9) };
  vines.push(v); vineCount++;
  return v;
}
function addBanana(x, y, big) {
  bananas.push({ x, y: Math.min(y, -80), seed: Math.floor(rng() * 1e9), big: !!big, taken: false, vx: 0, vy: 0, pulled: false });
}
function bananaPattern(prev, vine) {
  const midX = (prev.x + vine.x) / 2, gap = vine.x - prev.x, r = rng();
  if (r < 0.17) return;                                        // breathing room
  if (r < 0.36) {                                              // flight arc
    const n = 6, peak = rand(-470, -410), base = rand(-330, -285);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      addBanana(lerp(prev.x + 60, vine.x - 40, t), lerp(base, peak, Math.sin(t * Math.PI)));
    }
  } else if (r < 0.52) {                                       // swing trail under prev vine
    for (let i = 0; i < 6; i++) {
      const a = lerp(-0.75, 0.85, i / 5), L = prev.len + 16;
      addBanana(prev.x + Math.sin(a) * L, prev.y + Math.cos(a) * L);
    }
  } else if (r < 0.64) {                                       // circle
    const cy = rand(-400, -340), rad = rand(58, 78);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      addBanana(midX + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    addBanana(midX, cy);
  } else if (r < 0.76) {                                       // high line — reward a big launch
    const y = rand(-560, -495);
    for (let i = 0; i < 5; i++) addBanana(midX - 130 + i * 65, y + Math.sin(i * 1.2) * 12);
  } else if (r < 0.88) {                                       // cluster grid
    const cy = rand(-410, -350);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addBanana(midX + a * 58, cy + b * 54);
  } else {                                                     // wave
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      addBanana(lerp(prev.x + 40, vine.x - 20, t), -360 + Math.sin(t * Math.PI * 2.2) * 70);
    }
  }
  if (rng() < 0.05) addBanana(midX + rand(-40, 40), rand(-480, -400), true);   // giant banana
  const p = rng();
  if (p < 0.02) pickups.push({ kind: 'magnet', x: midX, y: rand(-430, -360), taken: false, seed: vineCount });
  else if (p < 0.031) pickups.push({ kind: 'star', x: midX + rand(-60, 60), y: rand(-460, -380), taken: false, seed: vineCount });
  void gap;
}
function gapObstacles(prev, vine) {
  const m = vine.x / PX_PER_M, midX = (prev.x + vine.x) / 2;
  if (m > 140 && rng() < 0.15) {
    // broken stump: low, between vines, bounceable — never a wall
    obstacles.push({ kind: 'trunk', x: midX + rand(-50, 50), y: 0, h: rand(105, 168), seed: Math.floor(rng() * 1e9), hit: false });
  } else if (m > 260 && rng() < 0.20) {
    obstacles.push({ kind: 'spike', x: midX + rand(-70, 70), y: 0, seed: Math.floor(rng() * 1e9) });
    if (rng() < 0.35) obstacles.push({ kind: 'spike', x: midX + rand(45, 95), y: 0, seed: Math.floor(rng() * 1e9) });
  }
}
function generateAhead(untilX) {
  while (nextVineX < untilX) {
    const m = nextVineX / PX_PER_M;
    const len = clamp(rand(252, 326) + up('vines') * 14, 240, 400);
    let y = -535 + Math.sin(nextVineX * 0.0016) * 34 + rand(-48, 48);
    if (lastVineGen) y = clamp(y, lastVineGen.y - 95, lastVineGen.y + 95);
    y = clamp(y, -605, -465);
    y = Math.min(y, -168 - len);                    // hanging end always well off the ground
    const v = makeVine(nextVineX, y, len);
    if (lastVineGen) { bananaPattern(lastVineGen, v); gapObstacles(lastVineGen, v); }
    lastVineGen = v;
    const spacing = clamp(332 + Math.min(165, m * 0.085) + rand(-26, 36), 300, 540);
    nextVineX += spacing;
    while (nextSignM * PX_PER_M < nextVineX) {
      signs.push({ x: nextSignM * PX_PER_M, y: 0, text: nextSignM + 'm', sub: '' });
      nextSignM += 500;
    }
  }
}
function cleanup() {
  const cut = camX - 700;
  vines = vines.filter(v => v.x > cut || v === monkey.vine);
  bananas = bananas.filter(b => !b.taken && b.x > cut);
  pickups = pickups.filter(p => !p.taken && p.x > cut);
  obstacles = obstacles.filter(o => o.x > cut);
  signs = signs.filter(s => s.x > cut);
  rocks = rocks.filter(r => !r.gone && r.x > cut - 300);
}

/* ================= particles ================= */
function spawn(p) { if (particles.length < 180) particles.push(p); }
function leafBurst(x, y, n, spread) {
  for (let i = 0; i < n; i++) spawn({
    kind: 'leaf', x: x + rand(-14, 14), y: y + rand(-10, 10),
    vx: rand(-spread, spread), vy: rand(-260, 40), rot: rand(0, 6.3), vr: rand(-7, 7),
    s: rand(0.7, 1.5), life: 0, ttl: rand(0.6, 1.2), seed: Math.random() * 1e6,
  });
}
function sparkleBurst(x, y, n) {
  // Art.drawSparkle paints one COMPLETE burst (rings + 16 stars + glow),
  // so one event = one particle, scaled by importance. Spawning n of them
  // (the original integration bug) whited out the whole screen.
  spawn({
    kind: 'sparkle', x, y, vx: 0, vy: -26,
    rot: 0, vr: 0, s: n <= 3 ? 0.42 : n <= 8 ? 0.72 : 1.0,
    life: 0, ttl: n <= 3 ? 0.5 : 0.72, seed: Math.random() * 1e6,
  });
}
function dustBurst(x, y, n, color) {
  for (let i = 0; i < n; i++) spawn({
    kind: 'dust', x: x + rand(-24, 24), y: y + rand(-6, 6), vx: rand(-300, 300), vy: rand(-420, -60),
    rot: 0, vr: 0, s: rand(5, 13), life: 0, ttl: rand(0.45, 0.9), color: color || 'rgba(190,150,95,', seed: 0,
  });
}
function updateParticles(dt) {
  for (const p of particles) {
    p.life += dt;
    if (p.life < 0) continue;
    if (p.kind === 'leaf') { p.vy += 520 * dt; p.vx *= Math.exp(-1.6 * dt); p.x += (p.vx + Math.sin((time + p.seed) * 6) * 46) * dt; }
    else if (p.kind === 'dust') { p.vy += 900 * dt; p.x += p.vx * dt; }
    else p.x += p.vx * dt;
    p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  particles = particles.filter(p => p.life < p.ttl);
  for (const f of floaters) { f.life += dt; f.y -= 74 * dt; }
  floaters = floaters.filter(f => f.life < 1.05);
}
function floater(x, y, text, color) { floaters.push({ x, y, text, color: color || '#ffd93b', life: 0 }); }

/* ================= core physics ================= */
function handPos() {
  // art grip is local (0,-41), monkey drawn at scale 1.25 (squashY ~1.03)
  return { x: monkey.x + 52 * Math.sin(monkey.rot), y: monkey.y - 52 * Math.cos(monkey.rot) };
}
function segmentDistance(px, py, v) {
  const y2 = v.y + v.len;
  const cy = clamp(py, v.y, y2);
  return Math.hypot(px - v.x, py - cy);
}
function findGrabVine() {
  let best = null, bestScore = 1e9;
  const R = grabRadius();
  for (const v of vines) {
    const dx = v.x - monkey.x;
    if (dx < -190 || dx > 580) continue;
    if (v === monkey.lastVine && monkey.lastVineT > 0) continue;
    if (monkey.y < v.y + 36) continue;              // too high above the anchor — fall/dive first
    const d = segmentDistance(monkey.x, monkey.y, v);
    if (d > R) continue;
    const score = Math.abs(dx - 195) * 1.15 + d * 0.55 + (dx < 0 ? 280 : 0);
    if (score < bestScore) { bestScore = score; best = v; }
  }
  return best;
}
function grab(v) {
  const dx = monkey.x - v.x, dy = monkey.y - v.y;
  const d = Math.max(60, Math.hypot(dx, dy));
  monkey.vine = v; monkey.swinging = true; monkey.launchT = 0;
  monkey.theta = Math.atan2(dx, dy);
  monkey.L = clamp(d, 150, 480);
  monkey.targetL = clamp(d, 195, v.len + 45);
  // preserve momentum: project velocity onto the rope tangent
  let vt = monkey.vx * Math.cos(monkey.theta) - monkey.vy * Math.sin(monkey.theta);
  if (vt < 400) vt += (400 - vt) * 0.62;            // generous catch, never a dead hang
  vt += 35;
  monkey.omega = clamp(vt / monkey.L, -MAX_OMEGA, MAX_OMEGA);
  monkey.state = 'swing'; monkey.reach = 0;
  run.swings++; run.swingTime = 0; run.airTime = 0;
  sfx('grab');
  const h = handPos();
  leafBurst(h.x, h.y - 10, 7, 190);
  if (rng() < 0.6) leafBurst(v.x, v.y + 16, 5, 150);
}
function release(reason) {
  if (!monkey.swinging) return;
  const v = monkey.vine;
  monkey.vx = monkey.L * monkey.omega * Math.cos(monkey.theta);
  monkey.vy = -monkey.L * monkey.omega * Math.sin(monkey.theta);
  if (reason !== 'knock' && monkey.theta > 0.32 && monkey.omega > 0.9) {
    // the vine is elastic: a well-timed upswing release springs him out of
    // it, which is what makes canopy-high flights (and the high banana
    // lines) reachable at all — a pure pendulum apex sits below them
    const spring = 1.10 + clamp((monkey.theta - 0.32) / 0.7, 0, 1) * 0.08;
    monkey.vx *= spring; monkey.vy = monkey.vy * spring - 65;
  }
  monkey.swinging = false; monkey.vine = null;
  monkey.lastVine = v; monkey.lastVineT = reason === 'knock' ? 0 : 0.75;
  run.airTime = 0; run.swingTime = 0;
  if (reason !== 'knock') {
    sfx('release');
    if (Math.hypot(monkey.vx, monkey.vy) > 640) sfx('whoosh');
  }
}
function stepSwing(dt, menuIdle) {
  const v = monkey.vine;
  let alpha = -(GRAVITY / monkey.L) * Math.sin(monkey.theta) - (menuIdle ? 0 : SWING_DAMPING) * monkey.omega;
  if (!menuIdle && holding()) {
    // pump: tangential push in the direction of travel + a forward bias,
    // fading out at extreme speed so the monkey never loops the branch
    const dir = Math.abs(monkey.omega) > 0.15 ? Math.sign(monkey.omega) : 1;
    // energy ceiling: pumping stops before the monkey can loop the branch,
    // however long the player holds on (max amplitude ~72 degrees)
    const energy = 0.5 * Math.pow(monkey.L * monkey.omega, 2) +
                   GRAVITY * monkey.L * (1 - Math.cos(monkey.theta));
    const maxEnergy = GRAVITY * monkey.L * (1 - Math.cos(1.72));   // ~99 degrees: he can swing level with the branch, never loop it
    const fade = clamp(1 - (Math.abs(monkey.omega) - 3.15) / 0.7, 0, 1) *
                 clamp((1.06 - energy / maxEnergy) / 0.28, 0, 1);
    alpha += (PUMP_ACCEL * (1 + up('boost') * 0.16) / monkey.L) * dir * fade + 0.30 * fade;
  }
  monkey.omega = clamp(monkey.omega + alpha * dt, -MAX_OMEGA, MAX_OMEGA);
  monkey.theta += monkey.omega * dt;
  // rope reels smoothly toward its natural length (no teleport on grab)
  const before = monkey.L;
  const dl = clamp(monkey.targetL - monkey.L, -REEL_SPEED * dt, REEL_SPEED * dt);
  monkey.L += dl;
  const ldot = dt > 0 ? (monkey.L - before) / dt : 0;
  const s = Math.sin(monkey.theta), c = Math.cos(monkey.theta);
  monkey.x = v.x + monkey.L * s;
  monkey.y = v.y + monkey.L * c;
  monkey.vx = monkey.L * monkey.omega * c + ldot * s;
  monkey.vy = -monkey.L * monkey.omega * s + ldot * c;
  monkey.rot = -monkey.theta;                       // hand (0,-30) points up the vine
  monkey.state = 'swing'; monkey.armAngle = 0; monkey.reach = 0;
  run.swingTime += dt;
}
function stepAir(dt) {
  run.airTime += dt;
  let diving = false;
  if (monkey.launchT > 0) {
    // Head Start: powered flight that levels out in the canopy
    monkey.launchT -= dt;
    monkey.vx = lerp(monkey.vx, 1010, 1 - Math.exp(-2.4 * dt));
    monkey.vy += ((-365 - monkey.y) * 3.2 - monkey.vy * 2.6) * dt;
    if (Math.random() < 0.75) spawn({ kind: 'dust', x: monkey.x - 26, y: monkey.y + rand(-8, 14),
      vx: rand(-260, -120), vy: rand(-30, 60), rot: 0, vr: 0, s: rand(5, 11), life: 0, ttl: 0.5,
      color: 'rgba(255,190,90,', seed: 0 });
    if (holding() && monkey.launchT < 0.25) { const v = findGrabVine(); if (v) { grab(v); return; } }
  } else {
    if (holding() && mode === 'playing') {
      const v = findGrabVine();
      if (v) { grab(v); return; }
      diving = true;
    }
    monkey.vy += GRAVITY * dt;
    if (diving) {
      monkey.vy += DIVE_ACCEL * dt;
      if (monkey.vx < 920) monkey.vx += 280 * dt;
    }
    // light quadratic air resistance
    const sp = Math.hypot(monkey.vx, monkey.vy), k = 0.000065 * sp * dt;
    monkey.vx -= monkey.vx * k; monkey.vy -= monkey.vy * k;
    monkey.vy = Math.min(monkey.vy, 1250);
  }
  monkey.x += monkey.vx * dt;
  monkey.y += monkey.vy * dt;
  const targetRot = diving
    ? clamp(Math.atan2(monkey.vy, Math.max(160, monkey.vx)) * 0.85, -0.3, 1.05)
    : clamp(Math.atan2(monkey.vy, Math.max(200, monkey.vx)) * 0.48, -0.62, 0.82);
  monkey.rot = lerp(monkey.rot, targetRot, 1 - Math.exp(-9 * dt));
  monkey.state = diving ? 'dive' : (monkey.vy > 340 ? 'fall' : 'fly');
  monkey.reach = lerp(monkey.reach, holding() ? 1 : 0, 1 - Math.exp(-12 * dt));
  monkey.armAngle = -0.7 - monkey.reach * 0.7;
}

/* ================= hazards / pickups ================= */
function shieldSave(cause) {
  if (run.shields <= 0) return false;
  run.shields--;
  if (monkey.swinging) release('knock');
  monkey.y = Math.min(monkey.y, -70);
  monkey.vy = -980; monkey.vx = Math.max(monkey.vx, 580);
  monkey.invuln = 1.6; monkey.lastVineT = 0; shake = Math.max(shake, 7);
  sparkleBurst(monkey.x, monkey.y, 16);
  toast('Star shield save!', cause === 'spike' ? 'That was close' : 'Back into the sky', 'gold');
  sfx('powerup');
  return true;
}
function die(cause) {
  if (mode !== 'playing') return;
  if (shieldSave(cause)) return;
  mode = 'dying'; run.deathCause = cause; monkey.dead = true; monkey.state = 'dead';
  monkey.swinging = false; monkey.vine = null;
  monkey.y = -24; monkey.vx *= 0.25; monkey.vy = 0;
  shake = 12;
  const wet = currentEnv().id === 'waterfall';
  if (cause === 'spike') { sfx('hurt'); leafBurst(monkey.x, monkey.y, 16, 320); }
  else if (wet) { sfx('splash'); dustBurst(monkey.x, -6, 30, 'rgba(150,220,245,'); }
  else { sfx('land'); dustBurst(monkey.x, -6, 26); leafBurst(monkey.x, -30, 10, 260); }
  sfx('fall');
  setTimeout(() => { if (mode === 'dying') endRun(); }, 820);
}
function updateHazards(dt) {
  // falling rocks: sparse, telegraphed by their ground shadow, fair knockback
  const env = currentEnv();
  const rocky = env.idx >= 2 || env.cycle > 0;
  if (rocky && mode === 'playing') {
    rockTimer -= dt;
    if (rockTimer <= 0) {
      rockTimer = rand(3.6, 7.2) * (env.id === 'wild' ? 0.72 : 1);
      rocks.push({ x: monkey.x + rand(680, 1150), y: Math.min(camY - 60, -820), vy: 40,
                   r: rand(28, 43), seed: Math.floor(rng() * 1e9), gone: false });
    }
  }
  for (const r of rocks) {
    r.vy += 1350 * dt; r.y += r.vy * dt;
    if (r.y >= -r.r * 0.55) {
      r.gone = true; dustBurst(r.x, -8, 12, 'rgba(160,155,145,');
      if (Math.abs(r.x - monkey.x) < 500) { sfx('land'); shake = Math.max(shake, 4); }
      continue;
    }
    if (mode === 'playing' && monkey.invuln <= 0 &&
        dist2(monkey.x, monkey.y, r.x, r.y) < Math.pow(r.r + 26, 2)) {
      r.gone = true; monkey.invuln = 2.0; shake = 11;
      if (monkey.swinging) release('knock');
      monkey.vx = Math.max(monkey.vx * 0.68, 340);
      monkey.vy = Math.min(monkey.vy, -340);        // popped up, not dropped to death
      dustBurst(monkey.x, monkey.y, 16, 'rgba(170,160,145,');
      sfx('hurt'); toast('Rock!', 'Grab a vine, quick');
    }
  }
  if (mode !== 'playing') return;
  for (const o of obstacles) {
    if (Math.abs(o.x - monkey.x) > 90) continue;
    if (o.kind === 'spike') {
      if (Math.abs(o.x - monkey.x) < 34 && monkey.y > -54 && monkey.invuln <= 0) { die('spike'); return; }
    } else if (!o.hit && Math.abs(o.x - monkey.x) < 40 && monkey.y > -o.h - 6 && monkey.y < 6) {
      o.hit = true;
      if (monkey.swinging) release('knock');
      monkey.vy = -800; monkey.vx = Math.max(monkey.vx, 480); monkey.invuln = Math.max(monkey.invuln, 0.5);
      leafBurst(o.x, -o.h, 12, 240); sfx('jump');
    }
  }
  if (monkey.y >= GROUND_Y) die('ground');
}
function updatePickups(dt) {
  if (run.magnetT > 0) run.magnetT -= dt;
  const env = currentEnv();
  for (const b of bananas) {
    if (b.taken || b.x < monkey.x - 420 || b.x > monkey.x + 520) continue;
    const d = Math.hypot(monkey.x - b.x, monkey.y - b.y);
    if (run.magnetT > 0 && d < magnetRadius() && d > 1) {
      const pull = 2600 * dt;
      b.vx += (monkey.x - b.x) / d * pull; b.vy += (monkey.y - b.y) / d * pull;
      b.pulled = true;
    }
    if (b.pulled) {
      b.vx *= Math.exp(-2.2 * dt); b.vy *= Math.exp(-2.2 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    if (d < (b.big ? 70 : 52)) {
      b.taken = true;
      const value = b.big ? 20 : env.mult;   // giant is a flat +20, normals take the world multiplier
      run.bananas += value; save.totalBananas += value;
      if (b.big) { run.big++; sfx('bigBanana'); sparkleBurst(b.x, b.y, 14); floater(b.x, b.y - 26, '+' + value); }
      else { sfx('banana'); sparkleBurst(b.x, b.y, 3); if (env.mult > 1 && Math.random() < 0.25) floater(b.x, b.y - 18, '+' + value); }
      popBananaChip(); persist();
    }
  }
  for (const p of pickups) {
    if (p.taken || Math.abs(p.x - monkey.x) > 120) continue;
    if (dist2(monkey.x, monkey.y, p.x, p.y) < 72 * 72) {
      p.taken = true; sfx('powerup'); sparkleBurst(p.x, p.y, 16);
      if (p.kind === 'magnet') {
        run.magnets++; run.magnetT = magnetDuration();
        toast('Banana magnet!', `${Math.round(magnetDuration())} seconds of easy bananas`, 'gold');
      } else {
        run.stars++; run.shields = Math.min(3, run.shields + 1);
        toast('Star shield!', 'One free save from the ground', 'gold');
      }
    }
  }
}

/* ================= autoplay bot (hidden, for testing) =================
   Plays by the real rules — real grab radius, real physics, no
   teleporting, no invincibility. It simply times things well:
   release on the upswing (later for longer gaps), let a weak swing
   pump up first, fly briefly, then hold to catch the next vine. */
function updateBot(dt) {
  if (!bot.on || mode !== 'playing') { bot.held = false; return; }
  if (monkey.swinging) {
    bot.held = true;
    const cur = monkey.vine;
    let gap = 400;
    for (const v of vines) if (v.x > cur.x + 10) { gap = v.x - cur.x; break; }
    const target = gap > 470 ? 0.88 : gap > 410 ? 0.79 : 0.69;
    const go =
      (monkey.theta >= target && monkey.omega > 1.22) ||
      (monkey.theta > 1.04 && monkey.omega > 0.65) ||
      (run.swingTime > 2.7 && monkey.theta > 0.38 && monkey.omega > 0.9) ||
      (run.swingTime > 4.2 && monkey.theta > 0.05 && monkey.omega > 0.35);
    if (go) { bot.held = false; bot.wait = gap > 460 ? 0.26 : 0.19; }
    return;
  }
  if (monkey.launchT > 0.12) { bot.held = false; return; }
  if (bot.wait > 0) {
    bot.wait -= dt; bot.held = false;
    if (monkey.y > -235 && monkey.vy > 0) bot.wait = 0;   // low: stop showing off
    else return;
  }
  const v = findGrabVine();
  if (v) {
    const dx = v.x - monkey.x;
    bot.held = monkey.vy > -430 || dx < 250 || monkey.y > -310 || run.airTime > 0.5;
  } else {
    bot.held = monkey.y < -440 && monkey.vy > -60;        // dive only from real height
  }
}

/* ================= step ================= */
function defaultCamY() { return -viewH + clamp(viewH * 0.135, 68, 122); }
function updateCamera(dt) {
  if (mode === 'menu') {
    const tx = -viewW * (W > 720 ? 0.74 : 0.64);
    camX = lerp(camX, tx, 1 - Math.exp(-2.5 * dt));
    camY = lerp(camY, defaultCamY(), 1 - Math.exp(-2.5 * dt));
    return;
  }
  const look = clamp(monkey.vx * 0.15, 0, 165);
  const tx = monkey.x - viewW * 0.345 + look;
  camX = lerp(camX, tx, 1 - Math.exp(-4.6 * dt));
  // never let the monkey escape the frame, whatever the smoothing did
  camX = clamp(camX, monkey.x - viewW * 0.62, monkey.x - viewW * 0.14);
  const wanted = Math.min(defaultCamY(), monkey.y + clamp(monkey.vy * 0.10, -70, 90) - viewH * 0.42);
  camY = lerp(camY, wanted, 1 - Math.exp(-3.4 * dt));
  camY = Math.min(camY, defaultCamY() + 4);       // never show far below the ground
}
function step(dt) {
  time += dt;
  if (saveTimer > 0) { saveTimer -= dt; if (saveTimer <= 0) persist(true); }
  shake = Math.max(0, shake - 46 * dt);
  updateParticles(dt);

  if (mode === 'menu') {
    if (monkey.swinging) stepSwing(dt, true);
    if (Math.random() < dt * 1.4) spawn({ kind: 'leaf', x: camX + Math.random() * viewW, y: camY - 20,
      vx: rand(-40, 30), vy: rand(20, 70), rot: rand(0, 6.3), vr: rand(-3, 3), s: rand(0.7, 1.3),
      life: 0, ttl: 3.2, seed: Math.random() * 1e6 });
    updateCamera(dt);
    return;
  }
  if (mode !== 'playing' && mode !== 'dying') return;

  monkey.invuln = Math.max(0, monkey.invuln - dt);
  monkey.lastVineT = Math.max(0, monkey.lastVineT - dt);

  if (mode === 'playing') {
    updateBot(dt);
    if (monkey.swinging && !holding()) release();
    if (monkey.swinging) stepSwing(dt, false); else stepAir(dt);

    run.maxX = Math.max(run.maxX, monkey.x);
    run.distance = Math.max(0, run.maxX / PX_PER_M);
    run.maxHeightM = Math.max(run.maxHeightM, -monkey.y / PX_PER_M);

    generateAhead(Math.max(camX + viewW, monkey.x) + 1900);
    cleanupT -= dt; if (cleanupT <= 0) { cleanupT = 0.8; cleanup(); }
    updatePickups(dt);
    updateHazards(dt);

    // speed leaves
    run.trailT -= dt;
    const sp = Math.hypot(monkey.vx, monkey.vy);
    if (sp > 730 && run.trailT <= 0) {
      run.trailT = 0.035;
      spawn({ kind: 'leaf', x: monkey.x - 18, y: monkey.y + rand(-16, 18), vx: -monkey.vx * 0.22,
        vy: rand(-40, 60), rot: rand(0, 6.3), vr: rand(-8, 8), s: rand(0.6, 1.1), life: 0, ttl: 0.65, seed: Math.random() * 1e6 });
    }
    // environment changes
    const env = currentEnv();
    if (env.key !== run.envKey) {
      const first = run.envKey === '';
      run.envKey = env.key;
      if (!first) { toast(`WORLD ${env.world} — ${env.name}`, env.tag); sfx('powerup'); }
    }
    if (!run.passedBest && run.oldBest > 50 && run.distance > run.oldBest) {
      run.passedBest = true; toast('New best!', 'Keep swinging', 'gold'); sfx('best');
    }
    run.missionT -= dt;
    if (run.missionT <= 0) { run.missionT = 0.3; checkMissions(false); }
  } else {
    // dying: settle, let rocks finish falling
    monkey.rot = lerp(monkey.rot, monkey.rot > 0 ? 1.2 : -1.2, 1 - Math.exp(-5 * dt));
    updateHazards(dt);
  }
  updateCamera(dt);
}

/* ================= render ================= */
function render() {
  const env = mode === 'menu' ? envAt(60) : currentEnv();
  const shX = shake ? (Math.random() - 0.5) * shake : 0;
  const shY = shake ? (Math.random() - 0.5) * shake : 0;
  const view = { w: W, h: H, camX: camX + shX, camY: camY + shY, scale, time,
                 env: env.id, envNext: env.nextId, envT: env.t };
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  Art.drawBackground(ctx, view);
  Art.drawGround(ctx, view);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-view.camX, -view.camY);
  const x0 = view.camX - 260, x1 = view.camX + viewW + 260;

  // starting rock + sign
  if (x0 < 200 && mode !== 'menu') {
    Art.drawRock(ctx, 0, -6, 86, 7);
    if (x0 < -60) Art.drawSign(ctx, -190, 0, 'MONKEY SWING', 'hold · swing · fly');
  }
  for (const s of signs) if (s.x > x0 && s.x < x1) Art.drawSign(ctx, s.x, s.y, s.text, s.sub || '');
  for (const o of obstacles) {
    if (o.x < x0 || o.x > x1) continue;
    if (o.kind === 'spike') Art.drawSpike(ctx, o.x, 0, o.seed);
    else Art.drawTrunkObstacle(ctx, o.x, 0, o.h, o.seed);
  }
  // rock shadows first — the telegraph
  for (const r of rocks) {
    if (r.x < x0 || r.x > x1) continue;
    const closeness = clamp(1 + r.y / 850, 0.15, 1);
    ctx.save();
    ctx.fillStyle = `rgba(10,20,10,${0.14 + closeness * 0.3})`;
    ctx.beginPath(); ctx.ellipse(r.x, -4, r.r * (0.55 + closeness * 0.6), 9 + closeness * 6, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  for (const b of bananas) if (!b.taken && b.x > x0 && b.x < x1) Art.drawBanana(ctx, b.x, b.y, time, b.seed, b.big);
  for (const p of pickups) {
    if (p.taken || p.x < x0 || p.x > x1) continue;
    if (p.kind === 'magnet') Art.drawMagnet(ctx, p.x, p.y + Math.sin(time * 2.4 + p.seed) * 7, time);
    else Art.drawStar(ctx, p.x, p.y + Math.sin(time * 2.4 + p.seed) * 7, time);
  }
  const hand = monkey.swinging ? handPos() : null;
  for (const v of vines) {
    if (v.x < x0 - 200 || v.x > x1 + 200) continue;
    if (monkey.swinging && v === monkey.vine) Art.drawVine(ctx, v, time, hand.x, hand.y);
    else Art.drawVine(ctx, v, time, null, null);
  }
  for (const r of rocks) if (r.x > x0 && r.x < x1) Art.drawRock(ctx, r.x, r.y, r.r, r.seed);

  // magnet / shield aura
  if (mode === 'playing' && (run.magnetT > 0 || run.shields > 0)) {
    ctx.save();
    if (run.magnetT > 0) {
      const pulse = 1 + Math.sin(time * 7) * 0.06;
      ctx.strokeStyle = 'rgba(255,110,80,.5)'; ctx.lineWidth = 3; ctx.setLineDash([10, 14]);
      ctx.lineDashOffset = -time * 60;
      ctx.beginPath(); ctx.arc(monkey.x, monkey.y, 74 * pulse, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (run.shields > 0) {
      const g = ctx.createRadialGradient(monkey.x, monkey.y, 18, monkey.x, monkey.y, 62);
      g.addColorStop(0, 'rgba(255,225,120,0)'); g.addColorStop(0.82, 'rgba(255,215,80,.14)');
      g.addColorStop(1, 'rgba(255,205,60,.55)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(monkey.x, monkey.y, 62, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // speed lines
  const sp = Math.hypot(monkey.vx, monkey.vy);
  if (mode === 'playing' && sp > 820) {
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,240,.45)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    const nx = monkey.vx / sp, ny = monkey.vy / sp;
    for (let i = 0; i < 6; i++) {
      const off = (i - 2.5) * 26 + Math.sin(time * 31 + i * 7) * 8;
      const bx = monkey.x - nx * 46 - ny * off, by = monkey.y - ny * 46 + nx * off;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - nx * (46 + (i % 3) * 22), by - ny * (46 + (i % 3) * 22)); ctx.stroke();
    }
    ctx.restore();
  }

  if (!(monkey.invuln > 0.25 && Math.floor(time * 14) % 2 === 0 && mode === 'playing')) {
    Art.drawMonkey(ctx, monkey, time);
  }

  for (const p of particles) {
    if (p.life < 0) continue;
    const t = clamp(p.life / p.ttl, 0, 1);
    if (p.kind === 'leaf') Art.drawLeafParticle(ctx, p.x, p.y, p.rot, p.s, 1 - t * t);
    else if (p.kind === 'sparkle') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.s || 1, p.s || 1);
      Art.drawSparkle(ctx, 0, 0, t, p.seed); ctx.restore();
    }
    else {
      ctx.save(); ctx.fillStyle = p.color + (0.75 * (1 - t)) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1 + t * 1.3), 0, 7); ctx.fill(); ctx.restore();
    }
  }
  ctx.save();
  ctx.textAlign = 'center'; ctx.font = '800 30px "Baloo 2","Trebuchet MS",sans-serif';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.15 - f.life, 0, 1);
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(76,40,6,.9)'; ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.restore();
  ctx.restore();

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  Art.drawForeground(ctx, view);
}

/* ================= run flow ================= */
function clearWorld() {
  vines = []; bananas = []; pickups = []; obstacles = []; rocks = []; signs = [];
  particles = []; floaters = []; lastVineGen = null; vineCount = 0; nextSignM = 500; rockTimer = 5;
}
function resetMonkey() {
  Object.assign(monkey, { x: 0, y: -260, vx: 0, vy: 0, rot: 0, state: 'idle', armAngle: 0, reach: 0,
    swinging: false, vine: null, theta: 0, omega: 0, L: 300, targetL: 300,
    lastVine: null, lastVineT: 0, invuln: 0, launchT: 0, dead: false });
}
function setupMenu() {
  mode = 'menu'; bot.held = false;
  rng = mulberry(987654);
  clearWorld(); resetMonkey();
  const main = makeVine(0, -572, 318);
  makeVine(-560, -540, 285); makeVine(-1120, -585, 330);
  makeVine(585, -548, 300); makeVine(1150, -590, 335);
  for (let i = 0; i < 7; i++) { const t = i / 6; addBanana(lerp(-470, -90, t), -330 - Math.sin(t * Math.PI) * 110); }
  for (let i = 0; i < 5; i++) addBanana(360 + i * 62, -455 + Math.sin(i * 1.3) * 26);
  addBanana(700, -380, true);
  obstacles.push({ kind: 'trunk', x: -820, y: 0, h: 140, seed: 41, hit: true });
  monkey.vine = main; monkey.swinging = true;
  monkey.theta = -0.78; monkey.omega = 0; monkey.L = 318; monkey.targetL = 318;
  monkey.x = main.x + monkey.L * Math.sin(monkey.theta);
  monkey.y = main.y + monkey.L * Math.cos(monkey.theta);
  monkey.rot = -monkey.theta; monkey.state = 'swing';
  camX = -viewW * (W > 720 ? 0.74 : 0.64); camY = defaultCamY();
  showMenuUI();
}
function startRun() {
  ensureMissions();
  rng = mulberry((Date.now() % 2147483647) ^ (save.runs * 2654435761));
  clearWorld(); resetMonkey();
  save.runs++;
  Object.assign(run, { bananas: 0, swings: 0, big: 0, magnets: 0, stars: 0, distance: 0, maxX: 0,
    maxHeightM: 0, airTime: 0, swingTime: 0, magnetT: 0, shields: up('shield'),
    oldBest: save.best, passedBest: false, envKey: '', completed: [], ended: false,
    deathCause: '', newBest: false, trailT: 0, missionT: 0.3 });
  if (save.best > 50) signs.push({ x: save.best * PX_PER_M, y: 0, text: 'YOUR BEST', sub: Math.floor(save.best) + 'm' });

  // gentle, hand-placed opening, then the endless generator takes over
  const opening = [[470, -535, 305], [820, -552, 312], [1175, -530, 298]];
  for (const [x, y, l] of opening) {
    const v = makeVine(x, y, l + up('vines') * 14);
    if (lastVineGen) bananaPattern(lastVineGen, v);
    lastVineGen = v;
  }
  nextVineX = 1175 + 345;
  generateAhead(3200);

  monkey.x = 0; monkey.y = -96; monkey.state = 'fly';
  if (up('head') > 0) {
    monkey.launchT = 0.7 + up('head') * 0.55;
    monkey.vx = 760; monkey.vy = -620; sfx('launch');
    toast('Head start!', 'Hold when you want the first vine');
  } else {
    monkey.vx = 670; monkey.vy = -855; sfx('jump');
  }
  leafBurst(0, -80, 12, 240); dustBurst(0, -30, 8);
  mode = 'playing';
  camX = monkey.x - viewW * 0.345; camY = defaultCamY();
  hideAllPanels(); $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  updateHUD(true); persist();
  try { Snd.init(); Snd.startMusic(); } catch (e) { /* ignore */ }
}
function endRun() {
  if (run.ended) { mode = 'gameover'; return; }
  run.ended = true; mode = 'gameover';
  checkMissions(true);
  save.bank += run.bananas;
  save.totalDistance += run.distance;
  run.newBest = run.distance > run.oldBest && run.distance > 20;
  if (run.distance > save.best) save.best = run.distance;
  persist(true);
  sfx('gameover');
  if (run.newBest) setTimeout(() => sfx('best'), 350);
  $('hud').classList.add('hidden');
  $('overTitle').textContent =
    run.deathCause === 'spike' ? 'Ouch — spiky!' :
    currentEnv().id === 'waterfall' ? 'Splash!' :
    run.distance > 900 ? 'Legendary swing!' :
    run.distance > 400 ? 'Great swinging!' : 'Nice swinging!';
  $('overDistance').textContent = Math.floor(run.distance);
  $('overBananas').textContent = run.bananas;
  $('overBest').textContent = Math.floor(save.best) + 'm';
  $('overSwings').textContent = run.swings;
  $('newBestBadge').hidden = !run.newBest;
  renderMissions($('overMissions'), true);
  openPanel('gameover', true);
}
function goMenu() {
  hideAllPanels(); $('hud').classList.add('hidden');
  setupMenu();
}

/* ================= UI ================= */
let returnPanel = null;
const PANELS = ['shop', 'missions', 'settings', 'pause', 'gameover'];
function hideAllPanels() {
  PANELS.forEach(p => $('panel-' + p).classList.add('hidden'));
  $('backdrop').classList.add('hidden'); returnPanel = null;
}
function openPanel(name, root) {
  const visible = PANELS.find(p => !$('panel-' + p).classList.contains('hidden'));
  if (!root && visible && visible !== name) returnPanel = visible;
  if (root) returnPanel = null;
  PANELS.forEach(p => $('panel-' + p).classList.toggle('hidden', p !== name));
  $('backdrop').classList.remove('hidden');
  if (name === 'shop') renderShop();
  if (name === 'missions') { ensureMissions(); renderMissions($('missionList'), false); }
  if (name === 'settings') syncSettingsUI();
}
function closePanel() {
  if (returnPanel) { const r = returnPanel; returnPanel = null; openPanel(r, true); }
  else if (mode === 'paused') resume();
  else hideAllPanels();
}
function showMenuUI() {
  $('menu').classList.remove('hidden');
  $('menuBank').textContent = save.bank.toLocaleString();
  $('menuBest').textContent = Math.floor(save.best) + 'm';
  syncMuteUI();
}
function toast(title, sub, cls) {
  const box = $('toasts');
  while (box.children.length >= 2) box.firstChild.remove();
  const el = document.createElement('div');
  el.className = 'toast' + (cls ? ' ' + cls : '');
  const b = document.createElement('b'); b.textContent = title; el.appendChild(b);
  if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
  box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 380); }, 2100);
}
function popBananaChip() {
  const c = $('chipBananas');
  c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
}
function renderShop() {
  $('shopBank').textContent = save.bank.toLocaleString();
  const list = $('shopList'); list.innerHTML = '';
  for (const u of UPGRADES) {
    const lvl = up(u.id), maxed = lvl >= u.costs.length;
    const cost = maxed ? 0 : u.costs[lvl];
    const row = document.createElement('div'); row.className = 'shop-item';
    const pips = u.costs.map((_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
    row.innerHTML =
      `<div class="shop-icon"><svg><use href="#${u.icon}"/></svg></div>
       <div class="shop-info"><h3>${u.name}</h3><p></p><div class="pips">${pips}</div></div>`;
    row.querySelector('p').textContent = u.desc(lvl);
    const btn = document.createElement('button');
    btn.className = 'buy-btn' + (maxed ? ' maxed' : '');
    btn.disabled = maxed || save.bank < cost;
    btn.innerHTML = maxed ? '<svg><use href="#i-check"/></svg>MAX'
                          : `<svg><use href="#i-banana"/></svg>${cost.toLocaleString()}`;
    btn.addEventListener('click', () => { buyUpgrade(u.id); });
    row.appendChild(btn);
    list.appendChild(row);
  }
}
function buyUpgrade(id) {
  const u = UPGRADES.find(x => x.id === id);
  if (!u) return false;
  const lvl = up(id);
  if (lvl >= u.costs.length || save.bank < u.costs[lvl]) { sfx('click'); return false; }
  save.bank -= u.costs[lvl];
  save.upgrades[id] = lvl + 1;
  persist(true); sfx('powerup');
  toast(u.name + ' upgraded!', 'Level ' + (lvl + 1) + ' of ' + u.costs.length, 'gold');
  renderShop(); showMenuStats();
  return true;
}
function showMenuStats() {
  $('menuBank').textContent = save.bank.toLocaleString();
  $('menuBest').textContent = Math.floor(save.best) + 'm';
}
function missionRow(text, progText, frac, reward, done) {
  const row = document.createElement('div');
  row.className = 'mission' + (done ? ' done' : '');
  row.innerHTML =
    `<div class="mission-mark"><svg><use href="#i-check"/></svg></div>
     <div class="mission-info"><b></b><small></small><div class="bar"><i></i></div></div>
     <div class="mission-reward"><svg><use href="#i-banana"/></svg>${reward}</div>`;
  row.querySelector('b').textContent = text;
  row.querySelector('small').textContent = progText;
  row.querySelector('.bar i').style.width = clamp(frac * 100, 0, 100) + '%';
  return row;
}
function renderMissions(el, includeCompleted) {
  el.innerHTML = '';
  // Game over shows at most 3 rows (completions first) — a long run can
  // complete many missions, and an unbounded list buried Play again.
  let shown = 0;
  if (includeCompleted) for (const c of run.completed) {
    if (shown >= 3) break;
    el.appendChild(missionRow(c.text, 'Complete — bonus banked', 1, c.reward, true)); shown++;
  }
  for (const m of save.missions) {
    if (includeCompleted && shown >= 3) break;
    shown++;
    const def = MISSION_DEFS[m.type];
    const prog = Math.min(m.prog || 0, m.target);
    el.appendChild(missionRow(def.text(m.target), `${def.fmt(prog)} / ${def.fmt(m.target)}`,
                               m.target ? prog / m.target : 0, m.reward, false));
  }
}
function syncSettingsUI() {
  $('volMusic').value = Math.round(save.settings.music * 100);
  $('volSfx').value = Math.round(save.settings.sfx * 100);
  syncMuteUI();
}
function syncMuteUI() {
  $('muteIconMenu').setAttribute('href', save.settings.muted ? '#i-mute' : '#i-sound');
  $('btnMuteSettings').classList.toggle('off', !!save.settings.muted);
}
function applyAudioSettings() {
  try {
    Snd.setMuted(!!save.settings.muted);
    Snd.setMusicVolume(save.settings.music);
    Snd.setSfxVolume(save.settings.sfx);
  } catch (e) { /* ignore */ }
  syncMuteUI();
}
let hudCache = '';
function updateHUD(force) {
  if (mode !== 'playing' && mode !== 'dying' && mode !== 'paused') return;
  const env = currentEnv();
  const key = [Math.floor(run.distance), run.bananas, env.key, env.mult, run.shields,
               Math.ceil(run.magnetT), monkey.swinging, Math.floor(run.distance / 10)].join('|');
  if (!force && key === hudCache) return;
  hudCache = key;
  $('hudDistance').innerHTML = Math.floor(run.distance) + '<span>m</span>';
  $('hudBest').textContent = run.oldBest > 20 ? 'Best ' + Math.floor(run.oldBest) + 'm' : '';
  $('hudEnv').textContent = env.name;
  $('hudBananas').textContent = run.bananas;
  $('chipMult').hidden = env.mult <= 1;
  $('multText').textContent = '×' + env.mult;
  $('chipMagnet').hidden = run.magnetT <= 0;
  $('magnetTime').textContent = Math.ceil(Math.max(0, run.magnetT));
  $('chipShield').hidden = run.shields <= 0;
  $('shieldCount').textContent = run.shields;
  const teach = (save.runs <= 3 || run.oldBest < 60) && run.distance < 55 && mode === 'playing';
  $('tutorial').hidden = !teach;
  if (teach) $('tutText').textContent = monkey.swinging
    ? 'RELEASE on the upswing to fly!'
    : (monkey.launchT > 0 ? 'Get ready…' : 'HOLD to grab a vine');
}
function updateRotateHint() {
  const el = $('rotateHint');
  if (!el) return;
  el.hidden = !(!save.rotateDismissed && window.innerHeight > window.innerWidth && window.innerWidth < 620);
}

/* pause */
function pause() {
  if (mode !== 'playing') return;
  mode = 'paused'; pointerHeld = spaceHeld = false;
  try { Snd.stopMusic(); } catch (e) { /* ignore */ }
  openPanel('pause', true);
}
function resume() {
  if (mode !== 'paused') { hideAllPanels(); return; }
  mode = 'playing'; hideAllPanels();
  try { Snd.startMusic(); } catch (e) { /* ignore */ }
}

/* ================= input ================= */
let audioReady = false;
function firstGesture() {
  if (audioReady) return; audioReady = true;
  try { Snd.init(); applyAudioSettings(); } catch (e) { /* ignore */ }
}
canvas.addEventListener('pointerdown', e => {
  firstGesture();
  if (mode === 'playing') { pointerHeld = true; canvas.setPointerCapture && e.pointerId !== undefined && canvas.setPointerCapture(e.pointerId); }
  e.preventDefault();
});
const endPointer = () => { pointerHeld = false; };
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
window.addEventListener('pointerup', endPointer);
window.addEventListener('blur', () => { pointerHeld = spaceHeld = false; if (mode === 'playing' && !bot.on) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'playing' && !bot.on) pause(); });
document.addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
document.addEventListener('touchmove', e => { if (!e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (e.code === 'Space') {
    e.preventDefault(); firstGesture();
    if (e.repeat) return;
    if (mode === 'menu') { startRun(); spaceHeld = true; }
    else if (mode === 'gameover' && $('panel-gameover').classList.contains('hidden') === false) { /* R / Enter replay, Space avoids accidental skips */ }
    else spaceHeld = true;
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'playing') pause();
    else if (mode === 'paused') resume();
    else closePanel();
  } else if (e.code === 'KeyR') {
    if (mode === 'gameover' || mode === 'paused' || mode === 'playing') startRun();
  } else if (e.code === 'Enter') {
    firstGesture();
    if (mode === 'menu' || mode === 'gameover') startRun();
    else if (mode === 'paused') resume();
  } else if (e.code === 'KeyM') {
    save.settings.muted = !save.settings.muted; applyAudioSettings(); persist(true);
  }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') spaceHeld = false; });

function bind(id, fn) { $(id).addEventListener('click', e => { firstGesture(); sfx('click'); fn(e); }); }
bind('btnPlay', startRun);
bind('btnAgain', startRun);
bind('btnPause', pause);
bind('btnResume', resume);
bind('btnRestartPause', startRun);
bind('btnMenuPause', goMenu);
bind('btnMenuOver', goMenu);
bind('btnMuteMenu', () => { save.settings.muted = !save.settings.muted; applyAudioSettings(); persist(true); });
bind('btnMuteSettings', () => { save.settings.muted = !save.settings.muted; applyAudioSettings(); persist(true); });
bind('rotateClose', () => { save.rotateDismissed = true; persist(true); updateRotateHint(); });
document.querySelectorAll('[data-open]').forEach(b =>
  b.addEventListener('click', () => { firstGesture(); sfx('click'); openPanel(b.dataset.open); }));
document.querySelectorAll('[data-close]').forEach(b =>
  b.addEventListener('click', () => { sfx('click'); closePanel(); }));
$('backdrop').addEventListener('click', () => { if (mode !== 'gameover' && mode !== 'paused') closePanel(); });
$('volMusic').addEventListener('input', e => { save.settings.music = e.target.value / 100; applyAudioSettings(); persist(); });
$('volSfx').addEventListener('input', e => { save.settings.sfx = e.target.value / 100; applyAudioSettings(); persist(); });
$('volSfx').addEventListener('change', () => sfx('banana'));
let resetArmed = 0;
$('btnReset').addEventListener('click', e => {
  const btn = e.currentTarget;
  if (!resetArmed) {
    resetArmed = 1; btn.classList.add('arm'); btn.textContent = 'Really erase best, bananas and upgrades? Tap again';
    setTimeout(() => { resetArmed = 0; btn.classList.remove('arm'); btn.textContent = 'Reset all progress'; }, 3500);
    return;
  }
  resetArmed = 0; btn.classList.remove('arm'); btn.textContent = 'Reset all progress';
  const settings = save.settings;
  save = defaultSave(); save.settings = settings; ensureMissions(); persist(true);
  showMenuStats(); toast('Progress reset', 'A fresh jungle awaits');
  if (mode !== 'playing' && mode !== 'paused') { hideAllPanels(); setupMenu(); }
});

/* ================= main loop ================= */
let lastT = performance.now(), accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (dt > 0) fps = lerp(fps, 1 / Math.max(dt, 1e-4), 0.06);
  dt = Math.min(dt, 0.1) * timeScale;
  accumulator += dt;
  let n = 0;
  while (accumulator >= STEP && n++ < 2400) { step(STEP); accumulator -= STEP; }
  if (n >= 2400) accumulator = 0;
  render();
  updateHUD(false);
}

/* ================= test / debug hook ================= */
window.__game = {
  version: '1.0.0',
  getState() {
    const env = currentEnv();
    return {
      mode, x: monkey.x, y: monkey.y, vx: monkey.vx, vy: monkey.vy,
      distance: run.distance, bananas: run.bananas, bank: save.bank, best: save.best,
      swinging: monkey.swinging, state: monkey.state, theta: monkey.theta, omega: monkey.omega,
      env: env.id, envNext: env.nextId, envT: env.t, world: env.world, multiplier: env.mult,
      swings: run.swings, shields: run.shields, magnetT: run.magnetT,
      camX, camY, scale, fps: Math.round(fps), autoplay: bot.on, holding: holding(),
      vines: vines.length, bananaCount: bananas.length, particles: particles.length,
      upgrades: Object.assign({}, save.upgrades), runs: save.runs,
      missions: save.missions.map(m => ({ type: m.type, target: m.target, prog: m.prog, reward: m.reward })),
      deathCause: run.deathCause, maxHeightM: run.maxHeightM,
    };
  },
  start() { startRun(); },
  restart() { startRun(); },
  hold(v) { testHeld = !!v; },
  setAutoplay(v) {
    bot.on = !!v; bot.held = false; bot.wait = 0;
    if (bot.on && mode !== 'playing') startRun();
  },
  giveBananas(n) { save.bank += n | 0; persist(true); showMenuStats(); if (!$('panel-shop').classList.contains('hidden')) renderShop(); },
  gameOver() { if (mode === 'playing') { run.shields = 0; die('ground'); } else if (mode !== 'gameover') { startRun(); run.shields = 0; die('ground'); } },
  openShop() { openPanel('shop'); },
  openMissions() { openPanel('missions'); },
  buy(id) { return buyUpgrade(id); },
  pause, resume,
  menu() { goMenu(); },
  setTimeScale(n) { timeScale = clamp(n || 1, 0.1, 20); },
  // synchronous simulation for headless tests (real physics, no rendering)
  step(seconds) {
    const total = Math.min(seconds || 1, 600);
    for (let t = 0; t < total; t += STEP) {
      step(STEP);
      if (mode === 'dying') endRun();          // don't wait on the death timer
      if (mode === 'gameover') break;
    }
    render(); updateHUD(true);
    return this.getState();
  },
  constants: { GRAVITY, STEP, PUMP_ACCEL, GRAB_RADIUS, PX_PER_M, CYCLE_M },
};

/* ================= boot ================= */
ensureMissions();
resize();
setupMenu();
applyAudioSettings();
requestAnimationFrame(frame);
