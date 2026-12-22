'use strict';
/* MONKEY SWING v2 — one-touch vine swinging, matched to reference structure.
   World: y down, ground y=0, up negative. 50px = 1m. Canvas UI throughout. */
(function () {
  const A = window.MS.Art;
  const Snd = window.MS.Audio || { init() {}, startMusic() {}, sfx() {}, setMusicVolume() {}, setSfxVolume() {} };
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const clamp = A.clamp, lerp = A.lerp, hash = A.hash;
  let W = 1280, H = 720, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  }
  window.addEventListener('resize', resize); resize();
  // UI scale unit: design height 720
  const U = () => Math.min(H / 720, W / 560);
  const PX_M = 50, GRAV = 2520;

  /* ---------------- save ---------------- */
  const SAVE_KEY = 'monkey-swing-v2';
  const MISSION_POOL = [
    { id: 'swing10', text: 'Swing 10 times.', target: 10, reward: 40, stat: 'swings' },
    { id: 'collect150', text: 'Collect 150 bananas in many games', target: 150, reward: 80, stat: 'bananasTotal' },
    { id: 'travel250', text: 'Travel 250 meters.', target: 250, reward: 80, stat: 'bestRun' },
    { id: 'collect50', text: 'Collect 50 bananas in one game', target: 50, reward: 60, stat: 'bestBananasRun' },
    { id: 'world2', text: 'Reach World 2.', target: 2, reward: 100, stat: 'bestWorld' },
    { id: 'swing40', text: 'Swing 40 times.', target: 40, reward: 90, stat: 'swings' },
    { id: 'travel500', text: 'Travel 500 meters.', target: 500, reward: 150, stat: 'bestRun' },
    { id: 'collect400', text: 'Collect 400 bananas in many games', target: 400, reward: 160, stat: 'bananasTotal' },
    { id: 'world3', text: 'Reach World 3.', target: 3, reward: 180, stat: 'bestWorld' },
    { id: 'collect100', text: 'Collect 100 bananas in one game', target: 100, reward: 140, stat: 'bestBananasRun' },
    { id: 'swing120', text: 'Swing 120 times.', target: 120, reward: 220, stat: 'swings' },
    { id: 'travel1000', text: 'Travel 1000 meters.', target: 1000, reward: 300, stat: 'bestRun' }
  ];
  let save = null;
  function defaultSave() {
    return {
      bank: 120, best: 0, seenStory: false, seenTutorial: false,
      popups: {}, musicVol: 0.8, sfxVol: 1,
      upgrades: { fertilizer: 0, wingsuit: 0, boost: 0, magnetTime: 0 },
      single: { headStart: 0, extraLife: 0, rocket: 0 },
      outfits: { sunglasses: false, mohawk: false, ninja: false, hawaiian: false },
      outfit: 'none', doubleNext: false,
      stats: { swings: 0, bananasTotal: 0, bestRun: 0, bestBananasRun: 0, bestWorld: 1 },
      missions: [0, 1, 2].map(i => ({ pool: i, base: 0, done: false, isNew: true, claimed: false })),
      missionCursor: 3, runs: 0
    };
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) { const d = defaultSave(); const p = JSON.parse(raw); save = Object.assign(d, p); save.upgrades = Object.assign(d.upgrades, p.upgrades); save.single = Object.assign(d.single, p.single); save.outfits = Object.assign(d.outfits, p.outfits); save.stats = Object.assign(d.stats, p.stats); save.popups = p.popups || {}; }
      else save = defaultSave();
    } catch (e) { save = defaultSave(); }
    // migrate v1 bank/best if present
    try {
      const v1 = localStorage.getItem('monkey-swing-save');
      if (v1 && !localStorage.getItem(SAVE_KEY + '-migrated')) {
        const p = JSON.parse(v1);
        if (p && typeof p === 'object') { if (p.bank) save.bank = Math.max(save.bank, p.bank | 0); if (p.best) save.best = Math.max(save.best, p.best | 0); }
        localStorage.setItem(SAVE_KEY + '-migrated', '1');
      }
    } catch (e) {}
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  loadSave();
  Snd.setMusicVolume(save.musicVol); Snd.setSfxVolume(save.sfxVol);
  function sfx(n, o) { try { Snd.sfx(n, o); } catch (e) {} }

  /* ---------------- shop catalogue ---------------- */
  const SHOP = [
    { section: 'Power ups (persistent)' },
    { id: 'fertilizer', kind: 'upgrade', name: 'Vine Fertilizer', desc: 'Every vine grows longer. Longer vines = bigger, faster swings!', base: 300 },
    { id: 'wingsuit', kind: 'upgrade', name: 'Wingsuit', desc: 'Glide through the air after every release. Fly further, fall slower.', base: 400 },
    { id: 'boost', kind: 'upgrade', name: 'Swing Boost', desc: 'Pump harder on every swing and launch with extra speed.', base: 350 },
    { id: 'magnetTime', kind: 'upgrade', name: 'Magnet Time', desc: 'Banana magnets last much longer and pull from further away.', base: 300 },
    { section: 'Single use' },
    { id: 'headStart', kind: 'single', name: 'Head Start', desc: 'Start your next run already flying at 60 m. Used automatically.', price: 150 },
    { id: 'extraLife', kind: 'single', name: 'Extra Life', desc: 'One free continue when you fall. Used automatically.', price: 200 },
    { id: 'rocket', kind: 'single', name: 'Rocket Boost', desc: 'Blast off at the start of your next run, high into the clouds!', price: 250 },
    { section: 'Outfits' },
    { id: 'sunglasses', kind: 'outfit', name: 'Sunglasses', desc: 'Cool shades for a cool monkey.', price: 250 },
    { id: 'mohawk', kind: 'outfit', name: 'Mohawk', desc: 'A wild pink mohawk. The jungle will stare.', price: 400 },
    { id: 'ninja', kind: 'outfit', name: 'Ninja', desc: 'Silent, swift, banana-stealing ninja gear.', price: 600 },
    { id: 'hawaiian', kind: 'outfit', name: 'Hawaiian', desc: 'Holiday shirt. Every swing feels like a vacation.', price: 500 }
  ];
  function itemPrice(it) {
    if (it.kind === 'upgrade') { const lv = save.upgrades[it.id]; return lv >= 5 ? null : Math.round(it.base * Math.pow(1.75, lv) / 10) * 10; }
    return it.price;
  }

  /* ---------------- game state ---------------- */
  let state = 'title'; // title story tutorial play continue shop missions settings pause
  let prevState = 'title';
  let overlay = null; // {kind:'popup', id} | {kind:'world', world, t}
  let time = 0, stateT = 0;
  let buttons = []; // {x,y,w,h,action,id}
  let pointer = { x: 0, y: 0, down: false };
  let holding = false, holdPressedAt = 0;
  let toast = null; // {text,t}
  let shopScroll = 0, shopDrag = null, infoOpen = null;
  let lastRun = { dist: 0, bananas: 0, newBest: false };
  let bankDisplay = save.bank, bankAnim = null;
  let missionRain = [];
  let settingsFrom = 'title';

  const run = {
    active: false, x: 0, y: -300, vx: 0, vy: 0, mode: 'air', // air swing stand dead
    anchor: null, theta: 0, omega: 0, ropeLen: 0, ropeTarget: 0,
    dist: 0, bananas: 0, combo: 0, comboT: 0, magnetT: 0, stunT: 0,
    world: 1, continuesUsed: 0, startedAt: 0, swingsThisRun: 0,
    camX: 0, camY: -620, shake: 0, phase: 0, deadT: 0, hintT: 0, graceT: 0,
    tutorial: false, tutStage: 0, tutMsg: '', tutMsgT: 0, releaseHintShown: 0
  };
  let anchors = [], bananas = [], spikies = [], pickups = [], rocksFall = [], particles = [], floaters = [];
  let genX = 0, genIndex = 0;
  const WORLD_LEN = 275; // metres per world

  function worldAt(distM) { return Math.floor(distM / WORLD_LEN) + 1; }
  function themeOf(world) { return (world % 2 === 0) ? 'waterfall' : 'forest'; }
  function vineLenBase() { return 400 + save.upgrades.fertilizer * 26; }

  /* ---------------- world generation ---------------- */
  function genBananaPattern(cx, cy, kind, R) {
    const pts = [];
    if (kind === 0) { for (let i = 0; i < 8; i++) { const u = i / 7; pts.push([cx - 150 + u * 300, cy - Math.sin(u * Math.PI) * 95]); } } // arc
    else if (kind === 1) { for (let i = 0; i < 9; i++) pts.push([cx - 170 + i * 42, cy + Math.sin(i * 0.9) * 26]); } // trail
    else if (kind === 2) { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) pts.push([cx - 70 + c * 47, cy - 55 + r * 55]); } // grid
    else if (kind === 3) { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([cx + Math.cos(a) * 92, cy + Math.sin(a) * 92]); } } // circle
    else if (kind === 4) { for (let i = 0; i < 14; i++) { const a = i * 0.62, r = 16 + i * 8.5; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]); } } // spiral
    else { for (let i = 0; i < 7; i++) pts.push([cx + Math.sin(i * 1.1) * 22, cy - 130 + i * 44]); } // vertical
    for (const p of pts) if (p[1] < -70) bananas.push({ x: p[0], y: p[1], taken: false, big: false, vx: 0, vy: 0, magnet: false });
  }
  function generateUntil(untilX) {
    while (genX < untilX) {
      const i = genIndex;
      const R = A.rng(12345 + i * 999);
      const distM = genX / PX_M;
      const world = worldAt(distM);
      const gap = 540 + R() * 210 + Math.min(90, distM * 0.06);
      genX += (i === 0 ? 540 : gap);
      const ay = -575 - R() * 205 - (R() < 0.22 ? 120 : 0); // deep enough that swing bottom clears ground
      const leaf = themeOf(world) === 'waterfall' ? R() < 0.55 : R() < 0.20;
      anchors.push({ x: genX, y: ay, len: vineLenBase() * (0.92 + R() * 0.22), leaf, idx: i, sway: R() * TAU });
      // bananas between previous anchor and this
      const px = genX - gap * 0.52, py = ay + 150 + R() * 190;
      genBananaPattern(px, Math.min(-150, py), (R() * 6) | 0, R);
      if (R() < 0.28) genBananaPattern(genX + 120 + R() * 160, ay + 300 + R() * 160, (R() * 6) | 0, R);
      if (i > 2 && R() < 0.06) bananas.push({ x: genX - gap * 0.5, y: ay - 60 - R() * 160, taken: false, big: true, vx: 0, vy: 0, magnet: false });
      if (distM > 90 && R() < 0.30) spikies.push({ x: genX - gap * (0.3 + R() * 0.4), y: 0, hit: false });
      if (i > 4 && R() < 0.055) pickups.push({ x: genX - gap * 0.5, y: ay + 210, kind: 'magnet', taken: false });
      genIndex++;
    }
    // prune behind
    const cut = run.camX - 900;
    anchors = anchors.filter(a => a.x > cut);
    bananas = bananas.filter(b => !b.taken && b.x > cut);
    spikies = spikies.filter(s => s.x > cut);
    pickups = pickups.filter(p => !p.taken && p.x > cut);
  }
  function resetWorld() {
    anchors = []; bananas = []; spikies = []; pickups = []; rocksFall = []; particles = []; floaters = [];
    genX = 0; genIndex = 0;
  }

  /* ---------------- run flow ---------------- */
  function startRun(opts) {
    opts = opts || {};
    resetWorld();
    run.active = true; run.tutorial = !!opts.tutorial;
    run.dist = 0; run.bananas = 0; run.combo = 0; run.magnetT = 0; run.stunT = 0;
    run.world = 1; run.continuesUsed = 0; run.swingsThisRun = 0; run.deadT = 0;
    run.mode = 'stand'; run.anchor = null; run.vx = 0; run.vy = 0;
    run.x = 120; run.y = -150;
    run.camX = -260; run.camY = -640;
    generateUntil(4200);
    if (!run.tutorial) {
      save.runs++;
      if (save.single.headStart > 0 && !opts.keepSingle) { save.single.headStart--; run.x = 60 * PX_M; run.y = -560; run.mode = 'air'; run.vx = 980; run.vy = -260; run.camX = run.x - 380; toast = { text: 'Head Start!', t: 0 }; }
      if (save.single.rocket > 0 && !opts.keepSingle) { save.single.rocket--; run.mode = 'air'; run.vx = 1250; run.vy = -1150; run.y = -420; toast = { text: 'Rocket Boost!', t: 0 }; sfx('launch'); burst(run.x, run.y, 26, '#ffb03a'); }
      persist();
    }
    state = run.tutorial ? 'tutorial' : 'play'; stateT = 0; overlay = null;
  }
  function startTutorial() {
    resetWorld();
    run.active = true; run.tutorial = true; run.tutStage = 0; run.tutMsg = ''; run.tutMsgT = 0;
    run.dist = 0; run.bananas = 0; run.magnetT = 0; run.stunT = 0; run.world = 1; run.deadT = 0;
    // fixed tutorial layout: rocks + anchors
    anchors = [
      { x: 720, y: -560, len: 420, leaf: false, idx: 0, sway: 0 },
      { x: 1680, y: -580, len: 430, leaf: false, idx: 1, sway: 1 },
      { x: 2280, y: -560, len: 420, leaf: true, idx: 2, sway: 2 },
      { x: 3320, y: -600, len: 440, leaf: false, idx: 3, sway: 3 }
    ];
    genX = 4000; genIndex = 10;
    run.x = 300; run.y = -235; run.vx = 0; run.vy = 0; run.mode = 'stand'; run.anchor = null;
    run.camX = -120; run.camY = -660;
    state = 'tutorial'; stateT = 0; overlay = null;
  }
  const TUT_ROCKS = [ { x: 300, top: -205, w: 430 }, { x: 1180, top: -205, w: 500 }, { x: 2820, top: -205, w: 560 }, { x: 3920, top: -205, w: 680 } ];
  function endRunToShop() {
    lastRun.dist = Math.floor(run.dist); lastRun.bananas = run.bananas;
    lastRun.newBest = lastRun.dist > save.best;
    if (lastRun.newBest) save.best = lastRun.dist;
    const gained = run.bananas * (save.doubleNext ? 2 : 1);
    if (save.doubleNext) save.doubleNext = false;
    bankAnim = { from: save.bank, to: save.bank + gained, t: 0 };
    save.bank += gained;
    save.stats.bestRun = Math.max(save.stats.bestRun, lastRun.dist);
    save.stats.bestBananasRun = Math.max(save.stats.bestBananasRun, run.bananas);
    checkMissions(true);
    persist();
    shopScroll = 0; infoOpen = null;
    state = 'shop'; stateT = 0; overlay = null;
    if (lastRun.newBest) sfx('best');
  }
  function die() {
    if (run.tutorial) { // forgiving respawn on stage rock
      const rock = TUT_ROCKS[Math.min(run.tutStage, TUT_ROCKS.length - 1)];
      run.x = rock.x; run.y = rock.top - 30; run.vx = 0; run.vy = 0; run.mode = 'stand'; run.anchor = null;
      run.tutMsg = 'Try again — hold to grab the vine!'; run.tutMsgT = 2.2;
      return;
    }
    if (run.mode === 'dead') return;
    run.mode = 'dead'; run.deadT = 0; run.shake = 10;
    sfx(themeOf(run.world) === 'waterfall' ? 'splash' : 'land');
    burst(run.x, Math.min(run.y, -10), 22, themeOf(run.world) === 'waterfall' ? '#bfeaff' : '#9ed67a');
  }
  function showContinue() {
    state = 'continue'; stateT = 0;
    bankAnim = { from: save.bank, to: save.bank, t: 0 };
  }
  function doContinue() {
    const free = run.continuesUsed === 0 && save.bank < 50;
    const extraLife = save.single.extraLife > 0;
    if (extraLife) save.single.extraLife--;
    else if (!free) { if (save.bank < 50) return; save.bank -= 50; }
    run.continuesUsed++;
    persist();
    // respawn swinging on next anchor ahead
    generateUntil(run.x + 3000);
    let a = anchors.find(an => an.x > run.x + 260) || anchors[anchors.length - 1];
    if (!a) { a = { x: run.x + 700, y: -560, len: vineLenBase(), leaf: false, idx: 999, sway: 0 }; anchors.push(a); }
    run.anchor = a; run.mode = 'swing';
    run.ropeLen = a.len * 0.92; run.ropeTarget = a.len;
    run.theta = -0.85; run.omega = 1.15;
    run.x = a.x + Math.sin(run.theta) * run.ropeLen;
    run.y = a.y + Math.cos(run.theta) * run.ropeLen;
    run.stunT = 0; run.deadT = 0; run.graceT = 1.0;
    state = 'play'; stateT = 0;
    toast = { text: 'Keep swinging!', t: 0 };
    sfx('powerup');
  }

  /* ---------------- missions ---------------- */
  function missionProgress(m) {
    const def = MISSION_POOL[m.pool];
    return clamp(save.stats[def.stat] - m.base, 0, def.target);
  }
  function checkMissions(silent) {
    let changed = false;
    for (const m of save.missions) {
      const def = MISSION_POOL[m.pool];
      if (!m.done && save.stats[def.stat] - m.base >= def.target) {
        m.done = true; changed = true;
        if (!silent) { toast = { text: 'Mission complete: ' + def.text, t: 0 }; sfx('mission'); }
      }
    }
    if (changed) persist();
  }
  function claimMissions() {
    checkMissions(true);
    // called when missions panel opens: reward done missions, rotate in new ones
    let claimedAny = false;
    save.missions = save.missions.map(m => {
      if (m.done && !m.claimed) {
        const def = MISSION_POOL[m.pool];
        save.bank += def.reward; claimedAny = true;
        const nextPool = save.missionCursor % MISSION_POOL.length; save.missionCursor++;
        const nd = MISSION_POOL[nextPool];
        return { pool: nextPool, base: save.stats[nd.stat], done: false, isNew: true, claimed: false, justClaimed: def };
      }
      return m;
    });
    if (claimedAny) { sfx('mission'); for (let i = 0; i < 40; i++) missionRain.push({ x: Math.random() * W, y: -40 - Math.random() * 300, vy: 260 + Math.random() * 260, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 6 }); }
    persist();
    return claimedAny;
  }

  /* ---------------- particles / floaters ---------------- */
  function burst(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 90 + Math.random() * 340;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, t: 0, life: 0.5 + Math.random() * 0.6, color, r: 3 + Math.random() * 6, star: Math.random() < 0.4 });
    }
  }
  function floater(x, y, str, color, size) { floaters.push({ x, y, str, color: color || '#fff', size: size || 34, t: 0 }); }

  /* ---------------- physics ---------------- */
  function tryGrab() {
    if (run.mode !== 'air' && run.mode !== 'stand') return false;
    let best = null, bestScore = 1e9;
    for (const a of anchors) {
      const dx = a.x - run.x, dy = run.y - a.y;
      if (dy < 60) continue; // must be below anchor
      if (dx < -260 || dx > 820) continue;
      const d = Math.hypot(dx, dy);
      if (d > a.len + 240) continue;
      const score = Math.abs(dx - 240) + Math.abs(d - a.len) * 0.6;
      if (score < bestScore) { bestScore = score; best = a; }
    }
    if (!best) return false;
    const dx = run.x - best.x, dy = run.y - best.y;
    const d = Math.max(120, Math.hypot(dx, dy));
    run.anchor = best; run.mode = 'swing';
    run.theta = Math.atan2(dx, dy);
    run.ropeLen = clamp(d, 200, best.len + 90);
    run.ropeTarget = best.len;
    // tangential velocity -> omega (momentum preserved)
    const tx = Math.cos(run.theta), ty = -Math.sin(run.theta);
    run.omega = (run.vx * tx + run.vy * ty) / run.ropeLen;
    if (run.mode === 'stand') run.omega = Math.max(run.omega, 0.4);
    run.omega = clamp(run.omega, -2.6, 3.2);
    run.swingsThisRun++; save.stats.swings++; checkMissions(false);
    sfx('grab');
    burst(run.x, run.y - 40, 7, '#c9f79a');
    if (run.tutorial && run.tutStage === 0) { /* swinging */ }
    return true;
  }
  function release() {
    if (run.mode !== 'swing') return;
    const tx = Math.cos(run.theta), ty = -Math.sin(run.theta);
    const sp = run.omega * run.ropeLen;
    run.vx = tx * sp; run.vy = ty * sp;
    // swing boost upgrade + small launch bonus keeps pacing fast
    const boost = 1.10 + save.upgrades.boost * 0.045;
    run.vx *= boost; run.vy *= boost;
    if (run.vx > 260 && run.vy > -120) run.vy -= 130; // friendly lift on forward release
    run.mode = 'air'; run.anchor = null;
    sfx('release', { speed: Math.abs(sp) / 1400 });
    if (Math.abs(sp) > 1050) sfx('whoosh', { speed: Math.abs(sp) / 1500 });
  }
  function stepPhysics(dt) {
    run.phase += dt * (run.mode === 'swing' ? 2.2 : 3.2);
    if (run.magnetT > 0) run.magnetT -= dt;
    if (run.stunT > 0) run.stunT -= dt;
    if (run.comboT > 0) { run.comboT -= dt; if (run.comboT <= 0) run.combo = 0; }

    if (run.mode === 'stand') {
      // standing on start rock / tutorial rock; holding grabs vine ahead
      if (holding) { if (!tryGrab()) { /* lean */ } }
      run.vx = 0; run.vy = 0;
    } else if (run.mode === 'swing') {
      const a = run.anchor;
      run.ropeLen += (run.ropeTarget - run.ropeLen) * Math.min(1, dt * 2.4);
      const pump = holding ? (0.85 + save.upgrades.boost * 0.12) : 0;
      const alpha = -(GRAV / run.ropeLen) * Math.sin(run.theta) - 0.045 * run.omega + pump * Math.sign(run.omega || 1) * (Math.abs(Math.sin(run.theta)) > 0.12 ? 1 : 0.35);
      run.omega += alpha * dt;
      run.omega = clamp(run.omega, -3.4, 3.6);
      run.theta += run.omega * dt;
      run.x = a.x + Math.sin(run.theta) * run.ropeLen;
      run.y = a.y + Math.cos(run.theta) * run.ropeLen;
      const tx = Math.cos(run.theta), ty = -Math.sin(run.theta);
      run.vx = tx * run.omega * run.ropeLen; run.vy = ty * run.omega * run.ropeLen;
      if (run.y > -26) { // swung into ground
        if (run.tutorial) die(); else die();
        return;
      }
      if (run.graceT > 0) run.graceT -= dt;
      if (!holding && run.graceT <= 0) release();
    } else if (run.mode === 'air') {
      const wings = save.upgrades.wingsuit;
      let g = GRAV;
      if (wings > 0 && run.vy > 0) g *= (1 - wings * 0.11);
      if (holding && run.stunT <= 0) {
        // dive: hold early in air dives down-forward (unless a vine is grabbable)
        if (!tryGrab()) { g += 2600; run.vx += 620 * dt; }
      }
      run.vy += g * dt;
      if (wings > 0) { run.vx += 130 * dt; run.vy = Math.min(run.vy, 980 - wings * 70); }
      run.vx *= (1 - 0.028 * dt); run.vy *= (1 - 0.012 * dt);
      run.x += run.vx * dt; run.y += run.vy * dt;
      // tutorial rock landing
      if (run.tutorial) {
        for (const rock of TUT_ROCKS) {
          if (Math.abs(run.x - rock.x) < rock.w / 2 && run.y > rock.top - 34 && run.y < rock.top + 46 && run.vy >= -60) {
            run.y = rock.top - 30; run.vx = 0; run.vy = 0; run.mode = 'stand';
            const stageForRock = TUT_ROCKS.indexOf(rock);
            if (stageForRock > run.tutStage) {
              run.tutStage = stageForRock;
              run.tutMsg = stageForRock >= 3 ? 'You did it! Now the real jungle!' : 'Congratulations!';
              run.tutMsgT = 2.4; sfx('mission'); burst(run.x, run.y - 60, 30, '#ffe95e');
              if (stageForRock >= 3) setTimeout(() => { if (state === 'tutorial') { save.seenTutorial = true; persist(); startRun(); } }, 2100);
            }
            break;
          }
        }
      }
      if (run.mode === 'air' && run.y > -24) { die(); return; }
    } else if (run.mode === 'dead') {
      run.deadT += dt;
      run.y = Math.min(run.y + 260 * dt, 26);
      if (run.deadT > 0.85 && state === 'play') showContinue();
    }
    run.dist = Math.max(run.dist, run.x / PX_M);
    // world transition
    if (!run.tutorial) {
      const wNow = worldAt(run.dist);
      if (wNow > run.world) {
        run.world = wNow;
        save.stats.bestWorld = Math.max(save.stats.bestWorld, wNow);
        overlay = { kind: 'world', world: wNow, t: 0 };
        sfx('powerup'); checkMissions(false); persist();
      }
    }
    // pickups & bananas
    collectStep(dt);
    // spiky bounce
    for (const s of spikies) {
      if (!s.hit && Math.abs(run.x - s.x) < 52 && run.y > -118 && run.mode !== 'dead') {
        s.hit = true;
        if (!save.popups.spiky && !run.tutorial) { overlay = { kind: 'popup', id: 'spiky' }; save.popups.spiky = true; persist(); }
        run.mode = 'air'; run.anchor = null;
        run.vy = -1180; run.vx = Math.max(run.vx * 0.55, 420); run.stunT = 0.85; run.shake = 7;
        sfx('hurt'); burst(s.x, -70, 18, '#a5e84f');
        floater(run.x, run.y - 90, 'Ouch!', '#ff8a7a', 36);
      }
    }
    // falling rocks in waterfall worlds
    if (themeOf(run.world) === 'waterfall' && run.mode !== 'dead' && !run.tutorial) {
      if (Math.random() < dt * 0.55) rocksFall.push({ x: run.x + 620 + Math.random() * 520, y: run.camY - 90, vy: 60, warn: 0.75, r: 26 + Math.random() * 20 });
    }
    for (const r of rocksFall) {
      if (r.warn > 0) r.warn -= dt; else { r.vy += 1900 * dt; r.y += r.vy * dt; }
      if (r.warn <= 0 && run.mode !== 'dead' && Math.hypot(run.x - r.x, run.y - r.y) < r.r + 30) {
        run.mode = 'air'; run.anchor = null; run.vy = Math.max(run.vy, 520); run.vx *= 0.45; run.stunT = 0.9; run.shake = 9;
        sfx('hurt'); burst(r.x, r.y, 16, '#c8d2da'); r.y = 9999;
      }
    }
    rocksFall = rocksFall.filter(r => r.y < 160);
    // dive popup first high flight
    if (!run.tutorial && !save.popups.dive && run.y < -880 && run.mode === 'air') {
      overlay = { kind: 'popup', id: 'dive' }; save.popups.dive = true; persist();
    }
    // occasional Release-now hint early
    run.hintT -= dt;
  }
  function collectStep(dt) {
    const magnetR = run.magnetT > 0 ? 330 + save.upgrades.magnetTime * 55 : 0;
    for (const b of bananas) {
      if (b.taken) continue;
      const dx = run.x - b.x, dy = (run.y - 10) - b.y, d = Math.hypot(dx, dy);
      if (magnetR && d < magnetR && d > 4) { b.magnet = true; }
      if (b.magnet && run.magnetT > 0) {
        const sp = 1150;
        b.x += dx / (d || 1) * sp * dt; b.y += dy / (d || 1) * sp * dt;
      }
      if (d < (b.big ? 62 : 52) && run.mode !== 'dead') {
        b.taken = true;
        const value = b.big ? 20 : run.world; // banana value x world (x2 in world 2...)
        run.bananas += value;
        save.stats.bananasTotal += value;
        run.combo++; run.comboT = 1.15;
        sfx(b.big ? 'bigBanana' : 'banana', { combo: Math.min(run.combo, 16) });
        burst(b.x, b.y, b.big ? 30 : 8, '#ffe95e');
        if (b.big) floater(b.x, b.y - 56, '+20', '#ffd93b', 46);
        else if (run.combo > 0 && run.combo % 10 === 0) floater(run.x, run.y - 96, run.combo + ' combo!', '#a5e84f', 34);
        checkMissions(false);
      }
    }
    for (const p of pickups) {
      if (p.taken) continue;
      if (Math.hypot(run.x - p.x, run.y - p.y) < 64 && run.mode !== 'dead') {
        p.taken = true;
        run.magnetT = 9 + save.upgrades.magnetTime * 3.5;
        sfx('powerup'); burst(p.x, p.y, 24, '#ff9a8a');
        floater(p.x, p.y - 60, 'Magnet!', '#ff8a7a', 38);
        if (!save.popups.magnet && !run.tutorial) { overlay = { kind: 'popup', id: 'magnet' }; save.popups.magnet = true; persist(); }
      }
    }
  }
  function updateCamera(dt) {
    const viewW = W / camScale(), viewH = H / camScale();
    const lookX = run.x - viewW * 0.34 + clamp(run.vx * 0.16, -60, 190);
    let lookY = run.y - viewH * 0.46 + clamp(run.vy * 0.07, -70, 90);
    lookY = clamp(lookY, -1380, -viewH + 64); // ground visible at bottom when low, clouds when high
    const k = 1 - Math.pow(0.0018, dt);
    run.camX += (lookX - run.camX) * k;
    run.camY += (lookY - run.camY) * (1 - Math.pow(0.004, dt));
    if (run.camX < -420 && !run.tutorial) run.camX = Math.max(run.camX, -420);
    generateUntil(run.camX + viewW + 2600);
  }
  function camScale() { return clamp(H / 760, 0.52, 1.35); }
  function sx(wx) { return (wx - run.camX) * camScale(); }
  function sy(wy) { return (wy - run.camY) * camScale(); }

  /* ---------------- background rendering ---------------- */
  function skyGradient(top, mid, bot) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // altitude 0 = ground forest, 1 = golden clouds
  function altitude() { return clamp((-run.camY - 620) / 620, 0, 1); }
  function drawWorldBackground(camX, camY, opts) {
    opts = opts || {};
    const theme = opts.theme || themeOf(run.world);
    const alt = opts.alt != null ? opts.alt : altitude();
    const dark = opts.dark || 0;
    if (theme === 'waterfall' && alt < 0.75) {
      skyGradient('#cdeef2', '#8fd0d8', '#4f9aa8');
      drawWaterfall(camX, camY, 1 - alt);
      // pyramid/statue silhouettes
      ctx.save(); ctx.globalAlpha = 0.5 * (1 - alt);
      ctx.fillStyle = '#3d6b66';
      for (let i = -1; i < 4; i++) {
        const idx = Math.floor(camX * 0.22 / 900) + i;
        const px = idx * 900 - camX * 0.22 + hash(idx * 3) * 260;
        const base = H * 0.52 - (camY + 640) * 0.10;
        ctx.beginPath(); ctx.moveTo(px - 190, base); ctx.lineTo(px - 60, base - 190); ctx.lineTo(px + 60, base - 190); ctx.lineTo(px + 190, base); ctx.closePath(); ctx.fill();
        ctx.fillRect(px - 46, base - 232, 92, 46);
        for (let sIdx = 0; sIdx < 4; sIdx++) ctx.fillRect(px - 150 + sIdx * 26, base - 40 - sIdx * 38, 300 - sIdx * 52, 12);
      }
      ctx.restore();
    } else {
      // warm sky -> teal mist
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, alt > 0.4 ? '#bfe6f7' : '#fdf0c0');
      g.addColorStop(0.38, alt > 0.4 ? '#fdf3cf' : '#eaf3c8');
      g.addColorStop(0.72, '#bfe3c0'); g.addColorStop(1, '#7fc79b');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // sun glow
      const sunX = W * 0.62 - (camX * 0.02 % 300), sunY = H * (0.30 - alt * 0.16);
      const sg = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, H * 0.62);
      sg.addColorStop(0, 'rgba(255,252,220,.95)'); sg.addColorStop(0.25, 'rgba(255,240,180,.55)'); sg.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
      // distant mountains
      ctx.save(); ctx.globalAlpha = 0.35 + alt * 0.4; ctx.fillStyle = '#7fa8b8';
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W + 160; x += 160) {
        const idx = Math.floor((x + camX * 0.10) / 160);
        const peak = H * (0.78 - alt * 0.22) - hash(idx * 7.3) * H * 0.20;
        ctx.lineTo(x, peak); ctx.lineTo(x + 80, peak + H * 0.10);
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    if (alt > 0.03 || theme !== 'waterfall') drawCloudLayer(camX, camY, alt, theme);
    if (theme === 'forest') drawForestLayers(camX, camY, alt, dark);
    else if (alt >= 0.75) drawForestLayers(camX, camY, alt, dark);
    if (dark) { ctx.fillStyle = 'rgba(8,34,30,' + dark + ')'; ctx.fillRect(0, 0, W, H); }
  }
  function drawCloudLayer(camX, camY, alt, theme) {
    // golden cloud banks; denser with altitude, always some warm puffs in sky
    const baseAlpha = theme === 'waterfall' ? alt : 0.35 + alt * 0.65;
    if (baseAlpha <= 0.02) return;
    for (let layer = 0; layer < 2; layer++) {
      const par = layer ? 0.42 : 0.20, sc = (layer ? 1.25 : 0.9) * U() * 1.6;
      const spacing = 560 * sc;
      const yBase = H * (layer ? 0.86 - alt * 0.30 : 0.30 - alt * 0.05) + (camY + 640) * (layer ? 0.30 : 0.10);
      ctx.save(); ctx.globalAlpha = baseAlpha * (layer ? 0.95 : 0.75);
      const start = Math.floor(camX * par / spacing) - 1;
      for (let i = start; i < start + Math.ceil(W / spacing) + 3; i++) {
        const x = i * spacing - camX * par + hash(i * 3.1 + layer) * 120;
        const y = yBase + hash(i * 5.7 + layer * 9) * H * 0.16 - H * 0.08;
        const spr = A.cloudSprite(Math.abs(i + layer) % 3);
        ctx.drawImage(spr, x - 240 * sc, y - 130 * sc, 480 * sc, 260 * sc);
      }
      ctx.restore();
    }
    if (alt > 0.55) { // sparkles in clouds
      ctx.save(); ctx.globalAlpha = (alt - 0.5) * 1.6;
      for (let i = 0; i < 26; i++) {
        const x = hash(i * 13.7 + Math.floor(camX / 900)) * W, y = hash(i * 7.9) * H * 0.8;
        A.sparkle(ctx, x, y, 7 + hash(i) * 9, time + i, 'rgba(255,246,200,.9)');
      }
      ctx.restore();
    }
  }
  function drawForestLayers(camX, camY, alt, dark) {
    const u = U();
    // far teal mist trunks + round canopy silhouettes
    const mistA = clamp(1 - alt * 1.15, 0, 1);
    if (mistA > 0.02) {
      ctx.save(); ctx.globalAlpha = mistA;
      const par = 0.30, spacing = 230;
      const groundY = (0 - camY) * camScale() * 0 + H * 1.02 + (camY + 640) * 0.34;
      const start = Math.floor(camX * par / spacing) - 1;
      for (let i = start; i < start + Math.ceil(W / spacing) + 3; i++) {
        const x = i * spacing - camX * par + hash(i * 1.7) * 90;
        const th = H * (0.62 + hash(i * 2.3) * 0.3);
        ctx.fillStyle = i % 2 ? 'rgba(46,110,92,.42)' : 'rgba(58,128,102,.38)';
        ctx.fillRect(x - 10 * u, groundY - th, 20 * u, th);
        ctx.save(); ctx.globalAlpha = mistA * 0.62;
        const fpw = (300 + hash(i) * 130) * u;
        ctx.drawImage(A.puffSprite(Math.abs(i) % 4, true), x - fpw / 2, groundY - th - fpw * 0.34, fpw, fpw * 0.83);
        ctx.restore();
      }
      // mist band
      const mg = ctx.createLinearGradient(0, H * 0.34, 0, H);
      mg.addColorStop(0, 'rgba(190,235,215,0)'); mg.addColorStop(0.6, 'rgba(170,225,205,.38)'); mg.addColorStop(1, 'rgba(140,205,185,.55)');
      ctx.fillStyle = mg; ctx.fillRect(0, H * 0.3, W, H * 0.7);
      // light rays
      ctx.globalAlpha = mistA * 0.16; ctx.fillStyle = '#fffbe0';
      for (let i = 0; i < 4; i++) {
        const rx = ((i * 430 - camX * 0.18) % (W + 500) + W + 500) % (W + 500) - 250;
        ctx.beginPath(); ctx.moveTo(rx, 0); ctx.lineTo(rx + 130 * u, 0); ctx.lineTo(rx + 330 * u, H); ctx.lineTo(rx + 90 * u, H); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // mid lime canopy puffs on thin trunks
    const par2 = 0.58, spacing2 = 430;
    const start2 = Math.floor(camX * par2 / spacing2) - 1;
    const baseY = H * 1.06 + (camY + 640) * 0.58;
    for (let i = start2; i < start2 + Math.ceil(W / spacing2) + 3; i++) {
      const x = i * spacing2 - camX * par2 + hash(i * 4.1) * 150;
      const topY = baseY - H * (0.52 + hash(i * 6.3) * 0.30);
      ctx.fillStyle = 'rgba(74,94,52,.85)';
      ctx.fillRect(x - 11 * u, topY + 60 * u, 22 * u, baseY - topY);
      const spr = A.puffSprite(Math.abs(i) % 4, hash(i * 8) < 0.35);
      const pw = (330 + hash(i * 9) * 130) * u * (1 + alt * 0.15);
      ctx.drawImage(spr, x - pw / 2, topY - pw * 0.30, pw, pw * 0.83);
      if (hash(i * 11) < 0.7) ctx.drawImage(A.puffSprite((Math.abs(i) + 1) % 4), x - pw * 0.72, topY + pw * 0.24, pw * 0.66, pw * 0.55);
    }
  }
  function drawWaterfall(camX, camY, alpha) {
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1);
    // vertical streak curtain
    const par = 0.35;
    for (let x = -40; x < W + 40; x += 26) {
      const idx = Math.floor((x + camX * par) / 26);
      const wob = Math.sin(time * 1.4 + idx * 1.7) * 5;
      ctx.fillStyle = idx % 3 === 0 ? 'rgba(230,250,252,.55)' : idx % 3 === 1 ? 'rgba(150,215,228,.45)' : 'rgba(110,190,210,.40)';
      ctx.fillRect(x + wob, 0, 15 + hash(idx) * 12, H);
    }
    ctx.fillStyle = 'rgba(240,255,255,.20)';
    for (let i = 0; i < 40; i++) {
      const x = (hash(i * 3.3) * (W + 200) - (camX * 0.5 % 200) + W) % (W + 200) - 100;
      const y = (hash(i * 7.1) * H + time * (140 + hash(i) * 160)) % H;
      ctx.fillRect(x, y, 3, 34 + hash(i * 2) * 40);
    }
    // mist at base
    const mg = ctx.createLinearGradient(0, H * 0.55, 0, H);
    mg.addColorStop(0, 'rgba(255,255,255,0)'); mg.addColorStop(1, 'rgba(255,255,255,.75)');
    ctx.fillStyle = mg; ctx.fillRect(0, H * 0.5, W, H * 0.5);
    ctx.restore();
  }
  function drawGround(camX, camY) {
    const gy = sy(0);
    if (gy > H + 160) return;
    const theme = themeOf(run.world);
    if (theme === 'waterfall') {
      // water surface
      const g = ctx.createLinearGradient(0, gy - 6, 0, H);
      g.addColorStop(0, '#9fe0ea'); g.addColorStop(0.25, '#4fb3c9'); g.addColorStop(1, '#247b96');
      ctx.fillStyle = g; ctx.fillRect(0, gy - 4, W, H - gy + 8);
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
      for (let i = 0; i < 26; i++) {
        const x = ((i * 173 - camX * 0.9) % (W + 220) + W + 220) % (W + 220) - 110;
        const y = gy + 12 + hash(i * 3) * Math.max(20, H - gy - 24);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 26, y - 5, x + 56, y); ctx.stroke();
      }
      // rocks + reeds + lily
      const spacing = 520, start = Math.floor(camX / spacing) - 1;
      for (let i = start; i < start + Math.ceil(W / spacing) + 3; i++) {
        const wx = i * spacing + hash(i * 5) * 260, x = sx(wx);
        if (hash(i * 7) < 0.75) ctx.drawImage(A.rockSprite(Math.abs(i) % 3), x - 95, gy - 62, 190, 134);
        ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        for (let rIdx = 0; rIdx < 6; rIdx++) {
          const rx = x + 120 + rIdx * 13, rh = 74 + hash(i * 13 + rIdx) * 66;
          ctx.beginPath(); ctx.moveTo(rx, gy + 16); ctx.quadraticCurveTo(rx + Math.sin(time * 1.6 + rIdx) * 7, gy + 16 - rh * 0.6, rx + Math.sin(time * 1.6 + rIdx) * 12, gy + 16 - rh); ctx.stroke();
        }
        if (hash(i * 17) < 0.6) {
          A.ell(ctx, x + 230, gy + 26, 34, 11); ctx.fillStyle = '#3fae5a'; ctx.fill();
          A.circ(ctx, x + 238, gy + 18, 8); ctx.fillStyle = '#ffb3d9'; ctx.fill();
        }
      }
      return;
    }
    // forest floor: dark soil + grass/fern strip
    const g = ctx.createLinearGradient(0, gy - 30, 0, H);
    g.addColorStop(0, '#2e6b34'); g.addColorStop(0.3, '#1e5228'); g.addColorStop(1, '#123a1e');
    ctx.fillStyle = g; ctx.fillRect(0, gy - 26, W, H - gy + 30);
    const spacing = 250, start = Math.floor(camX / spacing) - 1;
    for (let i = start; i < start + Math.ceil(W / spacing) + 3; i++) {
      const wx = i * spacing + hash(i * 3) * 60, x = sx(wx);
      const spr = A.grassSprite(Math.abs(i) % 3);
      const gw = 310 * camScale() + 90;
      ctx.drawImage(spr, x - gw / 2, gy - gw * 0.52, gw, gw * 0.57);
      if (hash(i * 19) < 0.30) ctx.drawImage(A.rockSprite(Math.abs(i) % 3), x + 60, gy - 58, 150, 106);
    }
  }
  function drawForegroundTrunks(camX, camY) {
    // thick brown fg trunks with spiral vine, sparse, parallax 1.0 (world-locked-ish)
    if (run.tutorial) return;
    const spacing = 1520, start = Math.floor(camX / spacing) - 1;
    const gy = sy(0);
    for (let i = start; i < start + Math.ceil(W / spacing) + 3; i++) {
      if (hash(i * 23.7) < 0.30) continue;
      const wx = i * spacing + hash(i * 5.1) * 420;
      const x = sx(wx);
      const wdt = (50 + hash(i * 7) * 26) * camScale() + 20;
      const topY = -H * 0.25 + (camY + 640) * 0.55;
      A.trunk(ctx, x, topY, Math.min(H + 40, gy + 30), wdt, Math.abs(i) * 7 + 3, true);
      // canopy puff at top of fg trunk when low
      if (altitude() < 0.55) {
        const pw = 400 * U();
        ctx.drawImage(A.puffSprite(Math.abs(i) % 4), x - pw / 2, topY - pw * 0.34, pw, pw * 0.83);
      }
    }
  }
  function drawBestSign() {
    if (save.best < 30 || run.tutorial) return;
    const wx = save.best * PX_M, x = sx(wx);
    if (x < -220 || x > W + 220) return;
    const gy = sy(0);
    const y = clamp(gy - 190 * camScale(), H * 0.3, H - 190);
    ctx.save();
    ctx.fillStyle = '#5a3a18'; ctx.fillRect(x - 7, y + 40, 14, Math.max(30, gy - y - 30));
    A.woodButton(ctx, x - 118, y - 52, 236, 104, 'YOUR BEST!\n' + save.best + ' m', { seed: 77, size: 34 });
    ctx.restore();
  }

  function drawPlayScene() {
    const shakeX = run.shake > 0 ? (Math.random() - 0.5) * run.shake : 0;
    const shakeY = run.shake > 0 ? (Math.random() - 0.5) * run.shake : 0;
    ctx.save(); ctx.translate(shakeX, shakeY);
    drawWorldBackground(run.camX, run.camY, {});
    // rainbow near world boundary in waterfall
    if (themeOf(run.world) === 'waterfall') {
      const bx = sx((run.world - 1) * WORLD_LEN * PX_M + 500);
      if (bx > -700 && bx < W + 700) A.rainbow(ctx, bx, sy(-40), 560 * camScale() + 160, 0.85);
    }
    drawGround(run.camX, run.camY);
    drawBestSign();
    // start rock
    if (!run.tutorial && run.camX < 900) {
      ctx.drawImage(A.rockSprite(0), sx(-60), sy(-178), 430, 304);
      A.trunk(ctx, sx(6), sy(-760), sy(10), 74, 31, true);
      const pw = 380 * U(); ctx.drawImage(A.puffSprite(0), sx(6) - pw / 2, sy(-760) - pw * 0.3, pw, pw * 0.83);
    }
    if (run.tutorial) {
      for (const rock of TUT_ROCKS) {
        const x = sx(rock.x);
        if (x < -520 || x > W + 520) continue;
        ctx.drawImage(A.rockSprite(1), x - rock.w / 2 - 60, sy(rock.top) - 66, rock.w + 120, (rock.w + 120) * 0.70);
        A.trunk(ctx, x - rock.w / 2 - 26, sy(-820), sy(10), 52, rock.x, true);
      }
    }
    // spiky plants
    for (const s of spikies) { const x = sx(s.x); if (x > -140 && x < W + 140) A.spikyPlant(ctx, x, sy(2), 74 * camScale() + 22, time); }
    // bananas
    for (const b of bananas) {
      if (b.taken) continue;
      const x = sx(b.x), y = sy(b.y);
      if (x < -90 || x > W + 90 || y < -90 || y > H + 90) continue;
      const bob = Math.sin(time * 3 + b.x * 0.02) * 4;
      if (b.big) { A.drawBanana(ctx, x, y + bob, 96, Math.sin(time * 2) * 0.18, true); A.sparkle(ctx, x + 34, y - 30 + bob, 15, time * 2); }
      else A.drawBanana(ctx, x, y + bob, 30 * camScale() + 9, Math.sin(time * 2.4 + b.x * 0.03) * 0.22);
    }
    // pickups
    for (const p of pickups) {
      if (p.taken) continue;
      const x = sx(p.x), y = sy(p.y) + Math.sin(time * 3) * 7;
      if (x < -90 || x > W + 90) continue;
      const g = ctx.createRadialGradient(x, y, 4, x, y, 62);
      g.addColorStop(0, 'rgba(255,200,180,.85)'); g.addColorStop(1, 'rgba(255,160,140,0)');
      ctx.fillStyle = g; A.circ(ctx, x, y, 62); ctx.fill();
      A.magnetIcon(ctx, x, y, 76);
    }
    // vines + anchors (resting vines diagonal down-left)
    for (const a of anchors) {
      const ax = sx(a.x), ay = sy(a.y);
      if (ax < -560 || ax > W + 560) continue;
      const isCurrent = run.anchor === a && run.mode === 'swing';
      if (!isCurrent) {
        const sway = Math.sin(time * 1.3 + a.sway) * 14;
        const ex = ax - a.len * 0.58 * camScale() + sway, ey = ay + a.len * 0.80 * camScale();
        A.vine(ctx, ax, ay + 8, ex, ey, sway * 0.5, time);
      }
      A.pegAnchor(ctx, ax, ay, 46 * camScale() + 15, a.leaf, time);
    }
    // falling rocks + warning
    for (const r of rocksFall) {
      const x = sx(r.x);
      if (r.warn > 0) {
        const y = clamp(sy(r.y), 46, H - 60);
        ctx.save(); ctx.globalAlpha = 0.55 + 0.45 * Math.sin(time * 14);
        A.text(ctx, '!', x, y, 44, '#ff5040', 'center', 'rgba(255,255,255,.9)');
        ctx.restore();
      } else {
        const y = sy(r.y);
        ctx.drawImage(A.rockSprite(2), x - r.r * 1.5, y - r.r * 1.05, r.r * 3, r.r * 2.1);
      }
    }
    drawForegroundTrunks(run.camX, run.camY);
    // particles
    for (const p of particles) {
      const x = sx(p.x), y = sy(p.y);
      ctx.save(); ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
      if (p.star) A.star(ctx, x, y, p.r * 1.7, p.t * 5, p.color);
      else { ctx.fillStyle = p.color; A.circ(ctx, x, y, p.r); ctx.fill(); }
      ctx.restore();
    }
    // current vine to monkey hand
    const mx = sx(run.x), my = sy(run.y);
    const ms = 30 * camScale() + 13; // monkey scale: ~6-8% of screen height
    if (run.mode === 'swing' && run.anchor) {
      A.vine(ctx, sx(run.anchor.x), sy(run.anchor.y) + 8, mx + Math.sin(-run.theta) * -ms * 0.1, my - ms * 0.95, 0, time);
    }
    // monkey
    let rot = 0;
    if (run.mode === 'swing') rot = -run.theta * 0.72;
    else if (run.mode === 'air') rot = clamp(Math.atan2(run.vy, Math.max(240, run.vx)) * 0.55, -0.65, 0.95);
    else if (run.mode === 'dead') rot = Math.min(1.4, run.deadT * 3);
    const diving = run.mode === 'air' && holding && run.vy > 260;
    if (run.stunT > 0 && Math.floor(time * 14) % 2 === 0) ctx.globalAlpha = 0.55;
    A.monkey(ctx, mx, my, ms, run.mode === 'stand' ? 'front' : 'side', {
      outfit: save.outfit, rot, phase: run.phase, air: run.mode === 'air',
      grip: run.mode === 'swing', dive: diving, wingsuit: save.upgrades.wingsuit > 0 && run.mode === 'air',
      grin: run.mode === 'dead' ? 0.1 : 0.8, blink: (time % 3.4) < 0.12
    });
    ctx.globalAlpha = 1;
    // magnet ring
    if (run.magnetT > 0) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,120,100,' + (0.35 + 0.25 * Math.sin(time * 6)) + ')'; ctx.lineWidth = 3.5;
      A.circ(ctx, mx, my, 74 + Math.sin(time * 5) * 8); ctx.stroke(); ctx.restore();
    }
    // floaters
    for (const f of floaters) A.text(ctx, f.str, sx(f.x), sy(f.y) - f.t * 74, f.size * camScale() + 10, f.color, 'center', 'rgba(70,40,8,.85)');
    ctx.restore();
    drawHUD();
    if (run.tutorial) drawTutorialHints();
    else drawEarlyHints();
  }
  function drawHUD() {
    const u = U();
    // top-right minimal: wooden pause, distance, bananas
    const px = W - 66 * u, py = 12 * u;
    A.woodButton(ctx, px, py, 54 * u, 54 * u, null, { seed: 41, icon: (c, cx, cy, s) => { c.fillStyle = '#fff3d6'; c.fillRect(cx - s * 0.20, cy - s * 0.26, s * 0.15, s * 0.52); c.fillRect(cx + s * 0.06, cy - s * 0.26, s * 0.15, s * 0.52); } });
    buttons.push({ x: px, y: py, w: 54 * u, h: 54 * u, action: 'pause' });
    A.text(ctx, Math.floor(run.dist) + ' m', W - 26 * u, py + 86 * u, 34 * u, '#fff', 'right', 'rgba(40,60,30,.75)');
    A.text(ctx, String(run.bananas), W - 62 * u, py + 124 * u, 32 * u, '#fff', 'right', 'rgba(40,60,30,.75)');
    A.drawBanana(ctx, W - 34 * u, py + 124 * u, 40 * u, 0.3);
    if (run.world > 1) A.text(ctx, 'World ' + run.world + '  ·  bananas x' + run.world, W - 26 * u, py + 158 * u, 21 * u, '#ffe9a8', 'right', 'rgba(40,60,30,.7)');
    if (run.magnetT > 0) {
      A.magnetIcon(ctx, W - 52 * u, H - 52 * u, 62 * u);
      ctx.save(); ctx.strokeStyle = '#ff6a55'; ctx.lineWidth = 5 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(W - 52 * u, H - 52 * u, 40 * u, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(run.magnetT / 14, 0, 1)); ctx.stroke(); ctx.restore();
    }
    if (toast && toast.t < 2.6) {
      const tw = Math.min(W * 0.8, A.textW(ctx, toast.text, 27 * u) + 110 * u);
      const ty = 18 * u + Math.sin(Math.min(1, toast.t * 3) * Math.PI * 0.5) * 6;
      ctx.save(); ctx.globalAlpha = clamp(2.6 - toast.t, 0, 1);
      A.woodButton(ctx, W / 2 - tw / 2, ty, tw, 58 * u, toast.text, { seed: 55, size: 27 * u, textDx: 24 * u });
      A.checkIcon(ctx, W / 2 - tw / 2 + 40 * u, ty + 29 * u, 34 * u);
      ctx.restore();
    }
  }
  function drawEarlyHints() {
    if (save.runs > 3 || run.dist > 90) return;
    const u = U();
    if (run.mode === 'stand') {
      A.text(ctx, 'Hold here', W * 0.80, H * 0.68, 40 * u, '#fff', 'center', 'rgba(60,40,20,.8)');
      A.finger(ctx, W * 0.80, H * 0.90, 92 * u, holding);
    } else if (run.mode === 'swing' && run.theta > 0.55 && run.omega > 0.6 && run.releaseHintShown < 3) {
      A.text(ctx, 'Release now!', W * 0.5, H * 0.30, 46 * u, '#ff6a55', 'center', 'rgba(255,255,255,.9)');
    }
  }
  function drawTutorialHints() {
    const u = U();
    // skip
    A.woodButton(ctx, 18 * u, 16 * u, 118 * u, 52 * u, 'SKIP', { seed: 61, size: 26 * u });
    buttons.push({ x: 18 * u, y: 16 * u, w: 118 * u, h: 52 * u, action: 'skipTutorial' });
    const stage = run.tutStage;
    if (run.tutMsgT > 0) A.text(ctx, run.tutMsg, W / 2, H * 0.24, 52 * u, '#fff', 'center', 'rgba(50,90,40,.85)');
    if (run.mode === 'stand') {
      const landX = stage === 0 ? sx(TUT_ROCKS[1].x) : stage === 1 ? sx(TUT_ROCKS[2].x) : sx(TUT_ROCKS[3].x);
      if (landX > 0 && landX < W) A.text(ctx, 'Land Here', clamp(landX, 130, W - 130), H * 0.40, 42 * u, '#fff', 'center', 'rgba(60,40,20,.75)');
      A.text(ctx, 'Hold here', W * 0.80, H * 0.68, 42 * u, '#fff', 'center', 'rgba(60,40,20,.8)');
      A.finger(ctx, W * 0.80, H * 0.92, 98 * u, holding);
      if (stage === 1) A.text(ctx, 'Two vines this time — hold again in the air!', W / 2, H * 0.16, 32 * u, '#fff', 'center', 'rgba(60,40,20,.75)');
      if (stage === 2) A.text(ctx, 'Release at the top of the swing to fly far!', W / 2, H * 0.16, 32 * u, '#fff', 'center', 'rgba(60,40,20,.75)');
    } else if (run.mode === 'swing') {
      // dotted trajectory preview
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)';
      let px = run.x, py = run.y, vx = run.vx, vy = run.vy;
      for (let i = 0; i < 26; i++) { vy += GRAV * 0.055; px += vx * 0.055; py += vy * 0.055; if (py > -30) break; A.circ(ctx, sx(px), sy(py), 5.5 - i * 0.1); ctx.fill(); }
      ctx.restore();
      if (run.theta > 0.35) A.text(ctx, stage === 2 ? 'Release now!' : 'Release Here', W * 0.44, H * 0.66, 44 * u, '#ff5a4a', 'center', 'rgba(255,255,255,.9)');
      else A.text(ctx, 'Hold', W * 0.48, H * 0.34, 42 * u, '#fff', 'center', 'rgba(60,40,20,.75)');
    } else if (run.mode === 'air' && stage >= 1) {
      A.text(ctx, 'Hold here', W * 0.80, H * 0.68, 42 * u, '#fff', 'center', 'rgba(60,40,20,.8)');
      A.finger(ctx, W * 0.80, H * 0.92, 98 * u, holding);
    }
  }

  /* ---------------- title / story ---------------- */
  function drawTitle() {
    const u = U();
    // bright canopy backdrop (static cam)
    drawWorldBackground(time * 14, -640, { theme: 'forest', alt: 0.12 });
    // big foreground canopy puffs bottom
    for (let i = 0; i < 6; i++) {
      const x = (i / 5) * W + Math.sin(time * 0.4 + i) * 8;
      const pw = W * 0.34;
      ctx.drawImage(A.puffSprite(i % 4), x - pw / 2, H - pw * 0.42, pw, pw * 0.83);
    }
    ctx.drawImage(A.grassSprite(0), -40, H - 92 * u, W * 0.4, 110 * u);
    ctx.drawImage(A.grassSprite(1), W * 0.62, H - 92 * u, W * 0.42, 110 * u);
    // vine from top right of logo, big monkey hanging
    const bob = Math.sin(time * 1.6) * 9 * u;
    const sway = Math.sin(time * 1.1) * 0.035;
    const monkeyX = W * 0.462, monkeyY = H * 0.505 + bob, ms = Math.min(H * 0.238, W * 0.165);
    ctx.save(); ctx.translate(monkeyX + ms * 1.04, -10); ctx.rotate(sway);
    ctx.strokeStyle = '#6d3c14'; ctx.lineWidth = 15 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(10 * u, monkeyY * 0.5, 0, monkeyY - ms * 0.58 + 10); ctx.stroke();
    ctx.strokeStyle = '#96602e'; ctx.lineWidth = 6 * u;
    ctx.beginPath(); ctx.moveTo(-4 * u, 0); ctx.quadraticCurveTo(5 * u, monkeyY * 0.5, -4 * u, monkeyY - ms * 0.58 + 10); ctx.stroke();
    ctx.restore();
    A.monkey(ctx, monkeyX, monkeyY, ms, 'front', { outfit: save.outfit, armUp: true, grin: 1, phase: time * 1.4, blink: (time % 3.8) < 0.12, rot: sway * 0.7 });
    // banana bunch bottom-left of monkey
    A.drawBanana(ctx, monkeyX - ms * 1.05, H * 0.90, 120 * u, 0.7);
    A.drawBanana(ctx, monkeyX - ms * 0.88, H * 0.93, 104 * u, 1.05);
    // logo top-center
    A.logo(ctx, W * 0.50, H * 0.168, Math.min(W / 1280, H / 720) * 1.02);
    // bank pill top-right
    A.bankPill(ctx, W - 252 * u, 18 * u, 232 * u, 56 * u, Math.round(bankDisplay), false);
    if (save.best > 0) A.text(ctx, 'Best: ' + save.best + ' m', W - 30 * u, 104 * u, 26 * u, '#fff', 'right', 'rgba(50,80,40,.8)');
    // PLAY bottom-center
    const pw2 = 320 * u, ph2 = 132 * u, px = W / 2 - pw2 / 2, py = H - ph2 - 42 * u + Math.sin(time * 2.2) * 4 * u;
    A.woodButton(ctx, px, py, pw2, ph2, 'PLAY', { seed: 101, leaf: true, size: 76 * u });
    buttons.push({ x: px, y: py, w: pw2, h: ph2, action: 'play' });
    // gear bottom-left
    const gs = 132 * u;
    A.woodButton(ctx, 44 * u, H - gs - 46 * u, gs, gs * 0.86, null, { seed: 103, icon: (c, cx, cy, s) => A.gearIcon(c, cx, cy, s * 0.92) });
    buttons.push({ x: 44 * u, y: H - gs - 46 * u, w: gs, h: gs * 0.86, action: 'settings' });
    // right stacked signs
    const sw = 228 * u, sh = 104 * u, sxr = W - sw - 52 * u;
    A.woodButton(ctx, sxr, H * 0.52, sw, sh, 'GET\nBANANAS', { seed: 107, size: 40 * u });
    A.drawBanana(ctx, sxr + sw * 0.90, H * 0.52 + sh * 0.30, 56 * u, 0.5);
    buttons.push({ x: sxr, y: H * 0.52, w: sw, h: sh, action: 'shop' });
    A.woodButton(ctx, sxr, H * 0.52 + sh + 26 * u, sw, sh, 'MISSIONS', { seed: 109, size: 40 * u });
    buttons.push({ x: sxr, y: H * 0.52 + sh + 26 * u, w: sw, h: sh, action: 'missions' });
    A.text(ctx, 'Hold to grab · Release to fly', W / 2, H - 18 * u, 21 * u, 'rgba(255,255,255,.92)', 'center', 'rgba(40,70,35,.7)');
  }
  function drawStory() {
    const u = U();
    drawWorldBackground(300, -640, { theme: 'forest', alt: 0, dark: 0.42 });
    // rocks
    ctx.drawImage(A.rockSprite(0), W * 0.02, H * 0.34, W * 0.30, W * 0.21);
    ctx.drawImage(A.rockSprite(2), W * 0.66, H * 0.48, W * 0.32, W * 0.22);
    ctx.drawImage(A.rockSprite(1), W * 0.28, H * 0.62, W * 0.52, W * 0.36);
    A.trunk(ctx, W * 0.06, -40, H, 84 * u, 17, true);
    A.trunk(ctx, W * 0.94, -40, H, 88 * u, 19, true);
    ctx.drawImage(A.grassSprite(2), -30, H - 110 * u, W * 0.5, 130 * u);
    ctx.drawImage(A.grassSprite(0), W * 0.55, H - 110 * u, W * 0.5, 130 * u);
    // thought bubble with banana bunch
    const bx = W * 0.52, by = H * 0.235 + Math.sin(time * 1.8) * 6 * u;
    ctx.save();
    ctx.fillStyle = 'rgba(255,246,248,.96)'; ctx.strokeStyle = 'rgba(230,200,210,.9)'; ctx.lineWidth = 3;
    for (const b of [[0, 0, 118], [-96, 20, 76], [98, 18, 80], [-50, -50, 82], [54, -52, 86], [0, 42, 88]]) {
      A.circ(ctx, bx + b[0] * u, by + b[1] * u, b[2] * u); ctx.fill();
    }
    // banana bunch inside
    for (let i = 0; i < 9; i++) {
      const a = -0.9 + i * 0.22;
      A.drawBanana(ctx, bx + Math.sin(a) * 70 * u, by - 34 * u + Math.abs(Math.sin(a)) * 18 * u, 80 * u, a + 0.4);
    }
    A.circ(ctx, bx - 128 * u, by + 150 * u, 24 * u); ctx.fill();
    A.circ(ctx, bx - 176 * u, by + 196 * u, 15 * u); ctx.fill();
    ctx.restore();
    // girl + hero on rock
    const gs = Math.min(H * 0.215, W * 0.125);
    A.monkey(ctx, W * 0.395, H * 0.50 + Math.sin(time * 2) * 4 * u, gs, 'front', { girl: true, grin: 0.55, blink: (time % 3.1) < 0.12, phase: time });
    A.monkey(ctx, W * 0.595, H * 0.565 + Math.sin(time * 2 + 1) * 4 * u, gs * 1.04, 'front', { outfit: save.outfit, grin: 0.25, holdBananas: true, phase: time });
    A.drawBanana(ctx, W * 0.595, H * 0.565 + gs * 1.30, 72 * u, 0.8);
    A.text(ctx, 'She dreams of a mountain of bananas…', W / 2, H * 0.845, 30 * u, '#fff', 'center', 'rgba(20,50,40,.85)');
    A.text(ctx, 'Tap to Continue', W / 2, H * 0.925, 42 * u, '#fff', 'center', 'rgba(20,50,40,.9)');
    // skip
    A.woodButton(ctx, W - 150 * u, 18 * u, 126 * u, 54 * u, 'SKIP', { seed: 113, size: 27 * u });
    buttons.push({ x: W - 150 * u, y: 18 * u, w: 126 * u, h: 54 * u, action: 'storySkip' });
  }

  function panelRect(wFrac, hFrac) {
    const w = Math.min(W * wFrac, 1080), h = Math.min(H * hFrac, 640);
    return { x: W / 2 - w / 2, y: H / 2 - h / 2 + H * 0.015, w, h };
  }
  function drawContinue() {
    drawPlaySceneFrozen();
    const u = U(), p = panelRect(0.72, 0.82);
    const slide = clamp(stateT * 3.2, 0, 1), ease = 1 - Math.pow(1 - slide, 3);
    ctx.save(); ctx.translate(0, (1 - ease) * H * 0.5);
    A.parchment(ctx, p.x, p.y, p.w, p.h, 31);
    // wooden restart top-right of panel
    const rs = 92 * u;
    A.woodButton(ctx, p.x + p.w - rs - 18 * u, p.y - 26 * u, rs, rs * 0.88, null, { seed: 127, icon: (c, cx, cy, s) => A.restartIcon(c, cx, cy, s * 0.95) });
    buttons.push({ x: p.x + p.w - rs - 18 * u, y: p.y - 26 * u, w: rs, h: rs * 0.88, action: 'restartRun' });
    const free = run.continuesUsed === 0 && save.bank < 50;
    const extraLife = save.single.extraLife > 0;
    const costLabel = extraLife ? 'Extra Life — free!' : free ? 'First one is FREE!' : '50 bananas';
    const cx = p.x + p.w * 0.30;
    // Continue row
    const rowY = p.y + p.h * 0.40;
    A.filmIcon(ctx, cx, rowY, 104 * u);
    A.text(ctx, 'Continue swinging', cx + 92 * u, rowY - 22 * u, 40 * u, '#6d4a26', 'left');
    A.text(ctx, costLabel, cx + 92 * u, rowY + 26 * u, 29 * u, '#96702f', 'left');
    A.drawBanana(ctx, cx + 92 * u + A.textW(ctx, costLabel, 29 * u) + 26 * u, rowY + 26 * u, 40 * u, 0.3);
    buttons.push({ x: p.x + p.w * 0.14, y: rowY - 62 * u, w: p.w * 0.72, h: 124 * u, action: 'continue' });
    // End game row
    const rowY2 = p.y + p.h * 0.66;
    A.giftIcon(ctx, cx, rowY2, 92 * u);
    A.text(ctx, 'End game', cx + 92 * u, rowY2 - 16 * u, 40 * u, '#6d4a26', 'left');
    A.text(ctx, 'See your results & shop', cx + 92 * u, rowY2 + 28 * u, 27 * u, '#96702f', 'left');
    buttons.push({ x: p.x + p.w * 0.14, y: rowY2 - 58 * u, w: p.w * 0.72, h: 116 * u, action: 'endGame' });
    // banana total count-up
    A.bankPill(ctx, p.x + p.w / 2 - 130 * u, p.y + p.h - 96 * u, 260 * u, 58 * u, Math.round(bankDisplay), false);
    A.text(ctx, Math.floor(run.dist) + ' m  ·  ' + run.bananas + ' bananas this run', p.x + p.w / 2, p.y + 74 * u, 32 * u, '#6d4a26', 'center');
    ctx.restore();
  }
  function drawPlaySceneFrozen() {
    // render world behind panels without HUD buttons duplication
    const savedButtons = buttons;
    drawWorldBackground(run.camX, run.camY, {});
    drawGround(run.camX, run.camY);
    for (const a of anchors) {
      const ax = sx(a.x), ay = sy(a.y);
      if (ax < -560 || ax > W + 560) continue;
      A.vine(ctx, ax, ay + 8, ax - a.len * 0.58 * camScale(), ay + a.len * 0.80 * camScale(), 0, time);
      A.pegAnchor(ctx, ax, ay, 46 * camScale() + 15, a.leaf, time);
    }
    for (const b of bananas) {
      if (b.taken) continue;
      const x = sx(b.x), y = sy(b.y);
      if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
      A.drawBanana(ctx, x, y, b.big ? 84 : 38 * camScale() + 14, 0.2, b.big);
    }
    drawForegroundTrunks(run.camX, run.camY);
    buttons = savedButtons;
    // HUD numbers top-right like reference
    const u = U();
    A.text(ctx, Math.floor(run.dist) + ' m', W - 26 * u, 44 * u, 34 * u, '#fff', 'right', 'rgba(40,60,30,.75)');
    A.text(ctx, String(run.bananas), W - 62 * u, 84 * u, 32 * u, '#fff', 'right', 'rgba(40,60,30,.75)');
    A.drawBanana(ctx, W - 34 * u, 84 * u, 40 * u, 0.3);
  }
  function shopIcon(ctx, id, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    if (id === 'fertilizer') {
      A.rr(ctx, -s * 0.42, -s * 0.42, s * 0.84, s * 0.84, 10);
      const g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.4); g.addColorStop(0, '#bfe8a8'); g.addColorStop(1, '#6fbf5a');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#3f7d32'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#2c6fd6'; ctx.beginPath(); ctx.moveTo(-s * 0.30, -s * 0.12); ctx.lineTo(0, -s * 0.38); ctx.lineTo(s * 0.30, -s * 0.12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, s * 0.34); ctx.quadraticCurveTo(0, s * 0.05, 0, -s * 0.10); ctx.stroke();
      ctx.fillStyle = '#57c93a';
      for (const dir of [-1, 1]) { ctx.save(); ctx.translate(0, s * 0.02); ctx.rotate(dir * 0.8); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.16, -s * 0.10, s * 0.32, 0); ctx.quadraticCurveTo(s * 0.16, s * 0.10, 0, 0); ctx.fill(); ctx.restore(); }
    } else if (id === 'wingsuit') {
      A.monkey(ctx, 0, -s * 0.18, s * 0.34, 'side', { wingsuit: true, grin: 0.7, phase: 1 });
    } else if (id === 'boost') {
      A.star(ctx, 0, 0, s * 0.42, 0.3, '#ffd93b');
      ctx.strokeStyle = '#f06414'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
      for (const dy of [-0.22, 0, 0.22]) { ctx.beginPath(); ctx.moveTo(-s * 0.44, s * dy); ctx.lineTo(-s * 0.16, s * dy); ctx.stroke(); }
    } else if (id === 'magnetTime') A.magnetIcon(ctx, 0, 0, s * 0.92);
    else if (id === 'headStart') { A.text(ctx, '60m', 0, 2, s * 0.44, '#fff', 'center', 'rgba(90,55,15,.9)'); A.drawBanana(ctx, s * 0.3, -s * 0.3, s * 0.5, 0.4); }
    else if (id === 'extraLife') {
      ctx.fillStyle = '#f04a5e'; ctx.strokeStyle = '#b81f38'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, s * 0.36);
      ctx.bezierCurveTo(-s * 0.55, -s * 0.02, -s * 0.34, -s * 0.44, 0, -s * 0.20);
      ctx.bezierCurveTo(s * 0.34, -s * 0.44, s * 0.55, -s * 0.02, 0, s * 0.36); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; A.ell(ctx, -s * 0.16, -s * 0.16, s * 0.11, s * 0.07, -0.6); ctx.fill();
    } else if (id === 'rocket') {
      ctx.rotate(0.7);
      const g = ctx.createLinearGradient(-s * 0.2, 0, s * 0.2, 0); g.addColorStop(0, '#dfe7ee'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#aebac2');
      ctx.fillStyle = g; ctx.strokeStyle = '#6d7a84'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.46); ctx.quadraticCurveTo(s * 0.24, -s * 0.1, s * 0.20, s * 0.26); ctx.lineTo(-s * 0.20, s * 0.26); ctx.quadraticCurveTo(-s * 0.24, -s * 0.1, 0, -s * 0.46); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e83a2e';
      ctx.beginPath(); ctx.moveTo(-s * 0.20, s * 0.10); ctx.lineTo(-s * 0.40, s * 0.40); ctx.lineTo(-s * 0.18, s * 0.40); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.20, s * 0.10); ctx.lineTo(s * 0.40, s * 0.40); ctx.lineTo(s * 0.18, s * 0.40); ctx.closePath(); ctx.fill();
      A.circ(ctx, 0, -s * 0.08, s * 0.11); ctx.fillStyle = '#7ec8f7'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffb03a'; ctx.beginPath(); ctx.moveTo(-s * 0.13, s * 0.40); ctx.quadraticCurveTo(0, s * 0.72, s * 0.13, s * 0.40); ctx.closePath(); ctx.fill();
    } else { // outfits: monkey head wearing it
      A.monkey(ctx, 0, -s * 0.10, s * 0.40, 'front', { outfit: id, grin: 0.85, phase: 1 });
    }
    ctx.restore();
  }
  function drawShop() {
    const u = U();
    // brown/tan background
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#9a7a52'); g.addColorStop(1, '#7d5f3a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.fillStyle = 'rgba(90,64,36,.25)';
    for (let i = 0; i < 500; i++) { A.circ(ctx, hash(i * 3.1) * W, hash(i * 7.7) * H, 1.6); ctx.fill(); }
    ctx.restore();
    // vertical divider like reference
    const divX = W * 0.635;
    ctx.fillStyle = 'rgba(70,48,24,.55)'; ctx.fillRect(divX, 0, 4, H);
    // header: distance + bananas top-left/center
    A.text(ctx, lastRun.dist + ' m', W * 0.295, 58 * u, 52 * u, lastRun.newBest ? '#ffe95e' : '#fff', 'center', 'rgba(90,60,25,.65)');
    if (lastRun.newBest) A.text(ctx, 'NEW BEST!', W * 0.295, 104 * u, 26 * u, '#ffe95e', 'center', 'rgba(90,60,25,.8)');
    A.text(ctx, String(lastRun.bananas), W * 0.285, (lastRun.newBest ? 142 : 118) * u, 44 * u, '#fff', 'center', 'rgba(90,60,25,.65)');
    A.drawBanana(ctx, W * 0.285 + A.textW(ctx, String(lastRun.bananas), 44 * u) / 2 + 30 * u, (lastRun.newBest ? 142 : 118) * u, 52 * u, 0.3);
    // GET BANANAS wooden logo top-center
    A.woodButton(ctx, W * 0.455, 22 * u, 218 * u, 128 * u, 'GET\nBANANAS', { seed: 131, size: 42 * u });
    A.drawBanana(ctx, W * 0.455 + 196 * u, 66 * u, 60 * u, 0.55);
    // bank pill top-right with green +
    A.bankPill(ctx, W - 292 * u, 26 * u, 262 * u, 60 * u, Math.round(bankDisplay), true);
    buttons.push({ x: W - 70 * u, y: 18 * u, w: 64 * u, h: 76 * u, action: 'bankPlus' });
    // double bananas banner (working toggle)
    const bx = W * 0.185, bw = W * 0.415, by = 178 * u, bh = 86 * u;
    ctx.save();
    A.rr(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = save.doubleNext ? '#5a7d2e' : '#5d4226'; ctx.fill();
    ctx.strokeStyle = save.doubleNext ? '#a5e84f' : 'rgba(255,230,190,.35)'; ctx.lineWidth = 3; ctx.stroke();
    A.filmIcon(ctx, bx + 52 * u, by + bh / 2, 78 * u);
    A.text(ctx, save.doubleNext ? 'Double bananas ON for next run!' : 'Double bananas in next run', bx + 104 * u, by + bh / 2 - 18 * u, 27 * u, '#fff3d6', 'left');
    A.text(ctx, save.doubleNext ? 'Tap to turn off (refund)' : 'Costs 60 bananas — tap to turn on', bx + 104 * u, by + bh / 2 + 20 * u, 23 * u, '#e8cf9e', 'left');
    ctx.restore();
    buttons.push({ x: bx, y: by, w: bw, h: bh, action: 'doubleToggle' });
    // scrollable list
    const listX = W * 0.185, listW = W * 0.415, listY = 282 * u, listH = H - listY - 18 * u;
    ctx.save(); ctx.beginPath(); ctx.rect(listX - 8, listY - 6, listW + 16, listH + 12); ctx.clip();
    let cy = listY - shopScroll;
    const rowH = 96 * u;
    for (const it of SHOP) {
      if (it.section) {
        if (cy + 52 * u > listY - 60 && cy < listY + listH + 60) {
          A.rr(ctx, listX, cy + 6 * u, listW, 46 * u, 8);
          const sg = ctx.createLinearGradient(listX, cy, listX, cy + 52 * u); sg.addColorStop(0, '#e3c491'); sg.addColorStop(1, '#c8a468');
          ctx.fillStyle = sg; ctx.fill();
          A.text(ctx, it.section, listX + listW / 2, cy + 29 * u, 26 * u, '#fff8e8', 'center', 'rgba(120,84,36,.8)');
        }
        cy += 60 * u; continue;
      }
      const infoH = infoOpen === it.id ? 62 * u : 0;
      if (cy + rowH + infoH > listY - 80 && cy < listY + listH + 80) drawShopRow(it, listX, cy, listW, rowH, u);
      cy += rowH + 14 * u + infoH;
    }
    ctx.restore();
    shopContentH = cy + shopScroll - listY;
    // scrollbar
    if (shopContentH > listH) {
      const sbH = Math.max(50, listH * listH / shopContentH);
      const sbY = listY + (listH - sbH) * clamp(shopScroll / (shopContentH - listH), 0, 1);
      A.rr(ctx, listX + listW + 14 * u, sbY, 9 * u, sbH, 5); ctx.fillStyle = 'rgba(255,240,210,.65)'; ctx.fill();
    }
    // missions column right
    drawShopMissions(divX, u);
    // restart + play bottom-right
    const bs = 104 * u;
    A.woodButton(ctx, W - bs * 2 - 64 * u, H - bs - 36 * u, bs, bs * 0.92, null, { seed: 137, icon: (c, cx, cy2, s) => A.restartIcon(c, cx, cy2, s) });
    buttons.push({ x: W - bs * 2 - 64 * u, y: H - bs - 36 * u, w: bs, h: bs * 0.92, action: 'restartRun' });
    A.woodButton(ctx, W - bs - 40 * u, H - bs - 36 * u, bs, bs * 0.92, null, { seed: 139, icon: (c, cx, cy2, s) => A.playTri(c, cx, cy2, s * 1.05) });
    buttons.push({ x: W - bs - 40 * u, y: H - bs - 36 * u, w: bs, h: bs * 0.92, action: 'play' });
    // home (title) small top-left
    A.woodButton(ctx, 22 * u, 22 * u, 104 * u, 62 * u, 'HOME', { seed: 149, size: 27 * u });
    buttons.push({ x: 22 * u, y: 22 * u, w: 104 * u, h: 62 * u, action: 'home' });
  }
  let shopContentH = 0;
  function drawShopRow(it, x, y, w, h, u) {
    const price = itemPrice(it);
    const owned = it.kind === 'outfit' && save.outfits[it.id];
    const inUse = it.kind === 'outfit' && save.outfit === it.id;
    const maxed = it.kind === 'upgrade' && save.upgrades[it.id] >= 5;
    ctx.save();
    A.rr(ctx, x, y, w, h, 14);
    const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#6b4a2a'); g.addColorStop(1, '#54381e');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(255,230,190,.28)'; ctx.lineWidth = 2.5; ctx.stroke();
    // icon tile + price under
    A.rr(ctx, x + 12 * u, y + 10 * u, 76 * u, 76 * u, 10);
    ctx.fillStyle = 'rgba(255,244,214,.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,230,190,.4)'; ctx.stroke();
    shopIcon(ctx, it.id, x + 50 * u, y + 42 * u, 66 * u);
    if (price != null && !owned) {
      A.text(ctx, String(price), x + 42 * u, y + h - 15 * u, 21 * u, '#ffe9a8', 'center', 'rgba(60,38,12,.8)');
      A.drawBanana(ctx, x + 42 * u + A.textW(ctx, String(price), 21 * u) / 2 + 15 * u, y + h - 15 * u, 26 * u, 0.3);
    } else if (it.kind === 'single' && save.single[it.id] > 0) {
      A.text(ctx, 'x' + save.single[it.id] + ' ready', x + 50 * u, y + h - 15 * u, 20 * u, '#a5e84f', 'center', 'rgba(60,38,12,.8)');
    }
    A.text(ctx, it.name, x + 104 * u, y + 30 * u, 29 * u, '#fff3d6', 'left');
    // level pips / count
    if (it.kind === 'upgrade') {
      for (let i = 0; i < 5; i++) {
        A.rr(ctx, x + 104 * u + i * 30 * u, y + 52 * u, 24 * u, 13 * u, 4);
        ctx.fillStyle = i < save.upgrades[it.id] ? '#8ce84f' : 'rgba(255,240,210,.22)'; ctx.fill();
      }
      A.text(ctx, 'Lv ' + save.upgrades[it.id], x + 104 * u + 162 * u, y + 59 * u, 21 * u, '#e8cf9e', 'left');
    } else if (it.kind === 'single') {
      A.text(ctx, save.single[it.id] > 0 ? 'Ready for next run' : 'One-time boost', x + 104 * u, y + 60 * u, 22 * u, '#e8cf9e', 'left');
    } else {
      A.text(ctx, inUse ? 'Wearing it now' : owned ? 'Owned — tap IN USE to wear' : 'Outfit', x + 104 * u, y + 60 * u, 22 * u, '#e8cf9e', 'left');
    }
    // info button (small circle)
    A.circ(ctx, x + w - 196 * u, y + 26 * u, 16 * u);
    ctx.fillStyle = 'rgba(255,244,214,.9)'; ctx.fill();
    A.text(ctx, 'i', x + w - 196 * u, y + 27 * u, 24 * u, '#6d4a26', 'center');
    buttons.push({ x: x + w - 216 * u, y: y + 4 * u, w: 42 * u, h: 44 * u, action: 'info:' + it.id });
    // green Buy / Equip / IN USE / MAX button
    const bw = 158 * u, bh = 58 * u, bx = x + w - bw - 16 * u, by = y + h / 2 - bh / 2 + 8 * u;
    const label = maxed ? 'MAX' : inUse ? 'IN USE' : owned ? 'Equip' : 'Buy';
    const afford = price == null || owned || save.bank >= price;
    A.rr(ctx, bx, by, bw, bh, 12);
    const bg2 = ctx.createLinearGradient(bx, by, bx, by + bh);
    if (inUse) { bg2.addColorStop(0, '#ffd93b'); bg2.addColorStop(1, '#f0a81c'); }
    else if (!maxed) { bg2.addColorStop(0, '#8ce84f'); bg2.addColorStop(1, '#37b93f'); }
    else { bg2.addColorStop(0, '#9aa58e'); bg2.addColorStop(1, '#6f7d63'); }
    ctx.fillStyle = bg2; ctx.fill(); ctx.strokeStyle = '#eaffea'; ctx.lineWidth = 3; ctx.stroke();
    // grass texture lines on green button
    ctx.save(); A.rr(ctx, bx, by, bw, bh, 12); ctx.clip();
    ctx.strokeStyle = 'rgba(20,90,30,.35)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 12; i++) { const gx = bx + 8 + i * bw / 12; ctx.beginPath(); ctx.moveTo(gx, by + bh); ctx.quadraticCurveTo(gx + 4, by + bh * 0.5, gx + (i % 2 ? 8 : -4), by + 6); ctx.stroke(); }
    ctx.restore();
    A.text(ctx, label, bx + bw / 2, by + bh / 2 + 1, 30 * u, '#fff', 'center', 'rgba(25,90,35,.75)');
    buttons.push({ x: bx, y: by, w: bw, h: bh, action: 'buy:' + it.id });
    ctx.restore();
    if (infoOpen === it.id) {
      ctx.save();
      A.rr(ctx, x + 6 * u, y + h + 4 * u, w - 12 * u, 56 * u, 10);
      ctx.fillStyle = 'rgba(255,243,214,.96)'; ctx.fill(); ctx.strokeStyle = '#a87f42'; ctx.lineWidth = 2.5; ctx.stroke();
      wrapText(it.desc, x + 22 * u, y + h + 22 * u, w - 44 * u, 23 * u, '#6d4a26', 'left');
      ctx.restore();
    }
  }
  function wrapText(str, x, y, maxW, size, color, align) {
    const words = str.split(' '); let line = '', ly = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (A.textW(ctx, test, size, 700) > maxW && line) { A.text(ctx, line, x, ly, size, color, align, null, 700); line = word; ly += size * 1.18; }
      else line = test;
    }
    if (line) A.text(ctx, line, x, ly, size, color, align, null, 700);
    return ly - y + size;
  }
  function drawShopMissions(divX, u) {
    const x = divX + 34 * u, w = W - x - 36 * u;
    A.text(ctx, 'MISSIONS', x + w / 2, 132 * u, 34 * u, '#fff3d6', 'center', 'rgba(90,60,25,.7)');
    let cy = 168 * u;
    for (const m of save.missions) {
      const def = MISSION_POOL[m.pool], prog = missionProgress(m);
      ctx.save();
      A.rr(ctx, x, cy, w, 104 * u, 14);
      ctx.fillStyle = m.done ? 'rgba(90,125,46,.92)' : 'rgba(84,56,30,.92)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,190,.35)'; ctx.lineWidth = 2.5; ctx.stroke();
      if (m.isNew && !m.done) {
        ctx.save(); ctx.translate(x + 34 * u, cy + 24 * u); ctx.rotate(-0.28);
        A.text(ctx, 'NEW!', 0, 0, 24 * u, '#ffe95e', 'center', 'rgba(120,70,10,.9)'); ctx.restore();
      }
      wrapText(def.text, x + 66 * u, cy + 34 * u, w - 156 * u, 24 * u, '#fff3d6', 'left');
      // progress bar
      const barW = w - 130 * u;
      A.rr(ctx, x + 20 * u, cy + 76 * u, barW, 14 * u, 7); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
      A.rr(ctx, x + 20 * u, cy + 76 * u, Math.max(14 * u, barW * prog / def.target), 14 * u, 7); ctx.fillStyle = '#8ce84f'; ctx.fill();
      A.text(ctx, prog + '/' + def.target, x + 26 * u + barW, cy + 83 * u, 20 * u, '#e8cf9e', 'left');
      A.drawBanana(ctx, x + w - 52 * u, cy + 34 * u, 44 * u, 0.3);
      A.text(ctx, '+' + def.reward, x + w - 52 * u, cy + 68 * u, 24 * u, '#ffe9a8', 'center', 'rgba(60,38,12,.8)');
      if (m.done) A.checkIcon(ctx, x + w - 52 * u, cy + 34 * u, 52 * u);
      ctx.restore();
      cy += 118 * u;
    }
    A.woodButton(ctx, x + w / 2 - 130 * u, cy + 2 * u, 260 * u, 64 * u, 'ALL MISSIONS', { seed: 151, size: 29 * u });
    buttons.push({ x: x + w / 2 - 130 * u, y: cy + 2 * u, w: 260 * u, h: 64 * u, action: 'missions' });
  }
  function drawMissions() {
    // backdrop: waterfall scene like reference
    const savedWorld = run.world; run.world = 2;
    drawWorldBackground(time * 10, -640, { theme: 'waterfall', alt: 0 });
    run.world = savedWorld;
    // water strip at bottom
    (function(){ const gy=H*0.86; const g=ctx.createLinearGradient(0,gy,0,H); g.addColorStop(0,'#9fe0ea'); g.addColorStop(1,'#247b96'); ctx.fillStyle=g; ctx.fillRect(0,gy,W,H-gy); ctx.strokeStyle='rgba(255,255,255,.7)'; ctx.lineWidth=3; for(let i=0;i<22;i++){ const x=((i*197-time*40)%(W+200)+W+200)%(W+200)-100; const y=gy+14+hash(i*3)*(H-gy-24); ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+26,y-5,x+56,y); ctx.stroke(); } })();
    const u = U(), p = panelRect(0.68, 0.84);
    A.parchment(ctx, p.x, p.y, p.w, p.h, 37);
    A.text(ctx, 'MISSIONS', p.x + p.w / 2, p.y + 66 * u, 44 * u, '#6d4a26', 'center');
    let cy = p.y + 140 * u;
    for (const m of save.missions) {
      const def = MISSION_POOL[m.pool], prog = missionProgress(m);
      const left = def.target - prog;
      if (m.justClaimed) {
        A.checkIcon(ctx, p.x + 110 * u, cy, 44 * u);
        A.text(ctx, m.justClaimed.text, p.x + 150 * u, cy - 14 * u, 30 * u, '#4a7d2e', 'left');
        A.drawBanana(ctx, p.x + 150 * u, cy + 26 * u, 38 * u, 0.3);
        A.text(ctx, '+' + m.justClaimed.reward + ' collected!', p.x + 182 * u, cy + 26 * u, 26 * u, '#96702f', 'left');
      } else {
        if (m.isNew) {
          ctx.save(); ctx.translate(p.x + 104 * u, cy - 8 * u); ctx.rotate(-0.3);
          A.text(ctx, 'NEW!', 0, 0, 30 * u, '#f0a81c', 'center', 'rgba(120,70,10,.85)'); ctx.restore();
        }
        const label = def.text + (def.stat === 'bananasTotal' && left > 0 ? ' (' + left + ' left).' : '');
        A.text(ctx, label, p.x + 150 * u, cy - 14 * u, 30 * u, m.done ? '#4a7d2e' : '#8a6a1e', 'left');
        // progress slots
        const slots = 3, filled = Math.round(prog / def.target * slots);
        for (let i = 0; i < slots; i++) {
          A.drawBanana(ctx, p.x + 170 * u + i * 54 * u, cy + 30 * u, 44 * u, 0.3);
          if (i >= filled) { ctx.save(); ctx.globalAlpha = 0.45; ctx.restore(); }
        }
        ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#8a7a5a';
        for (let i = filled; i < slots; i++) { A.circ(ctx, p.x + 170 * u + i * 54 * u, cy + 30 * u, 20 * u); ctx.fill(); }
        ctx.restore();
        A.text(ctx, prog + ' / ' + def.target, p.x + 170 * u + slots * 54 * u + 16 * u, cy + 30 * u, 25 * u, '#96702f', 'left');
        A.drawBanana(ctx, p.x + p.w - 150 * u, cy + 4 * u, 46 * u, 0.3);
        A.text(ctx, '+' + def.reward, p.x + p.w - 104 * u, cy + 4 * u, 28 * u, '#8a6a1e', 'left');
        if (m.done) A.checkIcon(ctx, p.x + p.w - 128 * u, cy + 4 * u, 54 * u);
      }
      cy += 118 * u;
    }
    A.text(ctx, 'Tap to continue', p.x + p.w / 2, p.y + p.h - 62 * u, 34 * u, '#6d4a26', 'center');
    // monkey left holding bananas, girl right
    const ms = Math.min(H * 0.195, W * 0.115);
    A.monkey(ctx, p.x - ms * 0.28, p.y + p.h - ms * 1.72, ms, 'front', { outfit: save.outfit, holdBananas: true, grin: 1, phase: time });
    A.drawBanana(ctx, p.x - ms * 0.28, p.y + p.h - ms * 0.42, 76 * u, 0.7);
    A.drawBanana(ctx, p.x - ms * 0.10, p.y + p.h - ms * 0.46, 66 * u, 1.0);
    A.monkey(ctx, p.x + p.w + ms * 0.30, p.y + p.h - ms * 1.66, ms * 0.96, 'front', { girl: true, grin: 0.6, blink: (time % 3.3) < 0.12, phase: time });
    // banana rain
    for (const r of missionRain) A.drawBanana(ctx, r.x, r.y, 46 * u, r.rot);
    buttons.push({ x: 0, y: 0, w: W, h: H, action: 'missionsClose' });
  }
  function drawSettings() {
    drawWorldBackground(200, -640, { theme: 'forest', alt: 0.05, dark: 0.25 });
    const u = U(), p = panelRect(0.56, 0.84);
    A.parchment(ctx, p.x, p.y, p.w, p.h, 43);
    A.text(ctx, 'SETTINGS', p.x + p.w / 2, p.y + 70 * u, 46 * u, '#6d4a26', 'center');
    const rows = [
      { label: 'Music', value: save.musicVol, action: 'musicVol' },
      { label: 'Sound FX', value: save.sfxVol, action: 'sfxVol' }
    ];
    let cy = p.y + 150 * u;
    for (const row of rows) {
      A.text(ctx, row.label, p.x + 90 * u, cy, 34 * u, '#6d4a26', 'left');
      const bx = p.x + p.w * 0.42, bw = p.w * 0.44;
      A.rr(ctx, bx, cy - 13 * u, bw, 26 * u, 13); ctx.fillStyle = 'rgba(120,84,36,.35)'; ctx.fill();
      A.rr(ctx, bx, cy - 13 * u, Math.max(26 * u, bw * row.value), 26 * u, 13); ctx.fillStyle = '#57c93a'; ctx.fill();
      A.circ(ctx, bx + bw * row.value, cy, 22 * u); ctx.fillStyle = '#fff3d6'; ctx.fill(); ctx.strokeStyle = '#a87f42'; ctx.lineWidth = 3; ctx.stroke();
      A.drawBanana(ctx, bx + bw * row.value, cy, 32 * u, 0.3);
      buttons.push({ x: bx - 16 * u, y: cy - 34 * u, w: bw + 32 * u, h: 68 * u, action: 'slider:' + row.action, sliderX: bx, sliderW: bw });
      cy += 92 * u;
    }
    const btns = [
      ['Replay Story', 'replayStory'], ['Replay Tutorial', 'replayTutorial'],
      ['Reset Progress', 'resetProgress'], ['BACK', 'settingsBack']
    ];
    for (const b of btns) {
      const bw = 380 * u, bh = 76 * u, bx = p.x + p.w / 2 - bw / 2;
      A.woodButton(ctx, bx, cy, bw, bh, b[0], { seed: 157 + cy, size: 32 * u, color: b[1] === 'resetProgress' ? '#ffb3a0' : '#fff8e8' });
      buttons.push({ x: bx, y: cy, w: bw, h: bh, action: b[1] });
      cy += bh + 22 * u;
    }
  }
  function drawPause() {
    drawPlaySceneFrozen();
    ctx.fillStyle = 'rgba(10,30,20,.45)'; ctx.fillRect(0, 0, W, H);
    const u = U(), p = panelRect(0.48, 0.72);
    A.parchment(ctx, p.x, p.y, p.w, p.h, 47);
    A.text(ctx, 'PAUSED', p.x + p.w / 2, p.y + 76 * u, 50 * u, '#6d4a26', 'center');
    A.text(ctx, Math.floor(run.dist) + ' m  ·  ' + run.bananas + ' bananas', p.x + p.w / 2, p.y + 128 * u, 29 * u, '#96702f', 'center');
    const items = [['Resume', 'resume'], ['Restart (R)', 'restartRun'], ['Settings', 'settings'], ['Quit to Title', 'home']];
    let cy = p.y + 176 * u;
    for (const it of items) {
      const bw = 380 * u, bh = 80 * u, bx = p.x + p.w / 2 - bw / 2;
      A.woodButton(ctx, bx, cy, bw, bh, it[0], { seed: 163 + cy, size: 34 * u });
      buttons.push({ x: bx, y: cy, w: bw, h: bh, action: it[1] });
      cy += bh + 24 * u;
    }
  }
  const POPUPS = {
    dive: { title: 'New: How to Dive', body: 'Touch well in advance. This will make you dive down faster. Remember to keep your finger down until you have completed the whole swing!' },
    spiky: { title: 'Spiky Plant', body: 'Ouch! Spiky plants bounce you high into the air and stun you for a moment. Time your swing to fly over them!' },
    magnet: { title: 'New: Magnet', body: 'The magnet pulls every banana near you straight into your hands. Grab one and watch them fly!' }
  };
  function drawPopup(id) {
    ctx.fillStyle = 'rgba(10,30,20,.38)'; ctx.fillRect(0, 0, W, H);
    const u = U(), p = panelRect(0.66, 0.80);
    A.parchment(ctx, p.x, p.y, p.w, p.h, 53);
    A.text(ctx, POPUPS[id].title, p.x + p.w / 2, p.y + 18 * u, 44 * u, '#fff', 'center', 'rgba(80,55,20,.9)');
    // illustration
    const ix = p.x + p.w / 2, iy = p.y + p.h * 0.40;
    if (id === 'dive') {
      ctx.save(); ctx.strokeStyle = 'rgba(232,58,46,.85)'; ctx.lineWidth = 16 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ix - 190 * u, iy - 90 * u); ctx.quadraticCurveTo(ix - 40 * u, iy - 30 * u, ix + 90 * u, iy + 70 * u); ctx.stroke(); ctx.restore();
      A.monkey(ctx, ix + 110 * u, iy + 60 * u, 62 * u, 'side', { outfit: save.outfit, dive: true, rot: 0.7, grin: 0.7, phase: time * 3 });
      A.finger(ctx, ix + 240 * u, iy + 130 * u, 84 * u, true);
    } else if (id === 'spiky') {
      A.spikyPlant(ctx, ix, iy + 110 * u, 110 * u, time);
      ctx.save(); ctx.fillStyle = '#e83a2e';
      ctx.beginPath(); ctx.moveTo(ix - 26 * u, iy + 30 * u); ctx.lineTo(ix, iy - 46 * u); ctx.lineTo(ix + 26 * u, iy + 30 * u); ctx.lineTo(ix + 11 * u, iy + 30 * u); ctx.lineTo(ix + 11 * u, iy + 86 * u); ctx.lineTo(ix - 11 * u, iy + 86 * u); ctx.lineTo(ix - 11 * u, iy + 30 * u); ctx.closePath(); ctx.fill(); ctx.restore();
      A.monkey(ctx, ix + 8 * u, iy - 118 * u, 58 * u, 'side', { outfit: save.outfit, grin: 0.15, phase: time * 4, air: true });
    } else {
      A.magnetIcon(ctx, ix - 210 * u, iy, 130 * u);
      A.monkey(ctx, ix + 60 * u, iy - 30 * u, 62 * u, 'side', { outfit: save.outfit, grin: 0.95, phase: time * 3, air: true });
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + time * 1.4;
        A.drawBanana(ctx, ix + 60 * u + Math.cos(a) * 150 * u, iy - 20 * u + Math.sin(a) * 105 * u, 52 * u, a);
      }
    }
    wrapText(POPUPS[id].body, p.x + p.w / 2, p.y + p.h * 0.64, p.w * 0.62, 28 * u, '#7a5a30', 'center');
    // wrapText centers per line only if align center and x center — handled since text align center
    const bs = 104 * u;
    A.woodButton(ctx, p.x + p.w - bs - 56 * u, p.y + p.h - bs - 48 * u, bs, bs * 0.88, null, { seed: 167, icon: (c, cx, cy, s) => A.playTri(c, cx, cy, s) });
    buttons.push({ x: 0, y: 0, w: W, h: H, action: 'popupClose' });
  }
  function drawWorldIntro() {
    const t = overlay.t, u = U();
    const barH = H * 0.17 * clamp(Math.min(t * 3, (2.6 - t) * 3), 0, 1);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, barH); ctx.fillRect(0, H - barH, W, barH);
    if (barH > 30) {
      A.text(ctx, 'World ' + overlay.world, W / 2, barH / 2, 40 * u, '#fff', 'center');
      const tips = {
        2: 'Tip: Bananas are worth x2 here! Watch for falling rocks!',
        3: 'Tip: Longer vines from the shop make bigger swings!',
        4: 'Tip: A magnet pulls bananas from far away!'
      };
      A.text(ctx, tips[overlay.world] || ('Tip: Bananas are worth x' + overlay.world + ' in World ' + overlay.world + '!'), W / 2, H - barH / 2, 30 * u, '#fff', 'center');
      const bx = W / 2;
      A.rainbow(ctx, bx, H * 0.78, Math.min(W * 0.30, 460 * u), clamp(t * 2, 0, 0.75));
      A.text(ctx, 'Banana value x ' + overlay.world, W / 2, H * 0.30, 54 * u, '#ffd93b', 'center', 'rgba(120,70,10,.9)');
      for (let i = 0; i < 18; i++) A.sparkle(ctx, bx + (hash(i * 3) - 0.5) * W * 0.6, H * 0.3 + hash(i * 7) * H * 0.4, 8 + hash(i) * 12, time * 2 + i, 'rgba(255,240,200,.95)');
    }
  }

  /* ---------------- actions ---------------- */
  function goTitle() { state = 'title'; stateT = 0; overlay = null; run.active = false; }
  function pressPlay() {
    sfx('click');
    if (!save.seenStory) { state = 'story'; stateT = 0; return; }
    if (!save.seenTutorial) { startTutorial(); return; }
    startRun();
  }
  function doAction(action, btn, px, py) {
    if (action.indexOf('slider:') === 0) {
      const v = clamp((px - btn.sliderX) / btn.sliderW, 0, 1);
      if (action === 'slider:musicVol') { save.musicVol = v; Snd.setMusicVolume(v); }
      else { save.sfxVol = v; Snd.setSfxVolume(v); sfx('click'); }
      persist(); return;
    }
    if (action.indexOf('info:') === 0) { const id = action.slice(5); infoOpen = infoOpen === id ? null : id; sfx('click'); return; }
    if (action.indexOf('buy:') === 0) { buyItem(action.slice(4)); return; }
    switch (action) {
      case 'play': pressPlay(); break;
      case 'home': sfx('click'); goTitle(); break;
      case 'shop': sfx('click'); lastRun = { dist: save.stats.bestRun, bananas: 0, newBest: false }; shopScroll = 0; state = 'shop'; stateT = 0; break;
      case 'missions':
        sfx('click');
        for (const m of save.missions) m.justClaimed = null;
        claimMissions();
        for (const m of save.missions) m.isNew = m.isNew; // keep NEW until panel closed
        state = 'missions'; stateT = 0; break;
      case 'missionsClose':
        for (const m of save.missions) { m.isNew = false; m.justClaimed = null; }
        persist(); sfx('click'); goTitle(); break;
      case 'settings': sfx('click'); settingsFrom = state; state = 'settings'; stateT = 0; break;
      case 'settingsBack': sfx('click'); state = settingsFrom === 'pause' ? 'pause' : 'title'; stateT = 0; break;
      case 'replayStory': state = 'story'; stateT = 0; break;
      case 'replayTutorial': startTutorial(); break;
      case 'resetProgress': {
        const keepVol = { musicVol: save.musicVol, sfxVol: save.sfxVol };
        save = defaultSave(); save.musicVol = keepVol.musicVol; save.sfxVol = keepVol.sfxVol;
        bankDisplay = save.bank; persist(); sfx('hurt'); toast = { text: 'Progress reset', t: 0 }; goTitle(); break;
      }
      case 'storySkip': save.seenStory = true; persist(); if (!save.seenTutorial) startTutorial(); else startRun(); break;
      case 'skipTutorial': save.seenTutorial = true; persist(); startRun(); break;
      case 'pause': if (state === 'play' || state === 'tutorial') { prevState = state; state = 'pause'; stateT = 0; sfx('click'); } break;
      case 'resume': state = prevState === 'tutorial' ? 'tutorial' : 'play'; stateT = 0; break;
      case 'restartRun': sfx('click'); if (run.tutorial) startTutorial(); else startRun(); break;
      case 'continue': doContinue(); break;
      case 'endGame': sfx('click'); endRunToShop(); break;
      case 'popupClose': overlay = null; sfx('click'); break;
      case 'doubleToggle':
        if (save.doubleNext) { save.doubleNext = false; save.bank += 60; sfx('click'); }
        else if (save.bank >= 60) { save.bank -= 60; save.doubleNext = true; sfx('powerup'); }
        else { sfx('hurt'); toast = { text: 'Need 60 bananas', t: 0 }; }
        persist(); break;
      case 'bankPlus': toast = { text: 'Earn bananas by swinging!', t: 0 }; sfx('click'); break;
    }
  }
  function buyItem(id) {
    const it = SHOP.find(s => s.id === id);
    if (!it) return;
    if (it.kind === 'outfit' && save.outfits[id]) {
      save.outfit = save.outfit === id ? 'none' : id;
      sfx('powerup'); persist(); return;
    }
    const price = itemPrice(it);
    if (price == null) { sfx('click'); return; }
    if (save.bank < price) { sfx('hurt'); toast = { text: 'Not enough bananas!', t: 0 }; return; }
    save.bank -= price;
    if (it.kind === 'upgrade') save.upgrades[id]++;
    else if (it.kind === 'single') save.single[id]++;
    else if (it.kind === 'outfit') { save.outfits[id] = true; save.outfit = id; }
    sfx('powerup'); persist();
    toast = { text: it.name + (it.kind === 'outfit' ? ' equipped!' : ' upgraded!'), t: 0 };
  }

  /* ---------------- input ---------------- */
  let audioStarted = false;
  function ensureAudio() {
    if (audioStarted) return; audioStarted = true;
    try { Snd.init(); Snd.startMusic(); } catch (e) {}
  }
  function hitButton(px, py) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
    }
    return null;
  }
  function pointerDown(px, py) {
    ensureAudio();
    pointer.x = px; pointer.y = py; pointer.down = true;
    if (overlay && overlay.kind === 'popup') { overlay = null; sfx('click'); return; }
    const b = hitButton(px, py);
    if (state === 'shop') {
      // drag-scroll on list area (not on buttons)
      const u = U();
      if (!b && px > W * 0.17 && px < W * 0.62 && py > 270 * u) { shopDrag = { y: py, scroll: shopScroll, moved: false }; return; }
      if (b) { doAction(b.action, b, px, py); return; }
      return;
    }
    if (b && state !== 'play' && state !== 'tutorial') { doAction(b.action, b, px, py); return; }
    if (b && b.action === 'pause') { doAction('pause', b, px, py); return; }
    if (b && b.action === 'skipTutorial') { doAction('skipTutorial', b, px, py); return; }
    if (state === 'story') { doAction('storySkip'); return; }
    if (state === 'play' || state === 'tutorial') {
      holding = true; holdPressedAt = time;
      if (run.mode === 'stand' || run.mode === 'air') tryGrab();
    }
  }
  function pointerUp() {
    pointer.down = false; shopDrag = null;
    if (holding) {
      holding = false;
      if ((state === 'play' || state === 'tutorial') && run.mode === 'swing') {
        if (run.theta > 0.55 && run.omega > 0.6) run.releaseHintShown++;
        release();
      }
    }
  }
  function pointerMove(px, py) {
    pointer.x = px; pointer.y = py;
    if (shopDrag && pointer.down) {
      const dy = shopDrag.y - py;
      if (Math.abs(dy) > 4) shopDrag.moved = true;
      const listH = H - 282 * U() - 18 * U();
      shopScroll = clamp(shopDrag.scroll + dy, 0, Math.max(0, shopContentH - listH + 30));
    }
    if (pointer.down && state === 'settings') {
      const b = hitButton(px, py);
      if (b && b.action.indexOf('slider:') === 0) doAction(b.action, b, px, py);
    }
  }
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.setPointerCapture && e.pointerId != null && canvas.setPointerCapture(e.pointerId); pointerDown(e.clientX, e.clientY); });
  canvas.addEventListener('pointerup', e => { e.preventDefault(); pointerUp(); });
  canvas.addEventListener('pointercancel', () => pointerUp());
  canvas.addEventListener('pointermove', e => pointerMove(e.clientX, e.clientY));
  canvas.addEventListener('wheel', e => {
    if (state === 'shop') {
      const listH = H - 282 * U() - 18 * U();
      shopScroll = clamp(shopScroll + e.deltaY, 0, Math.max(0, shopContentH - listH + 30));
    }
  }, { passive: true });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  const keysDown = {};
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    ensureAudio();
    keysDown[e.code] = true;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (overlay && overlay.kind === 'popup') { overlay = null; return; }
      if (state === 'title') pressPlay();
      else if (state === 'story') doAction('storySkip');
      else if (state === 'continue') doContinue();
      else if (state === 'shop') startRun();
      else if (state === 'missions') doAction('missionsClose');
      else if (state === 'play' || state === 'tutorial') { holding = true; if (run.mode === 'stand' || run.mode === 'air') tryGrab(); }
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state === 'play' || state === 'tutorial') doAction('pause');
      else if (state === 'pause') doAction('resume');
      else if (overlay && overlay.kind === 'popup') overlay = null;
    }
    if (e.code === 'KeyR') {
      if (state === 'play' || state === 'pause' || state === 'continue' || state === 'shop') { if (run.tutorial) startTutorial(); else startRun(); }
    }
    if (e.code === 'Enter') {
      if (state === 'title') pressPlay();
      else if (state === 'continue') doContinue();
    }
  });
  window.addEventListener('keyup', e => {
    keysDown[e.code] = false;
    if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && holding && !pointer.down) {
      holding = false;
      if ((state === 'play' || state === 'tutorial') && run.mode === 'swing') release();
    }
  });

  /* ---------------- main loop ---------------- */
  let lastTs = 0, accumulator = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    time += dt; stateT += dt;
    if (toast) toast.t += dt;
    if (run.shake > 0) run.shake = Math.max(0, run.shake - dt * 26);
    if (run.tutMsgT > 0) run.tutMsgT -= dt;
    // bank count-up animation
    if (bankAnim) {
      bankAnim.t += dt * 1.4;
      const k = clamp(bankAnim.t, 0, 1);
      bankDisplay = lerp(bankAnim.from, bankAnim.to, 1 - Math.pow(1 - k, 3));
      if (k >= 1) { bankDisplay = save.bank; bankAnim = null; }
    } else bankDisplay += (save.bank - bankDisplay) * Math.min(1, dt * 8);
    // particles / floaters / rain always update
    for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; }
    particles = particles.filter(p => p.t < p.life);
    for (const f of floaters) f.t += dt;
    floaters = floaters.filter(f => f.t < 1.15);
    for (const r of missionRain) { r.y += r.vy * dt; r.rot += r.vr * dt; }
    missionRain = missionRain.filter(r => r.y < H + 60);

    const paused = overlay && overlay.kind === 'popup';
    if ((state === 'play' || state === 'tutorial') && !paused) {
      accumulator += dt;
      const step = 1 / 120;
      let guard = 0;
      while (accumulator >= step && guard++ < 14) { stepPhysics(step); accumulator -= step; }
      updateCamera(dt);
    }
    if (overlay && overlay.kind === 'world') {
      overlay.t += dt;
      if (overlay.t > 2.6) overlay = null;
    }
    render();
  }
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buttons = [];
    if (state === 'title') drawTitle();
    else if (state === 'story') drawStory();
    else if (state === 'play' || state === 'tutorial') drawPlayScene();
    else if (state === 'continue') drawContinue();
    else if (state === 'shop') drawShop();
    else if (state === 'missions') drawMissions();
    else if (state === 'settings') drawSettings();
    else if (state === 'pause') drawPause();
    if (overlay && overlay.kind === 'popup' && (state === 'play' || state === 'tutorial')) drawPopup(overlay.id);
    if (overlay && overlay.kind === 'world' && state === 'play') drawWorldIntro();
    if (toast && toast.t < 2.6 && state !== 'play' && state !== 'tutorial') {
      const u = U();
      const tw = Math.min(W * 0.85, A.textW(ctx, toast.text, 27 * u) + 90 * u);
      ctx.save(); ctx.globalAlpha = clamp(2.6 - toast.t, 0, 1);
      A.woodButton(ctx, W / 2 - tw / 2, H - 92 * u, tw, 58 * u, toast.text, { seed: 171, size: 27 * u, textDx: 22 * u });
      A.checkIcon(ctx, W / 2 - tw / 2 + 38 * u, H - 63 * u, 32 * u);
      ctx.restore();
    }
  }
  requestAnimationFrame(frame);

  /* ---------------- debug hooks (bot / screenshots) ---------------- */
  window.__game = {
    version: 'v2',
    get state() { return state; },
    get save() { return save; },
    get run() { return run; },
    get overlay() { return overlay; },
    get holding() { return holding; },
    setHolding(v) { holding = !!v; if (holding && (run.mode === 'stand' || run.mode === 'air')) tryGrab(); if (!holding && run.mode === 'swing') release(); },
    goto(s) {
      if (s === 'title') goTitle();
      else if (s === 'story') { state = 'story'; stateT = 0; }
      else if (s === 'tutorial') startTutorial();
      else if (s === 'play') startRun();
      else if (s === 'shop') { lastRun = { dist: 190, bananas: 41, newBest: false }; shopScroll = 0; state = 'shop'; stateT = 0; }
      else if (s === 'missions') { claimMissions(); state = 'missions'; stateT = 0; }
      else if (s === 'settings') { settingsFrom = 'title'; state = 'settings'; stateT = 0; }
      else if (s === 'continue') { if (!run.active) startRun(); run.dist = Math.max(run.dist, 190); run.bananas = 41; showContinue(); }
      else if (s === 'pause') { if (!run.active) startRun(); prevState = 'play'; state = 'pause'; stateT = 0; }
    },
    teleport(distM, y) {
      if (!run.active) startRun();
      run.x = distM * PX_M; run.y = y == null ? -520 : y;
      run.mode = 'air'; run.anchor = null; run.vx = 950; run.vy = -320;
      run.dist = distM; run.world = worldAt(distM);
      run.camX = run.x - 420; run.camY = clamp(run.y - 340, -1380, -500);
      generateUntil(run.x + 4200);
      state = 'play'; stateT = 0; overlay = null;
    },
    popup(id) { if (!run.active) startRun(); state = 'play'; overlay = { kind: 'popup', id }; },
    worldIntro(w) { overlay = { kind: 'world', world: w || 2, t: 0.9 }; },
    setBank(n) { save.bank = n; bankDisplay = n; persist(); },
    setOutfit(id) { save.outfits[id] = true; save.outfit = id; persist(); },
    action(a) { doAction(a, { sliderX: 0, sliderW: 100 }, 50, 0); },
    buttons() { return buttons.map(b => ({ action: b.action, x: b.x, y: b.y, w: b.w, h: b.h })); },
    clickAt(x, y) { pointerDown(x, y); pointerUp(); },
    anchors() { return anchors.map(a => ({ x: a.x, y: a.y, len: a.len })); }
  };
})();
