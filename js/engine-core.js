'use strict';
/* ============================================================================
   MONKEY SWING v3 — ENGINE CORE (Agent 04: gameplay / physics)
   Standalone simulation module. NO DOM, NO art, NO audio dependencies.
   Browser:  window.EngineCore
   Node:     module.exports (UMD) — used by v3-engine-test.mjs

   Coordinate system (v2-compatible so game.js/art.js can adopt incrementally):
     x right, y DOWN, ground y = 0, up is negative.  PX_M = 50 px per metre.
   Feel targets (reference): hold = grab nearest vine (or dive if none),
   pendulum builds momentum while held, release = fast high launch above the
   canopy, World 2 at ~275 m, small monkey framed left-third, smooth camera.
   ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.EngineCore = api;
})(typeof window !== 'undefined' ? window : null, function () {

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ------------------------------ TUNING ---------------------------------- */
  const TUNING = Object.freeze({
    PX_M: 50,
    STEP: 1 / 120,            // fixed physics step (s)
    MAX_FRAME_DT: 0.1,        // accumulator clamp (tab-switch guard)
    GRAVITY: 2520,            // px/s^2 (v2 value — proven feel)
    // pendulum
    PUMP: 1.08,               // angular accel added while holding (rad/s^2)
    SWING_DAMPING: 0.035,     // omega damping coefficient
    OMEGA_MAX: 3.4, OMEGA_MIN: -2.8,
    ROPE_STRETCH: 70,         // max grab stretch beyond vine length (px)
    ROPE_SPRING: 2.6,         // rope length relax rate toward vine length (1/s)
    BOTTOM_CLEARANCE: 150,    // swing bottom must stay this far above ground
    STAND_OMEGA: 0.9,         // initial omega when grabbing from a stand
    // grab
    GRAB_DX_MIN: -260, GRAB_DX_MAX: 840,   // anchor offset window vs monkey
    GRAB_DY_MIN: 90,                       // monkey must be below anchor
    GRAB_REACH_EXTRA: 270,                 // grab if dist <= vineLen + this
    GRAB_COOLDOWN: 0.32,                   // no re-grab right after release
    // release
    RELEASE_BOOST_BASE: 1.10,              // always-on launch multiplier
    RELEASE_BOOST_PERFECT: 0.14,           // extra for well-timed release
    RELEASE_LIFT: 150,                     // friendly upward lift, forward release
    PERFECT_THETA_MIN: 0.42, PERFECT_THETA_MAX: 1.02, // sweet-spot window (rad)
    // air
    AIR_DRAG_X: 0.030, AIR_DRAG_Y: 0.012,  // linear drag coefficients (1/s)
    DIVE_GRAVITY: 2700,                    // extra gravity while diving
    DIVE_ACCEL_X: 680,                     // forward accel while diving
    MAX_SPEED: 1680,                       // energy ceiling (px/s, soft cap)
    MAX_FALL: 1750,
    // vine / generation
    VINE_LEN_BASE: 425, VINE_LEN_PER_FERTILIZER: 26,
    GAP_BASE: 560, GAP_RAND: 185, GAP_DIFFICULTY: 0.12, GAP_DIFFICULTY_CAP: 235,
    GAP_HARD_MAX: 880,
    ANCHOR_Y_MIN: -905, ANCHOR_Y_MAX: -640, // before clearance clamp
    GEN_AHEAD: 3400, CLEANUP_BEHIND: 1300,
    // obstacles / pickups
    SPIKE_BOUNCE_VY: -1180, STUMP_BOUNCE_VY: -840, ROCK_BOUNCE_VY: -780,
    STUN_TIME: 0.55,
    MAGNET_TIME: 9, MAGNET_RADIUS: 340, MAGNET_PULL_SPEED: 1200,
    ROCK_WARN_TIME: 0.8, ROCK_GRAVITY: 2100,
    // camera
    CAM_FRAME_X: 0.36,        // rest framing; lookahead pulls it to ~29% at speed
    CAM_FRAME_Y: 0.46,
    CAM_LOOKAHEAD_X: 0.14, CAM_LOOKAHEAD_Y: 0.07,
    CAM_SMOOTH_X: 0.42, CAM_SMOOTH_Y: 0.55, CAM_SMOOTH_ZOOM: 0.7, // smooth times
    CAM_ZOOM_SPEED_OUT: 0.16, CAM_ZOOM_HEIGHT_OUT: 0.13,
    DESIGN_HEIGHT: 760,       // base zoom = viewH / DESIGN_HEIGHT
    MONKEY_RADIUS: 30,
    GROUND_Y: 0,
  });

  /* ------------------------------ WORLDS ---------------------------------- */
  // 275 m per world: World 2 (waterfall, bananas x2) lands in the 250–300 m
  // window the user asked for. Five themes cycle; world number keeps rising.
  const WORLD_LEN_M = 275;
  const WORLDS = Object.freeze([
    { id: 'forest',    name: 'Forest',    bananaMult: 1, ground: 'ground', rocks: false, spikeRate: 0.26, leafBallRate: 0.20 },
    { id: 'waterfall', name: 'Waterfall', bananaMult: 2, ground: 'water',  rocks: true,  spikeRate: 0.22, leafBallRate: 0.55 },
    { id: 'ancient',   name: 'Ancient',   bananaMult: 2, ground: 'ground', rocks: false, spikeRate: 0.34, leafBallRate: 0.30 },
    { id: 'heights',   name: 'Heights',   bananaMult: 3, ground: 'ground', rocks: true,  spikeRate: 0.30, leafBallRate: 0.40 },
    { id: 'wild',      name: 'Wild',      bananaMult: 3, ground: 'ground', rocks: true,  spikeRate: 0.42, leafBallRate: 0.35 },
  ]);
  function worldAt(distM) { return Math.floor(Math.max(0, distM) / WORLD_LEN_M) + 1; }
  function themeAt(distM) {
    const w = worldAt(distM);
    const base = WORLDS[(w - 1) % WORLDS.length];
    const cycle = Math.floor((w - 1) / WORLDS.length);
    return Object.assign({}, base, {
      world: w, cycle,
      bananaMult: base.bananaMult + cycle, // later cycles pay more
      startM: (w - 1) * WORLD_LEN_M, endM: w * WORLD_LEN_M,
    });
  }

  /* -------------------------------- RNG ----------------------------------- */
  // mulberry32 — deterministic per seed, identical in browser and Node.
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Per-anchor RNG stream: generation is order-independent & reproducible
  // regardless of how generateUntil() is chunked (v2 pattern, kept).
  function anchorRng(seed, idx) { return makeRng((seed ^ Math.imul(idx + 1, 0x9E3779B1)) >>> 0); }

  /* ------------------------------ POOLING --------------------------------- */
  function makePool(factory, reset) {
    const free = [];
    return {
      obtain() { const o = free.pop() || factory(); if (reset) reset(o); return o; },
      release(o) { if (free.length < 512) free.push(o); },
      get size() { return free.length; },
    };
  }

  /* ------------------------- REACHABILITY ENVELOPE ------------------------ */
  // Worst-case competent play: release at theta=0.65 with a modest omega,
  // fly until falling back to grab height, then grab reach extends further.
  // Generation clamps every gap to a fraction of this, so no gap is impossible
  // even for a mediocre release — skilled play just goes faster/higher.
  function maxReachableGap(vineLen) {
    const theta = 0.65, omega = 1.85;                       // modest swing
    const sp = omega * vineLen * TUNING.RELEASE_BOOST_BASE;
    const vx = Math.cos(theta) * sp, vy = -Math.sin(theta) * sp - TUNING.RELEASE_LIFT;
    // time until monkey falls 260 px below release height (still grabbable)
    const drop = 260, g = TUNING.GRAVITY;
    const t = (-vy + Math.sqrt(vy * vy + 4 * 0.5 * g * drop)) / g;
    const flight = vx * t;
    const swingCarry = Math.sin(theta) * vineLen;          // release point ahead of anchor
    const grabReach = TUNING.GRAB_DX_MAX * 0.72;           // conservative grab window
    return swingCarry + flight + grabReach;
  }
  function validateGap(gap, vineLen) {
    return gap <= Math.min(TUNING.GAP_HARD_MAX, maxReachableGap(vineLen) * 0.86);
  }

  /* --------------------------- BANANA FORMATIONS -------------------------- */
  const FORMATIONS = ['arc', 'trail', 'grid', 'circle', 'spiral', 'line', 'giant'];
  function bananaFormation(kind, cx, cy) {
    const pts = [];
    switch (kind) {
      case 'arc':    for (let i = 0; i < 8; i++) { const u = i / 7; pts.push([cx - 155 + u * 310, cy - Math.sin(u * Math.PI) * 100]); } break;
      case 'trail':  for (let i = 0; i < 9; i++) pts.push([cx - 175 + i * 44, cy + Math.sin(i * 0.9) * 27]); break;
      case 'grid':   for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) pts.push([cx - 72 + c * 48, cy - 56 + r * 56]); break;
      case 'circle': for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([cx + Math.cos(a) * 94, cy + Math.sin(a) * 94]); } break;
      case 'spiral': for (let i = 0; i < 14; i++) { const a = i * 0.62, r = 16 + i * 8.5; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]); } break;
      case 'line':   for (let i = 0; i < 7; i++) pts.push([cx + Math.sin(i * 1.1) * 22, cy - 132 + i * 44]); break;
      case 'giant':  pts.push([cx, cy, true]); break; // [x, y, big]
      default: break;
    }
    return pts;
  }

  /* --------------------------- CAMERA (pure) ------------------------------ */
  // Critically-damped spring (Unity SmoothDamp formulation): no overshoot,
  // frame-rate independent. state = {value, vel} mutated in place.
  function smoothDamp(state, target, smoothTime, dt) {
    const omega = 2 / Math.max(0.0001, smoothTime);
    const x = omega * dt;
    const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = state.value - target;
    const temp = (state.vel + omega * change) * dt;
    state.vel = (state.vel - omega * temp) * exp;
    state.value = target + (change + temp) * exp;
    return state.value;
  }
  function createCamera() {
    return {
      x: -200, y: -760, zoom: 1,
      _sx: { value: -200, vel: 0 }, _sy: { value: -760, vel: 0 }, _sz: { value: 1, vel: 0 },
      // viewW/viewH in screen px. Returns nothing; read cam.x/y/zoom.
      update(monkey, viewW, viewH, dt) {
        const baseZoom = clamp(viewH / TUNING.DESIGN_HEIGHT, 0.5, 1.4);
        const speedNorm = clamp(Math.hypot(monkey.vx, monkey.vy) / TUNING.MAX_SPEED, 0, 1);
        const heightNorm = clamp((-monkey.y - 620) / 700, 0, 1); // above canopy
        const targetZoom = baseZoom * (1 - TUNING.CAM_ZOOM_SPEED_OUT * speedNorm
                                         - TUNING.CAM_ZOOM_HEIGHT_OUT * heightNorm);
        this.zoom = smoothDamp(this._sz, targetZoom, TUNING.CAM_SMOOTH_ZOOM, dt);
        const vw = viewW / this.zoom, vh = viewH / this.zoom;
        const lookX = clamp(monkey.vx * TUNING.CAM_LOOKAHEAD_X, -60, 185);
        const lookY = clamp(monkey.vy * TUNING.CAM_LOOKAHEAD_Y, -80, 100);
        let tx = monkey.x - vw * TUNING.CAM_FRAME_X + lookX;
        let ty = monkey.y - vh * TUNING.CAM_FRAME_Y + lookY;
        ty = clamp(ty, -1500, -vh + 70);      // ground at bottom when low
        tx = Math.max(tx, -460);
        this.x = smoothDamp(this._sx, tx, TUNING.CAM_SMOOTH_X, dt);
        this.y = smoothDamp(this._sy, ty, TUNING.CAM_SMOOTH_Y, dt);
      },
      snapTo(monkey, viewW, viewH) {
        this._sx.vel = this._sy.vel = this._sz.vel = 0;
        for (let i = 0; i < 90; i++) this.update(monkey, viewW, viewH, 1 / 30);
        this._sx.vel = this._sy.vel = this._sz.vel = 0;
      },
      // screen position of a world point (for renderers / tests)
      project(wx, wy) { return { x: (wx - this.x) * this.zoom, y: (wy - this.y) * this.zoom }; },
    };
  }

  /* --------------------------- PARTICLES (data) --------------------------- */
  // Pure data system: spawn/update only, renderer decides how each type looks.
  // Types: leaf (ambient fall+sway), dust, sparkle, speedline, bananaBurst, splash.
  function createParticles(capacity) {
    const cap = capacity || 420;
    const pool = makePool(() => ({}));
    const list = [];
    function spawn(type, x, y, vx, vy, life, size, rot, vr, seed) {
      if (list.length >= cap) return null;
      const p = pool.obtain();
      p.type = type; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.t = 0; p.life = life; p.size = size; p.rot = rot || 0; p.vr = vr || 0;
      p.seed = seed || 0; p.alpha = 1;
      list.push(p); return p;
    }
    return {
      list,
      spawn,
      burst(x, y, n, type, rng) {
        const R = rng || Math.random;
        for (let i = 0; i < n; i++) {
          const a = R() * TAU, sp = 90 + R() * 340;
          spawn(type || 'sparkle', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 130,
                0.45 + R() * 0.65, 3 + R() * 6, R() * TAU, (R() - 0.5) * 9, R() * TAU);
        }
      },
      bananaBurst(x, y, rng) { this.burst(x, y, 10, 'bananaBurst', rng); },
      dust(x, y, rng) {
        const R = rng || Math.random;
        for (let i = 0; i < 8; i++)
          spawn('dust', x + (R() - 0.5) * 46, y, (R() - 0.5) * 130, -30 - R() * 90,
                0.5 + R() * 0.5, 5 + R() * 9, 0, 0, R() * TAU);
      },
      splash(x, y, rng) {
        const R = rng || Math.random;
        for (let i = 0; i < 22; i++)
          spawn('splash', x + (R() - 0.5) * 60, y, (R() - 0.5) * 320, -260 - R() * 420,
                0.5 + R() * 0.6, 3 + R() * 6, 0, 0, R() * TAU);
      },
      speedLines(monkey, rng) {
        const R = rng || Math.random;
        const sp = Math.hypot(monkey.vx, monkey.vy);
        if (sp < 980) return;
        const n = sp > 1350 ? 3 : 2;
        for (let i = 0; i < n; i++)
          spawn('speedline',
                monkey.x + (R() - 0.5) * 340, monkey.y + (R() - 0.5) * 260,
                -monkey.vx * 0.85, -monkey.vy * 0.85,
                0.16 + R() * 0.12, 26 + sp * 0.035, Math.atan2(monkey.vy, monkey.vx), 0, 0);
      },
      ambientLeaf(camX, camY, viewW, rng) {
        const R = rng || Math.random;
        spawn('leaf', camX + R() * viewW, camY - 40, -26 - R() * 40, 42 + R() * 55,
              5 + R() * 4, 7 + R() * 8, R() * TAU, (R() - 0.5) * 2.4, R() * TAU);
      },
      update(dt, time) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.t += dt;
          if (p.t >= p.life) { list.splice(i, 1); pool.release(p); continue; }
          if (p.type === 'leaf') {
            p.x += (p.vx + Math.sin(time * 1.7 + p.seed) * 46) * dt;
            p.y += p.vy * dt;
            p.rot += p.vr * dt;
          } else if (p.type === 'speedline') {
            p.x += p.vx * dt; p.y += p.vy * dt;
          } else if (p.type === 'dust') {
            p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 60 * dt; p.vx *= (1 - 1.6 * dt);
          } else { // sparkle / bananaBurst / splash: gravity arcs
            p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 880 * dt; p.rot += p.vr * dt;
          }
          p.alpha = clamp(1 - p.t / p.life, 0, 1);
        }
      },
      clear() { while (list.length) pool.release(list.pop()); },
      get poolSize() { return pool.size; },
    };
  }

  /* ------------------------- COLLISION HELPERS ---------------------------- */
  // Pure checks a renderer/game layer can also reuse. Monkey = {x,y,vx,vy}.
  const Collide = {
    ground(monkey) { return monkey.y >= TUNING.GROUND_Y - 24; },
    spike(monkey, s) { return !s.hit && Math.abs(monkey.x - s.x) < 52 && monkey.y > -118; },
    stump(monkey, st) { // st: {x, w, top}  top is negative (above ground)
      return Math.abs(monkey.x - st.x) < st.w / 2 + 18 &&
             monkey.y > st.top - 26 && monkey.y < st.top + 70;
    },
    rock(monkey, r) {
      return r.warn <= 0 && Math.hypot(monkey.x - r.x, monkey.y - r.y) < r.r + TUNING.MONKEY_RADIUS;
    },
    circle(monkey, x, y, radius) { return Math.hypot(monkey.x - x, monkey.y - y) < radius; },
  };

  /* ------------------------------- ENGINE --------------------------------- */
  function createEngine(opts) {
    opts = opts || {};
    const T = TUNING;
    const upgrades = Object.assign(
      { fertilizer: 0, wingsuit: 0, boost: 0, magnetTime: 0 }, opts.upgrades || {});
    const vineLenBase = () => T.VINE_LEN_BASE + upgrades.fertilizer * T.VINE_LEN_PER_FERTILIZER;

    const bananaPool = makePool(() => ({}));
    const anchorPool = makePool(() => ({}));
    const rockPool = makePool(() => ({}));

    const E = {
      seed: 1, time: 0, holding: false, events: [],
      anchors: [], bananas: [], spikes: [], stumps: [], pickups: [],
      rocks: [], signs: [],
      particles: createParticles(),
      camera: createCamera(),
      viewW: opts.viewW || 1280, viewH: opts.viewH || 720,
      ambientLeaves: opts.ambientLeaves !== false,
      bestM: opts.bestM || 0,
      genX: 0, genIndex: 0, acc: 0, rockTimer: 2.5, leafTimer: 0,
      stats: null,
      s: null, // monkey/run state
      upgrades,
    };

    function emit(type, data) { E.events.push(Object.assign({ type, t: E.time }, data || {})); }
    E.drainEvents = function () { const e = E.events; E.events = []; return e; };

    E.reset = function (seed, resetOpts) {
      resetOpts = resetOpts || {};
      E.seed = (seed >>> 0) || 1;
      if (resetOpts.bestM !== undefined) E.bestM = resetOpts.bestM;
      E.time = 0; E.acc = 0; E.holding = false; E.events = [];
      E.genX = 0; E.genIndex = 0; E.rockTimer = 2.5; E.leafTimer = 0;
      for (const b of E.bananas) bananaPool.release(b);
      for (const a of E.anchors) anchorPool.release(a);
      for (const r of E.rocks) rockPool.release(r);
      E.anchors = []; E.bananas = []; E.spikes = []; E.stumps = [];
      E.pickups = []; E.rocks = []; E.signs = [];
      E.particles.clear();
      E.stats = {
        swings: 0, releases: 0, perfectReleases: 0, bananas: 0, bananaValue: 0,
        pickups: 0, spikeHits: 0, rockHits: 0, stumpHits: 0, deaths: 0,
        maxGap: 0, impossibleGaps: 0, anchorsGenerated: 0, worldTransitions: [],
        maxSpeed: 0, maxHeightM: 0, steps: 0,
      };
      E.s = {
        x: 260, y: -235, vx: 0, vy: 0, mode: 'stand', // stand | swing | air | dead
        anchor: null, theta: 0, omega: 0, ropeLen: 0, ropeTarget: 0,
        distM: 0, world: 1, theme: themeAt(0),
        bananas: 0, combo: 0, comboT: 0,
        magnetT: 0, shield: false, stunT: 0, deadT: 0, deathCause: null,
        grabCooldownT: 0, lastAnchor: null, diving: false, phase: 0,
        passedBest: false, releaseQuality: 0,
      };
      if (E.bestM > 40) E.signs.push({ x: E.bestM * T.PX_M, y: 0, kind: 'best', distM: Math.floor(E.bestM), passed: false });
      E.generateUntil(T.GEN_AHEAD);
      E.camera.snapTo(E.s, E.viewW, E.viewH);
      return E;
    };

    /* ------------------------- world generation ------------------------- */
    function addBanana(x, y, big) {
      if (y > -78) return;
      const b = bananaPool.obtain();
      b.x = x; b.y = y; b.big = !!big; b.taken = false; b.vx = 0; b.vy = 0; b.magnet = false;
      E.bananas.push(b);
    }
    function addFormation(kind, cx, cy) {
      for (const p of bananaFormation(kind, cx, cy)) addBanana(p[0], p[1], p[2]);
    }

    E.generateUntil = function (untilX) {
      while (E.genX < untilX) {
        const i = E.genIndex;
        const R = anchorRng(E.seed, i);
        const distM = E.genX / T.PX_M;
        const theme = themeAt(distM);
        const len = vineLenBase() * (0.92 + R() * 0.22);
        // gap scales with difficulty, then is clamped to the reachable envelope
        let gap;
        if (i === 0) gap = 620; // first vine at x=620, start rock x=260
        else {
          gap = T.GAP_BASE + R() * T.GAP_RAND +
                Math.min(T.GAP_DIFFICULTY_CAP, distM * T.GAP_DIFFICULTY);
          const cap = Math.min(T.GAP_HARD_MAX, maxReachableGap(len) * 0.86);
          if (gap > cap) gap = cap - R() * 40;
          if (!validateGap(gap, len)) E.stats.impossibleGaps++;
          if (gap > E.stats.maxGap) E.stats.maxGap = gap;
        }
        E.genX += (i === 0 ? 620 : gap);
        // anchor height, clamped so even a fully-stretched swing clears ground
        let ay = T.ANCHOR_Y_MAX - R() * (T.ANCHOR_Y_MAX - T.ANCHOR_Y_MIN);
        if (R() < 0.20) ay -= 110; // occasional high vine -> launch above canopy
        ay = Math.min(ay, -(len + T.ROPE_STRETCH) - T.BOTTOM_CLEARANCE);
        ay = Math.max(ay, -1010);
        const a = anchorPool.obtain();
        a.x = E.genX; a.y = ay; a.len = len; a.idx = i;
        a.kind = R() < theme.leafBallRate ? 'leaf-ball' : 'peg'; // anchor visual kind
        a.leaf = a.kind === 'leaf-ball';
        a.sway = R() * TAU; a.world = theme.world; a.theme = theme.id;
        E.anchors.push(a);
        E.stats.anchorsGenerated++;

        if (i > 0) {
          // banana formation on the flight/swing line between anchors
          const cx = E.genX - gap * 0.52;
          const cy = clamp(ay + 190 + R() * 230, -960, -210);
          const kind = FORMATIONS[(R() * (FORMATIONS.length - 1)) | 0];
          addFormation(kind, cx, cy);
          if (R() < 0.30) addFormation(FORMATIONS[(R() * 6) | 0],
                                       E.genX + 130 + R() * 170,
                                       clamp(ay + 300 + R() * 170, -900, -190));
          if (i > 2 && R() < 0.07) addFormation('giant', E.genX - gap * 0.5, ay - 40 - R() * 170);
          // obstacles (never in the first ~90 m; bounce-only, never lethal)
          if (distM > 90 && R() < theme.spikeRate)
            E.spikes.push({ x: E.genX - gap * (0.3 + R() * 0.4), y: 0, hit: false });
          if (distM > 140 && R() < 0.13)
            E.stumps.push({ x: E.genX - gap * (0.25 + R() * 0.5), w: 92 + R() * 40, top: -118 - R() * 40, hit: false });
          // pickups: magnet / shield, on a reachable line
          if (i > 4 && R() < 0.075)
            E.pickups.push({ x: E.genX - gap * 0.5, y: clamp(ay + 235, -880, -230),
                             kind: R() < 0.62 ? 'magnet' : 'shield', taken: false });
        }
        E.genIndex++;
      }
      E.cleanup();
    };

    E.cleanup = function () {
      const cut = Math.min(E.camera.x, E.s.x) - T.CLEANUP_BEHIND;
      for (let i = E.anchors.length - 1; i >= 0; i--)
        if (E.anchors[i].x < cut && E.anchors[i] !== E.s.anchor) {
          anchorPool.release(E.anchors[i]); E.anchors.splice(i, 1);
        }
      for (let i = E.bananas.length - 1; i >= 0; i--)
        if (E.bananas[i].taken || E.bananas[i].x < cut) {
          bananaPool.release(E.bananas[i]); E.bananas.splice(i, 1);
        }
      E.spikes = E.spikes.filter(o => o.x > cut);
      E.stumps = E.stumps.filter(o => o.x > cut);
      E.pickups = E.pickups.filter(o => !o.taken && o.x > cut);
      E.signs = E.signs.filter(o => o.x > cut);
    };

    /* ------------------------------ grab -------------------------------- */
    // Non-mutating preview (bot + "nearest vine" highlight). Returns
    // {anchor, theta, ropeLen, omega} the grab WOULD produce, or null.
    E.findGrab = function () {
      const s = E.s;
      if (s.mode !== 'air' && s.mode !== 'stand') return null;
      let best = null, bestScore = Infinity;
      for (const a of E.anchors) {
        const dx = a.x - s.x, dy = s.y - a.y;
        if (dy < T.GRAB_DY_MIN) continue;
        if (dx < T.GRAB_DX_MIN || dx > T.GRAB_DX_MAX) continue;
        if (a === s.lastAnchor && s.grabCooldownT > 0) continue;
        const d = Math.hypot(dx, dy);
        if (d > a.len + T.GRAB_REACH_EXTRA) continue;
        // prefer an anchor comfortably ahead, rope near natural length
        const score = Math.abs(dx - 250) + Math.abs(d - a.len) * 0.6;
        if (score < bestScore) { bestScore = score; best = a; }
      }
      if (!best) return null;
      const dx = s.x - best.x, dy = s.y - best.y;
      const theta = Math.atan2(dx, dy);
      const ropeLen = clamp(Math.hypot(dx, dy), 190, best.len + T.ROPE_STRETCH);
      // momentum projection: keep tangential velocity, discard radial
      const tx = Math.cos(theta), ty = -Math.sin(theta);
      let omega = (s.vx * tx + s.vy * ty) / ropeLen;
      if (s.mode === 'stand') omega = Math.max(omega, T.STAND_OMEGA);
      omega = clamp(omega, T.OMEGA_MIN, T.OMEGA_MAX);
      return { anchor: best, theta, ropeLen, omega };
    };

    E.tryGrab = function () {
      const g = E.findGrab();
      if (!g) return false;
      const s = E.s;
      s.anchor = g.anchor; s.mode = 'swing'; s.diving = false;
      s.theta = g.theta; s.ropeLen = g.ropeLen; s.ropeTarget = g.anchor.len;
      s.omega = g.omega;
      E.stats.swings++;
      E.particles.burst(s.x, s.y - 36, 7, 'sparkle');
      emit('grab', { anchor: g.anchor, theta: g.theta, omega: g.omega });
      return true;
    };

    /* ----------------------------- release ------------------------------ */
    // Elastic release: base boost + sweet-spot bonus scaled by stretch and
    // timing. quality 0..1 (1 = perfect) for audio/visual feedback.
    E.release = function () {
      const s = E.s;
      if (s.mode !== 'swing') return null;
      const tx = Math.cos(s.theta), ty = -Math.sin(s.theta);
      const sp = s.omega * s.ropeLen;
      const inWindow = s.theta >= T.PERFECT_THETA_MIN && s.theta <= T.PERFECT_THETA_MAX;
      const stretch = clamp((s.ropeLen - s.ropeTarget) / T.ROPE_STRETCH, 0, 1);
      const timing = inWindow
        ? 1 - Math.abs(s.theta - 0.72) / 0.45
        : clamp(1 - Math.abs(s.theta - 0.72) / 0.9, 0, 1) * 0.45;
      const quality = clamp(timing * (0.75 + 0.25 * stretch) *
                            clamp(Math.abs(sp) / 950, 0.35, 1), 0, 1);
      const boost = T.RELEASE_BOOST_BASE + upgrades.boost * 0.04 +
                    T.RELEASE_BOOST_PERFECT * quality;
      s.vx = tx * sp * boost;
      s.vy = ty * sp * boost;
      if (s.vx > 260 && s.vy > -140) s.vy -= T.RELEASE_LIFT; // friendly lift
      capSpeed(s);
      s.mode = 'air'; s.lastAnchor = s.anchor; s.anchor = null;
      s.grabCooldownT = T.GRAB_COOLDOWN; s.releaseQuality = quality;
      E.stats.releases++;
      if (quality > 0.72) E.stats.perfectReleases++;
      emit('release', { quality, speed: Math.hypot(s.vx, s.vy), theta: s.theta });
      return quality;
    };

    function capSpeed(s) {
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > T.MAX_SPEED) { const k = T.MAX_SPEED / sp; s.vx *= k; s.vy *= k; }
      if (s.vy > T.MAX_FALL) s.vy = T.MAX_FALL;
    }

    function die(cause) {
      const s = E.s;
      if (s.mode === 'dead') return;
      if (s.shield && cause !== 'water') { // shield saves once from ground
        s.shield = false; s.mode = 'air'; s.anchor = null;
        s.vy = -1020; s.vx = Math.max(s.vx * 0.6, 460); s.y = -60; s.stunT = T.STUN_TIME;
        emit('shieldSave', { cause });
        E.particles.burst(s.x, s.y, 20, 'sparkle');
        return;
      }
      s.mode = 'dead'; s.deadT = 0; s.deathCause = cause; s.anchor = null;
      E.stats.deaths++;
      if (cause === 'water') E.particles.splash(s.x, -6);
      else E.particles.dust(s.x, -14);
      emit('death', { cause, distM: s.distM });
    }
    E.die = die;

    function hazardBounce(kind, x) {
      const s = E.s;
      if (s.shield) {
        s.shield = false;
        emit('shieldBlock', { kind });
        E.particles.burst(s.x, s.y - 30, 18, 'sparkle');
        s.mode = 'air'; s.anchor = null;
        s.vy = Math.min(s.vy, -760); s.vx = Math.max(s.vx * 0.8, 520);
        return;
      }
      s.mode = 'air'; s.anchor = null; s.stunT = T.STUN_TIME;
      if (kind === 'spike') { s.vy = T.SPIKE_BOUNCE_VY; s.vx = Math.max(s.vx * 0.55, 430); E.stats.spikeHits++; }
      if (kind === 'stump') { s.vy = T.STUMP_BOUNCE_VY; s.vx = Math.max(s.vx * 0.6, 400); E.stats.stumpHits++; }
      if (kind === 'rock')  { s.vy = T.ROCK_BOUNCE_VY;  s.vx = Math.max(s.vx * 0.55, 420); E.stats.rockHits++; }
      E.particles.burst(x, Math.min(s.y, -60), 16, 'dust');
      emit('hazard', { kind, x });
    }

    /* --------------------------- fixed step ----------------------------- */
    E.stepFixed = function (holding) {
      const s = E.s, dt = T.STEP;
      E.time += dt; E.stats.steps++;
      E.holding = !!holding;
      s.phase += dt * (s.mode === 'swing' ? 2.2 : 3.2);
      if (s.magnetT > 0) s.magnetT -= dt;
      if (s.stunT > 0) s.stunT -= dt;
      if (s.grabCooldownT > 0) s.grabCooldownT -= dt;
      if (s.comboT > 0) { s.comboT -= dt; if (s.comboT <= 0) s.combo = 0; }
      const canAct = s.stunT <= 0;

      if (s.mode === 'stand') {
        s.vx = 0; s.vy = 0; s.diving = false;
        if (holding && canAct) E.tryGrab();
      } else if (s.mode === 'swing') {
        const a = s.anchor;
        // elastic rope relaxes toward natural length
        s.ropeLen += (s.ropeTarget - s.ropeLen) * Math.min(1, dt * T.ROPE_SPRING);
        const pump = (holding && canAct)
          ? (T.PUMP + upgrades.boost * 0.12) * Math.sign(s.omega || 1) *
            (1.12 - Math.abs(Math.sin(s.theta)) * 0.55) // strongest through bottom
          : 0;
        const alpha = -(T.GRAVITY / s.ropeLen) * Math.sin(s.theta)
                      - T.SWING_DAMPING * s.omega + pump;
        s.omega = clamp(s.omega + alpha * dt, T.OMEGA_MIN, T.OMEGA_MAX);
        // energy ceiling also caps tangential speed
        const maxOmega = T.MAX_SPEED / s.ropeLen;
        if (s.omega > maxOmega) s.omega = maxOmega;
        s.theta += s.omega * dt;
        s.x = a.x + Math.sin(s.theta) * s.ropeLen;
        s.y = a.y + Math.cos(s.theta) * s.ropeLen;
        const tx = Math.cos(s.theta), ty = -Math.sin(s.theta);
        s.vx = tx * s.omega * s.ropeLen;
        s.vy = ty * s.omega * s.ropeLen;
        s.diving = false;
        if (Collide.ground(s)) { die(s.theme.ground === 'water' ? 'water' : 'ground'); }
        else if (!holding && canAct) E.release();
      } else if (s.mode === 'air') {
        s.diving = false;
        let g = T.GRAVITY;
        const wings = upgrades.wingsuit;
        if (wings > 0 && s.vy > 0) g *= (1 - wings * 0.11);
        if (holding && canAct) {
          if (!E.tryGrab()) { // no vine in reach -> dive
            s.diving = true;
            g += T.DIVE_GRAVITY;
            s.vx += T.DIVE_ACCEL_X * dt;
          }
        }
        if (s.mode === 'air') { // still airborne (grab may have succeeded)
          s.vy += g * dt;
          if (wings > 0) { s.vx += 130 * dt; s.vy = Math.min(s.vy, 980 - wings * 70); }
          s.vx *= (1 - T.AIR_DRAG_X * dt);
          s.vy *= (1 - T.AIR_DRAG_Y * dt);
          capSpeed(s);
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (Collide.ground(s)) die(s.theme.ground === 'water' ? 'water' : 'ground');
        }
      } else if (s.mode === 'dead') {
        s.deadT += dt;
        s.y = Math.min(s.y + 260 * dt, 26);
        s.vx = 0; s.vy = 0;
      }

      if (s.mode !== 'dead') {
        s.distM = Math.max(s.distM, s.x / T.PX_M);
        const sp = Math.hypot(s.vx, s.vy);
        if (sp > E.stats.maxSpeed) E.stats.maxSpeed = sp;
        const hM = -s.y / T.PX_M;
        if (hM > E.stats.maxHeightM) E.stats.maxHeightM = hM;

        // world transition
        const wNow = worldAt(s.distM);
        if (wNow > s.world) {
          s.world = wNow; s.theme = themeAt(s.distM);
          E.stats.worldTransitions.push({ world: wNow, theme: s.theme.id, atM: Math.round(s.distM) });
          emit('world', { world: wNow, theme: s.theme });
        } else {
          s.theme = themeAt(s.distM);
        }

        // YOUR BEST sign
        for (const sign of E.signs) {
          if (!sign.passed && s.x >= sign.x) {
            sign.passed = true; s.passedBest = true;
            emit('passedBest', { distM: sign.distM });
            E.particles.burst(sign.x, -120, 26, 'sparkle');
          }
        }

        collectStep(dt);
        hazardStep(dt);
        rockStep(dt);
      }

      E.generateUntil(Math.max(E.camera.x + E.viewW / Math.max(0.4, E.camera.zoom),
                               s.x + 2600));
      E.camera.update(s, E.viewW, E.viewH, dt);
      // particles: speed lines + ambient leaves are data-only spawns
      if (s.mode === 'air') E.particles.speedLines(s);
      if (E.ambientLeaves) {
        E.leafTimer -= dt;
        if (E.leafTimer <= 0) {
          E.leafTimer = 0.55;
          E.particles.ambientLeaf(E.camera.x, E.camera.y,
                                  E.viewW / Math.max(0.4, E.camera.zoom));
        }
      }
      E.particles.update(dt, E.time);
    };

    function collectStep(dt) {
      const s = E.s;
      const magnetR = s.magnetT > 0
        ? T.MAGNET_RADIUS + upgrades.magnetTime * 55 : 0;
      for (const b of E.bananas) {
        if (b.taken) continue;
        const dx = s.x - b.x, dy = (s.y - 10) - b.y;
        if (dx > 700 || dx < -700) continue;
        const d = Math.hypot(dx, dy);
        if (magnetR && d < magnetR && d > 4) b.magnet = true;
        if (b.magnet && s.magnetT > 0 && d > 1) {
          b.x += dx / d * T.MAGNET_PULL_SPEED * dt;
          b.y += dy / d * T.MAGNET_PULL_SPEED * dt;
        }
        if (d < (b.big ? 64 : 54)) {
          b.taken = true;
          const value = b.big ? 20 : s.theme.bananaMult;
          s.bananas += value; s.combo++; s.comboT = 1.15;
          E.stats.bananas++; E.stats.bananaValue += value;
          E.particles.bananaBurst(b.x, b.y);
          emit('banana', { x: b.x, y: b.y, big: b.big, value, combo: s.combo });
        }
      }
      for (const p of E.pickups) {
        if (p.taken) continue;
        if (Collide.circle(s, p.x, p.y, 66)) {
          p.taken = true; E.stats.pickups++;
          if (p.kind === 'magnet') s.magnetT = T.MAGNET_TIME + upgrades.magnetTime * 3.5;
          else s.shield = true;
          E.particles.burst(p.x, p.y, 24, 'sparkle');
          emit('pickup', { kind: p.kind, x: p.x, y: p.y });
        }
      }
    }

    function hazardStep() {
      const s = E.s;
      for (const sp of E.spikes) {
        if (Collide.spike(s, sp)) { sp.hit = true; hazardBounce('spike', sp.x); return; }
      }
      for (const st of E.stumps) {
        if (!st.hit && Collide.stump(s, st) && s.vy > -260) {
          st.hit = true; s.y = st.top - 30; hazardBounce('stump', st.x); return;
        }
      }
    }

    function rockStep(dt) {
      const s = E.s;
      if (s.theme.rocks) {
        E.rockTimer -= dt;
        if (E.rockTimer <= 0) {
          E.rockTimer = 1.5 + Math.random() * 1.6;
          const r = rockPool.obtain();
          r.x = s.x + 560 + Math.random() * 560;   // telegraph shadow at r.x
          r.y = Math.min(E.camera.y - 70, -980);
          r.vy = 40; r.warn = T.ROCK_WARN_TIME; r.r = 25 + Math.random() * 20;
          r.hit = false;
          E.rocks.push(r);
          emit('rockTelegraph', { x: r.x, warn: r.warn });
        }
      }
      for (let i = E.rocks.length - 1; i >= 0; i--) {
        const r = E.rocks[i];
        if (r.warn > 0) r.warn -= dt;
        else { r.vy += T.ROCK_GRAVITY * dt; r.y += r.vy * dt; }
        if (!r.hit && Collide.rock(s, r)) { r.hit = true; hazardBounce('rock', r.x); }
        if (r.y > 140 || r.x < E.camera.x - 700) {
          E.rocks.splice(i, 1); rockPool.release(r);
        }
      }
    }

    // Frame entry point: fixed-step accumulator. holding = current input.
    E.step = function (frameDt, holding) {
      E.acc += Math.min(frameDt, T.MAX_FRAME_DT);
      let n = 0;
      while (E.acc >= T.STEP && n < 24) {
        E.stepFixed(holding);
        E.acc -= T.STEP; n++;
      }
      if (n === 24) E.acc = 0; // shed backlog instead of spiral-of-death
      return n;
    };

    E.reset(opts.seed || 1);
    return E;
  }

  /* -------------------------------- BOT ----------------------------------- */
  // QA autopilot: decides hold/release from engine state only (same info a
  // player sees). Skill knobs let tests model imperfect play.
  function createBot(opts) {
    opts = opts || {};
    const rng = makeRng(opts.seed || 7);
    return {
      releaseTheta: opts.releaseTheta || 0.68,
      jitter: opts.jitter !== undefined ? opts.jitter : 0.07,
      minReleaseSpeed: opts.minReleaseSpeed || 640,
      _target: null, _rng: rng, _wasSwing: false,
    };
  }
  function botDecide(engine, bot) {
    const s = engine.s;
    if (s.mode === 'dead') return false;
    if (s.mode === 'stand') return true;
    if (s.mode === 'swing') {
      if (!bot._wasSwing) { // new swing: pick this swing's release angle
        bot._target = bot.releaseTheta + (bot._rng() - 0.5) * 2 * bot.jitter;
        bot._wasSwing = true;
      }
      const speed = s.omega * s.ropeLen;
      // release in the sweet spot if fast enough; if too slow, stay on and
      // pump another pass (momentum building). Hard release past 1.12 rad.
      if (s.omega > 0 && s.theta >= bot._target && speed >= bot.minReleaseSpeed)
        return false;
      if (s.omega > 0 && s.theta > 1.12 && speed >= 480) return false;
      return true;
    }
    bot._wasSwing = false;
    // air: grab when the previewed grab is sane; dive when high with no vine;
    // never dive when low (that is how players die) — wait for the vine.
    const g = engine.findGrab();
    if (g) {
      if (g.theta > -1.28 && g.theta < 0.42 && g.omega > 0.42) return true;
      if (s.y > -430 && s.vy > 150 && g.omega > 0.1) return true; // emergency grab
      // bad geometry but high & rising: keep flying, geometry improves
      if (s.y < -760) return false;
      return g.omega > 0.25;
    }
    if (s.y < -830 && s.vy > -260) return true;  // dive down to grab zone
    if (s.y < -640 && s.vy > 420) return true;   // falling fast, dive to next vine line
    return false;
  }

  return {
    TUNING, WORLDS, WORLD_LEN_M, FORMATIONS,
    worldAt, themeAt, makeRng, anchorRng, makePool,
    maxReachableGap, validateGap, bananaFormation,
    smoothDamp, createCamera, createParticles, Collide,
    createEngine, createBot, botDecide,
    clamp, lerp,
  };
});
