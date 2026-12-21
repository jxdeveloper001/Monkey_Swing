/* ============================================================
   MONKEY SWING — art.js
   100% original procedural Canvas art. No external assets.

   World coordinates: y DOWN, ground at y = 0, up is negative.
   drawBackground / drawGround / drawForeground work in CSS pixels.
   Every entity function assumes ctx is already in world coordinates.

   Repeated scenery (canopy puffs, trunks, clouds, banana, rock,
   spike plant, leaf clusters...) is pre-rendered once to offscreen
   canvases, and all scenery placement is a deterministic hash of
   its world index — so the jungle is rich, fast and never flickers.
   ============================================================ */
(function () {
  'use strict';

  window.MS = window.MS || {};

  /* ---------------- small math helpers ---------------- */

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* Deterministic hash: same index + salt -> same 0..1 forever. */
  function hash(i, salt) {
    var n = Math.imul(i | 0, 374761393) + Math.imul((salt | 0) || 1, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function hRange(i, salt, a, b) { return a + hash(i, salt) * (b - a); }

  /* Seeds may arrive as ints (7) or floats (0.37) — normalise both. */
  function seedInt(s) {
    var n = Number(s) || 0;
    return Math.abs(Math.round(n % 1 === 0 ? n : n * 997.13));
  }

  /* Tiny seeded RNG for painting a sprite variant once. */
  function rng(seed) {
    var a = (seedInt(seed) * 2654435761 + 1013904223) >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- colour helpers ---------------- */

  var _rgbCache = {};
  function rgb(hex) {
    if (_rgbCache[hex]) return _rgbCache[hex];
    var n = parseInt(hex.slice(1), 16);
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _rgbCache[hex] = c;
    return c;
  }
  function css(c, a) {
    if (a === undefined || a >= 1) return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + clamp(a, 0, 1) + ')';
  }
  function mixC(a, b, t) {
    var A = typeof a === 'string' ? rgb(a) : a;
    var B = typeof b === 'string' ? rgb(b) : b;
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  }
  function alpha(hex, a) { return css(typeof hex === 'string' ? rgb(hex) : hex, a); }
  /* Lighten / darken a hex colour toward warm white or deep shade. */
  function shade(hex, t) { return css(t >= 0 ? mixC(hex, '#fff6dd', t) : mixC(hex, '#0a2018', -t)); }

  /* ---------------- environment palettes ----------------
     Each biome owns its sky (low + high altitude), hills, mist and
     three canopy depths: [shadow, body, light, sun-kissed tip].   */

  var PAL = {
    forest: {
      skyLow:  ['#3f9fc4', '#7fc8bc', '#d7ecc4'],
      skyHigh: ['#2b74c9', '#68bde6', '#cdeeda'],
      sun: '#fff3ae', sunGlow: '#ffdc78', mist: '#d2efe0',
      hillFar: '#6aa8a2', hillNear: '#47857c', cliff: '#5d7d7a',
      far:  ['#356e6c', '#478a7c', '#5fa389', '#8ac3a0'],
      mid:  ['#1e5a52', '#276b5e', '#327a66', '#4d9474'],
      near: ['#133e34', '#19503f', '#206149', '#337a57'],
      trunkMid: '#46635c', trunkNear: '#5a4030', groundDark: '#173f2e'
    },
    waterfall: {
      skyLow:  ['#3389c4', '#79c3d9', '#d2f0e2'],
      skyHigh: ['#2568c2', '#5fb2e4', '#c8ecf0'],
      sun: '#fff6c0', sunGlow: '#ffe28a', mist: '#d8f2f2',
      hillFar: '#5d93a8', hillNear: '#3f7386', cliff: '#546e7d',
      far:  ['#2c6470', '#3a7f7e', '#4f9a8a', '#7fbfa2'],
      mid:  ['#17545a', '#1f6d68', '#2a8774', '#4fae87'],
      near: ['#0f3d40', '#17584e', '#1f7160', '#3d9a76'],
      trunkMid: '#3d5c60', trunkNear: '#4e3d33', groundDark: '#123a3c'
    },
    heights: {
      skyLow:  ['#5568b4', '#d98a7c', '#f7cf8b'],
      skyHigh: ['#3d4f9e', '#c97a8e', '#f9dca0'],
      sun: '#fff0b4', sunGlow: '#ffb45e', mist: '#f2d3ac',
      hillFar: '#7a6f9e', hillNear: '#5b5484', cliff: '#665c7d',
      far:  ['#3d5a63', '#4d7268', '#628a6d', '#93ac7c'],
      mid:  ['#234a44', '#2e6152', '#3c7a5c', '#6a9a68'],
      near: ['#17362e', '#1f4f3c', '#2a6849', '#4f8f5c'],
      trunkMid: '#4c4f5e', trunkNear: '#5c3d2c', groundDark: '#1b332a'
    },
    wild: {
      skyLow:  ['#2b275e', '#4b3a75', '#2f6b63'],
      skyHigh: ['#1d1a4a', '#3d2f6e', '#3a6a72'],
      sun: '#f4eedd', sunGlow: '#b9a8e8', mist: '#7d86b8',
      hillFar: '#3c3568', hillNear: '#2e2c55', cliff: '#38335e',
      far:  ['#243a52', '#2c4f57', '#38665c', '#4f8570'],
      mid:  ['#14332f', '#1a473c', '#235c47', '#357a59'],
      near: ['#0c2620', '#12362a', '#1a4a35', '#2b6b4b'],
      trunkMid: '#2c3049', trunkNear: '#3d2c33', groundDark: '#0d241e'
    },
    ancient: {
      skyLow:  ['#5d9db0', '#a9c8a2', '#eedca9'],
      skyHigh: ['#3f7fb8', '#8fc0c2', '#f2e2b4'],
      sun: '#fff2b0', sunGlow: '#ffd97a', mist: '#ecdfba',
      hillFar: '#74937f', hillNear: '#57755f', cliff: '#7d7a63',
      far:  ['#40685a', '#527d61', '#6a956c', '#97b47e'],
      mid:  ['#26503c', '#326548', '#407c52', '#649a63'],
      near: ['#183826', '#205032', '#2c6840', '#4c8a55'],
      trunkMid: '#55604e', trunkNear: '#5f4430', groundDark: '#1c3524'
    }
  };

  /* Gameplay canopy is always vivid and readable, whatever the biome. */
  var VIVID = ['#145232', '#1d7343', '#2b9757', '#5cbf70', '#a6e28b'];

  function pal(name) { return PAL[name] || PAL.forest; }

  /* Normalise a view and pre-compute the biome blend. */
  function normView(view) {
    var v = view || {};
    var env = PAL[v.env] ? v.env : 'forest';
    var next = PAL[v.envNext] ? v.envNext : env;
    var t = next === env ? 0 : clamp(Number(v.envT) || 0, 0, 1);
    var scale = Number(v.scale) > 0 ? Number(v.scale) : 1;
    var out = {
      w: Number(v.w) || 800, h: Number(v.h) || 600,
      camX: Number(v.camX) || 0, camY: Number(v.camY) || 0,
      scale: scale, time: Number(v.time) || 0,
      env: env, envNext: next, envT: t
    };
    /* 0 down in the mist, 1 up in open sky. */
    var centreY = out.camY + out.h / (2 * scale);
    out.alt = smooth((-centreY - 250) / 540);
    return out;
  }

  /* How present a biome's signature features should be (0..1). */
  function envWeight(v, name) {
    var w = 0;
    if (v.env === name) w += 1 - v.envT;
    if (v.envNext === name) w += v.envT;
    return clamp(w, 0, 1);
  }

  /* Blend one palette colour across the biome crossfade. */
  function blendPal(v, pick) {
    var a = pick(pal(v.env));
    if (!v.envT) return typeof a === 'string' ? rgb(a) : a;
    return mixC(a, pick(pal(v.envNext)), v.envT);
  }

  /* ---------------- sprite cache ---------------- */

  var _sprites = {};
  var SS = 2; /* supersample so sprites stay crisp on retina */

  function sprite(key, w, h, paint) {
    var s = _sprites[key];
    if (s) return s;
    var c = document.createElement('canvas');
    c.width = Math.ceil(w * SS); c.height = Math.ceil(h * SS);
    var g = c.getContext('2d');
    g.scale(SS, SS);
    g.lineJoin = 'round'; g.lineCap = 'round';
    paint(g, w, h);
    s = { c: c, w: w, h: h };
    _sprites[key] = s;
    return s;
  }

  function drawSpr(ctx, s, x, y, w, h) {
    ctx.drawImage(s.c, x - w / 2, y - h / 2, w, h);
  }

  /* ---------------- shared little shapes ---------------- */

  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function ell(ctx, x, y, rx, ry, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot || 0, 0, TAU);
  }

  /* A single pointed leaf, tip toward +x, with a centre vein. */
  function leafShape(ctx, x, y, len, wid, rot, fill, vein) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.38, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.38, wid, 0, 0);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (vein) {
      ctx.beginPath();
      ctx.moveTo(len * 0.06, 0);
      ctx.quadraticCurveTo(len * 0.5, -wid * 0.12, len * 0.94, 0);
      ctx.strokeStyle = vein; ctx.lineWidth = Math.max(0.7, len * 0.045); ctx.stroke();
    }
    ctx.restore();
  }

  /* Soft radial glow disc. */
  function glow(ctx, x, y, r, colour, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, alpha(colour, a));
    g.addColorStop(0.55, alpha(colour, a * 0.35));
    g.addColorStop(1, alpha(colour, 0));
    ctx.fillStyle = g;
    circ(ctx, x, y, r); ctx.fill();
  }

  /* ============================================================
     PRE-RENDERED SPRITES
     ============================================================ */

  /* ---- canopy puff -------------------------------------------------
     A cloud of rounded leaf masses: deep shadow belly, body green,
     sunlit crown offset toward the light, scalloped leaf detail and
     a few strands dangling underneath. Nominal r = 100, painted
     wider than tall the way real jungle crowns spread.              */
  function puffSprite(key, cols, variant, detail) {
    return sprite('puff|' + key + '|' + variant, 330, 262, function (g) {
      var R = rng(1000 + variant * 137 + key.length * 31);
      var cx = 165, cy = 118;
      var blobs = [];
      var i, a, d;

      /* Crown skeleton: one fat heart + a ring of shoulders. */
      blobs.push({ x: cx, y: cy - 6, r: 74 });
      var ring = 9;
      for (i = 0; i < ring; i++) {
        a = (i / ring) * TAU + R() * 0.35;
        d = 0.72 + R() * 0.3;
        blobs.push({
          x: cx + Math.cos(a) * 88 * d,
          y: cy + Math.sin(a) * 52 * d - 4,
          r: 34 + R() * 26
        });
      }
      for (i = 0; i < 7; i++) { /* extra knuckles for a ragged silhouette */
        a = R() * TAU;
        blobs.push({
          x: cx + Math.cos(a) * (70 + R() * 55),
          y: cy + Math.sin(a) * (30 + R() * 34),
          r: 18 + R() * 20
        });
      }

      function layer(colour, dx, dy, shrink, onlyTop) {
        g.fillStyle = colour;
        for (var j = 0; j < blobs.length; j++) {
          var b = blobs[j];
          if (onlyTop && b.y > cy + 26) continue;
          circ(g, b.x + dx, b.y + dy, b.r * shrink); g.fill();
        }
      }

      /* Dangling strands first, so the crown swallows their roots. */
      if (detail) {
        for (i = 0; i < 6; i++) {
          var sx = cx + (R() - 0.5) * 210;
          var sy = cy + 34 + R() * 26;
          var len = 26 + R() * 46;
          var sway = (R() - 0.5) * 22;
          g.strokeStyle = cols[0]; g.lineWidth = 3;
          g.beginPath(); g.moveTo(sx, sy);
          g.quadraticCurveTo(sx + sway * 0.3, sy + len * 0.6, sx + sway, sy + len);
          g.stroke();
          for (var k = 1; k <= 3; k++) {
            var t = k / 3.4;
            leafShape(g, sx + sway * t * t, sy + len * t, 13 - k * 2, 4.6,
              (k % 2 ? 0.7 : 2.2) + R() * 0.4, cols[1], null);
          }
        }
      }

      layer(cols[0], 0, 7, 1.04, false);          /* shadow belly   */
      layer(cols[1], 0, 0, 1.0, false);           /* body           */
      layer(cols[2], -7, -13, 0.82, false);       /* lit upper mass */
      layer(cols[3], -13, -26, 0.55, true);       /* sun-kissed top */
      if (cols[4]) layer(cols[4], -18, -38, 0.3, true);

      /* Scalloped leaf clusters — little crescents that read as foliage. */
      var n = detail ? 130 : 70;
      for (i = 0; i < n; i++) {
        var b2 = blobs[(R() * blobs.length) | 0];
        a = R() * TAU; d = Math.sqrt(R()) * b2.r * 0.92;
        var x = b2.x + Math.cos(a) * d;
        var y = b2.y + Math.sin(a) * d * 0.85;
        var lit = clamp((cy - y) / 110 + 0.5, 0, 1);   /* higher = sunnier */
        var ci = lit > 0.72 && R() > 0.35 ? Math.min(4, cols.length - 1)
               : lit > 0.45 ? 3 : lit > 0.22 ? 2 : (R() > 0.5 ? 1 : 0);
        var r = 5 + R() * 9;
        g.fillStyle = alpha(cols[Math.min(ci, cols.length - 1)], 0.5 + R() * 0.5);
        circ(g, x, y, r); g.fill();
        if (detail && R() > 0.55) {  /* crescent shade under each cluster */
          g.fillStyle = alpha(cols[0], 0.35);
          ell(g, x + r * 0.15, y + r * 0.62, r * 0.8, r * 0.34, 0.2); g.fill();
        }
      }

      /* Individual leaves catching the light along the crown. */
      if (detail) {
        for (i = 0; i < 46; i++) {
          var b3 = blobs[(R() * blobs.length) | 0];
          a = -Math.PI * (0.08 + R() * 0.85);
          var lx = b3.x + Math.cos(a) * b3.r * (0.55 + R() * 0.5);
          var ly = b3.y + Math.sin(a) * b3.r * (0.55 + R() * 0.5) - 6;
          leafShape(g, lx, ly, 10 + R() * 9, 3.4 + R() * 2,
            a + (R() - 0.5) * 1.2,
            alpha(cols[cols.length - 1], 0.75 + R() * 0.25), alpha(cols[1], 0.5));
        }
        /* A blush of tiny blossoms here and there. */
        if (variant % 2 === 0) {
          for (i = 0; i < 14; i++) {
            var b4 = blobs[(R() * blobs.length) | 0];
            var fx = b4.x + (R() - 0.5) * b4.r * 1.5;
            var fy = b4.y + (R() - 0.7) * b4.r;
            g.fillStyle = R() > 0.5 ? 'rgba(255,183,197,0.9)' : 'rgba(255,224,150,0.9)';
            circ(g, fx, fy, 2.4 + R() * 1.6); g.fill();
            g.fillStyle = 'rgba(255,255,240,0.95)';
            circ(g, fx, fy, 1.1); g.fill();
          }
        }
      }

      /* Soft shade pooling in the belly. */
      var grad = g.createLinearGradient(0, cy + 6, 0, cy + 96);
      grad.addColorStop(0, alpha(cols[0], 0));
      grad.addColorStop(1, alpha(cols[0], 0.55));
      g.fillStyle = grad;
      ell(g, cx, cy + 52, 138, 52, 0); g.fill();
    });
  }

  function puffFor(envName, layerName, seed) {
    var variant = seedInt(seed) % 4;
    if (layerName === 'vivid') return puffSprite('vivid', VIVID, variant, true);
    return puffSprite(envName + layerName, pal(envName)[layerName], variant, layerName === 'near');
  }

  /* Draw a puff whose nominal radius is r (it spreads wider than tall). */
  function blitPuff(ctx, s, x, y, r) {
    drawSpr(ctx, s, x, y + r * 0.1, r * 3.3, r * 2.62);
  }

  /* ---- cloud ------------------------------------------------------- */
  function cloudSprite(variant, kind) {
    var TONES = {
      day:   ['rgba(150,190,214,0.5)', 'rgba(214,236,246,0.92)', 'rgba(255,255,255,0.98)', 'rgba(255,255,255,0.95)'],
      warm:  ['rgba(196,128,140,0.55)', 'rgba(250,196,168,0.92)', 'rgba(255,232,200,0.98)', 'rgba(255,246,220,0.95)'],
      dusk:  ['rgba(38,34,78,0.6)', 'rgba(86,72,128,0.92)', 'rgba(130,112,168,0.96)', 'rgba(190,172,220,0.9)']
    };
    var tone = TONES[kind] || TONES.day;
    return sprite('cloud|' + variant + '|' + kind, 340, 150, function (g) {
      var R = rng(500 + variant * 71);
      var puffs = [];
      var i;
      puffs.push({ x: 170, y: 84, r: 52 });
      for (i = 0; i < 11; i++) {
        var t = i / 10;
        puffs.push({
          x: 42 + t * 256 + (R() - 0.5) * 26,
          y: 92 - Math.sin(t * Math.PI) * (26 + R() * 22) + (R() - 0.5) * 12,
          r: 20 + Math.sin(t * Math.PI) * 26 + R() * 14
        });
      }
      function pass(colour, dy, shrink) {
        g.fillStyle = colour;
        for (var j = 0; j < puffs.length; j++) {
          circ(g, puffs[j].x, puffs[j].y + dy, puffs[j].r * shrink); g.fill();
        }
        ell(g, 170, 98 + dy, 138, 26 * shrink, 0); g.fill();
      }
      pass(tone[0], 9, 1.0);
      pass(tone[1], 3, 0.97);
      pass(tone[2], -4, 0.88);
      /* Sunlit crests */
      g.fillStyle = tone[3];
      for (i = 0; i < puffs.length; i++) {
        var p = puffs[i];
        if (p.r > 34) { ell(g, p.x - p.r * 0.18, p.y - p.r * 0.52, p.r * 0.55, p.r * 0.3, -0.25); g.fill(); }
      }
    });
  }

  /* ---- background trunk --------------------------------------------
     A tall rainforest bole: buttress roots, a gentle lean, bark
     fissures, moss, a liana spiralling up it and a few bare limbs.
     Painted 200 x 560, base at the bottom centre.                    */
  function trunkSprite(envName, layerName, variant) {
    var base = layerName === 'near' ? pal(envName).trunkNear : pal(envName).trunkMid;
    var greens = pal(envName)[layerName === 'near' ? 'near' : 'mid'];
    return sprite('trunk|' + envName + layerName + '|' + variant, 220, 570, function (g) {
      var R = rng(2200 + variant * 211 + envName.length * 17);
      var bx = 110, by = 566, topY = 26;
      var lean = (R() - 0.5) * 56;
      var wBase = 30 + R() * 10, wTop = 11 + R() * 5;
      var i;

      function spineX(t) { /* t: 0 base -> 1 top */
        return bx + lean * t * t + Math.sin(t * 4.2 + variant) * 5 * t;
      }
      function halfW(t) { return lerp(wBase, wTop, Math.pow(t, 0.8)) / 2; }

      /* Bare limbs reaching out of the crown zone. */
      g.lineCap = 'round';
      for (i = 0; i < 5; i++) {
        var t0 = 0.68 + R() * 0.3;
        var dir = i % 2 ? 1 : -1;
        var sx = spineX(t0), sy = lerp(by, topY, t0);
        var ex = sx + dir * (52 + R() * 58), ey = sy - 26 - R() * 52;
        g.strokeStyle = shade(base, -0.12);
        g.lineWidth = 10 - t0 * 4;
        g.beginPath(); g.moveTo(sx, sy);
        g.quadraticCurveTo(sx + dir * 34, sy - 6, ex, ey); g.stroke();
        g.lineWidth = 4;
        g.beginPath(); g.moveTo(ex, ey);
        g.quadraticCurveTo(ex + dir * 16, ey - 14, ex + dir * (10 + R() * 22), ey - 34 - R() * 20);
        g.stroke();
      }

      /* Bole silhouette with buttress roots. */
      g.beginPath();
      g.moveTo(bx - wBase * 1.9, by);
      g.quadraticCurveTo(bx - wBase * 0.95, by - 16, bx - halfW(0.06) - 4, by - 74);
      for (i = 1; i <= 10; i++) {
        var t = i / 10;
        g.lineTo(spineX(t) - halfW(t), lerp(by, topY, t));
      }
      g.quadraticCurveTo(spineX(1), topY - 14, spineX(1) + halfW(1), topY);
      for (i = 9; i >= 1; i--) {
        var t2 = i / 10;
        g.lineTo(spineX(t2) + halfW(t2), lerp(by, topY, t2));
      }
      g.quadraticCurveTo(bx + wBase * 0.95, by - 16, bx + wBase * 1.9, by);
      g.closePath();
      var grad = g.createLinearGradient(bx - wBase, 0, bx + wBase, 0);
      grad.addColorStop(0, shade(base, -0.42));
      grad.addColorStop(0.34, shade(base, 0.14));
      grad.addColorStop(0.58, base);
      grad.addColorStop(1, shade(base, -0.5));
      g.fillStyle = grad; g.fill();

      g.save(); g.clip();
      /* Bark fissures following the bole. */
      for (i = 0; i < 26; i++) {
        var off = (R() - 0.5) * 1.7;
        var tA = R() * 0.5, tB = tA + 0.18 + R() * 0.5;
        g.strokeStyle = R() > 0.45 ? alpha('#201409', 0.28 + R() * 0.25)
                                   : 'rgba(255,230,190,0.16)';
        g.lineWidth = 1.4 + R() * 2.4;
        g.beginPath();
        for (var k = 0; k <= 6; k++) {
          var tt = lerp(tA, Math.min(1, tB), k / 6);
          var px = spineX(tt) + off * halfW(tt) + Math.sin(tt * 22 + i) * 2;
          var py = lerp(by, topY, tt);
          if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.stroke();
      }
      /* Knot holes */
      for (i = 0; i < 3; i++) {
        var tk = 0.2 + R() * 0.6;
        var kx = spineX(tk) + (R() - 0.5) * halfW(tk), ky = lerp(by, topY, tk);
        g.fillStyle = 'rgba(24,14,6,0.75)';
        ell(g, kx, ky, 4.5, 7, 0.15); g.fill();
        g.strokeStyle = 'rgba(255,225,180,0.35)'; g.lineWidth = 2;
        ell(g, kx, ky, 7, 10, 0.15); g.stroke();
      }
      /* Moss creeping up the shaded side */
      for (i = 0; i < 60; i++) {
        var tm = Math.pow(R(), 1.6) * 0.85;
        var mx = spineX(tm) - halfW(tm) * (0.25 + R() * 0.75);
        var my = lerp(by, topY, tm) + (R() - 0.5) * 26;
        g.fillStyle = alpha(greens[1 + ((R() * 3) | 0)], 0.35 + R() * 0.45);
        ell(g, mx, my, 4 + R() * 9, 3 + R() * 6, R() * 3); g.fill();
      }
      g.restore();

      /* A liana spiralling up the trunk, leaves and all. */
      var turns = 3.2 + R() * 1.4, phase = R() * TAU;
      for (var pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? greens[2] : greens[0];
        g.lineWidth = pass ? 3 : 5.5;
        g.beginPath();
        var started = false;
        for (i = 0; i <= 90; i++) {
          var tv = i / 90 * 0.94;
          var s = Math.sin(phase + tv * turns * TAU);
          if (s < -0.25) { started = false; continue; }  /* passes behind */
          var px2 = spineX(tv) + s * (halfW(tv) + 2);
          var py2 = lerp(by, topY, tv);
          if (!started) { g.moveTo(px2, py2); started = true; } else g.lineTo(px2, py2);
        }
        g.stroke();
      }
      for (i = 0; i < 22; i++) {
        var tl = R() * 0.92;
        var sl = Math.sin(phase + tl * turns * TAU);
        if (sl < -0.1) continue;
        leafShape(g, spineX(tl) + sl * (halfW(tl) + 3), lerp(by, topY, tl),
          12 + R() * 10, 4.5, (sl >= 0 ? -0.5 : 2.6) + (R() - 0.5),
          greens[2 + ((R() * 2) | 0)], alpha(greens[0], 0.6));
      }

      /* Epiphyte ferns tucked into the forks. */
      for (i = 0; i < 3; i++) {
        var tf = 0.45 + R() * 0.5;
        var fx = spineX(tf) + (i % 2 ? 1 : -1) * halfW(tf);
        var fy = lerp(by, topY, tf);
        for (var f = 0; f < 7; f++) {
          leafShape(g, fx, fy, 20 + R() * 16, 4,
            -Math.PI / 2 + (f - 3) * 0.42 + (R() - 0.5) * 0.2,
            greens[2], alpha(greens[0], 0.55));
        }
      }
    });
  }

  /* ---- big tropical leaf (wild biome / foreground) ---------------- */
  function bigLeafSprite(variant, dark) {
    return sprite('bigleaf|' + variant + '|' + (dark ? 1 : 0), 260, 130, function (g) {
      var R = rng(800 + variant * 53);
      var cols = dark ? ['#0d2b20', '#143a2a', '#1d4f36'] : ['#173f30', '#1f5c3e', '#2c7a50'];
      /* Banana-leaf blade arcing to the right, split by the wind. */
      g.save();
      g.translate(8, 96);
      var len = 238, droop = 34 + R() * 26;
      function spine(t) {
        return [t * len, -Math.sin(t * Math.PI * 0.72) * 62 + t * t * droop];
      }
      var i, t, p;
      for (var side = -1; side <= 1; side += 2) {
        g.beginPath();
        g.moveTo(0, 0);
        for (i = 0; i <= 24; i++) {
          t = i / 24; p = spine(t);
          var wid = Math.sin(Math.pow(t, 0.75) * Math.PI) * (side < 0 ? 30 : 24);
          g.lineTo(p[0], p[1] + side * wid);
        }
        for (i = 24; i >= 0; i--) { p = spine(i / 24); g.lineTo(p[0], p[1]); }
        g.closePath();
        var grad = g.createLinearGradient(0, -70, 0, 40);
        grad.addColorStop(0, cols[2]); grad.addColorStop(0.55, cols[1]); grad.addColorStop(1, cols[0]);
        g.fillStyle = grad; g.fill();
      }
      /* Ribs + wind splits */
      for (i = 2; i < 30; i++) {
        t = i / 30; p = spine(t);
        var w2 = Math.sin(Math.pow(t, 0.75) * Math.PI);
        g.strokeStyle = 'rgba(6,24,16,0.4)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(p[0], p[1]);
        g.lineTo(p[0] + 9, p[1] - w2 * 29); g.stroke();
        g.beginPath(); g.moveTo(p[0], p[1]);
        g.lineTo(p[0] + 9, p[1] + w2 * 23); g.stroke();
        if (i % 6 === 2) { /* a torn split */
          g.strokeStyle = 'rgba(4,16,12,0.85)'; g.lineWidth = 3.4;
          g.beginPath(); g.moveTo(p[0] + 4, p[1] - w2 * 8);
          g.lineTo(p[0] + 11, p[1] - w2 * 31); g.stroke();
        }
      }
      g.strokeStyle = dark ? '#1d4f36' : '#3d8f5c'; g.lineWidth = 4;
      g.beginPath();
      for (i = 0; i <= 24; i++) { p = spine(i / 24); if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); }
      g.stroke();
      g.restore();
    });
  }

  /* ---- hanging leaf cluster (foreground framing) ------------------ */
  function leafClusterSprite(variant) {
    return sprite('cluster|' + variant, 280, 240, function (g) {
      var R = rng(3400 + variant * 97);
      var cols = ['#0b261b', '#113526', '#184631', '#205c3c'];
      var i;
      /* Soft dark masses first — the cluster is meant to feel out of focus. */
      g.shadowColor = 'rgba(8,28,19,0.9)'; g.shadowBlur = 14;
      for (i = 0; i < 16; i++) {
        var x = 30 + R() * 220, y = R() * 90 + Math.abs(x - 140) * 0.12;
        g.fillStyle = cols[(R() * 2) | 0];
        circ(g, x, y, 26 + R() * 34); g.fill();
      }
      g.shadowBlur = 0;
      for (i = 0; i < 90; i++) {
        var lx = 8 + R() * 264;
        var ly = R() * R() * 150;
        leafShape(g, lx, ly, 26 + R() * 34, 7 + R() * 6,
          Math.PI / 2 + (R() - 0.5) * 2.4,
          cols[(R() * cols.length) | 0], 'rgba(70,150,100,0.35)');
      }
      /* Two vines trailing out of the cluster. */
      for (i = 0; i < 3; i++) {
        var vx = 50 + R() * 180, vlen = 90 + R() * 110, sway = (R() - 0.5) * 40;
        g.strokeStyle = '#102e21'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(vx, 20);
        g.quadraticCurveTo(vx + sway * 0.2, vlen * 0.6, vx + sway, vlen + 30); g.stroke();
        for (var k = 1; k < 6; k++) {
          var t = k / 6;
          leafShape(g, vx + sway * t * t, 20 + vlen * t, 20 - k * 2, 6,
            (k % 2 ? 0.6 : 2.4) + R() * 0.5, cols[1 + ((R() * 3) | 0)], null);
        }
      }
    });
  }

  /* ---- banana -------------------------------------------------------
     A plump crescent with ridges, a glossy highlight, brown tip and
     a green stem. Painted 64 x 64 around its centre.                 */
  function bananaSprite() {
    return sprite('banana', 72, 72, function (g) {
      g.translate(36, 38); g.rotate(-0.32);
      /* Soft contact shade inside the curve */
      g.fillStyle = 'rgba(120,70,0,0.18)';
      ell(g, 2, 16, 24, 7, 0); g.fill();

      function bodyPath(inset) {
        g.beginPath();
        g.moveTo(-24, -10 + inset * 0.4);                              /* tip */
        g.bezierCurveTo(-20, 12 - inset, -2, 22 - inset, 12, 16 - inset);
        g.bezierCurveTo(20, 12, 24, 2, 25, -13 + inset * 0.3);        /* to stem */
        g.bezierCurveTo(18, -2 + inset, 8, 4 + inset * 0.6, -2, 4 + inset * 0.6);
        g.bezierCurveTo(-12, 4, -19, -1, -24, -10 + inset * 0.4);
        g.closePath();
      }
      var grad = g.createLinearGradient(0, -16, 0, 24);
      grad.addColorStop(0, '#ffe98a');
      grad.addColorStop(0.38, '#ffd23e');
      grad.addColorStop(0.78, '#f5a91c');
      grad.addColorStop(1, '#d97e0d');
      bodyPath(0); g.fillStyle = grad; g.fill();
      g.strokeStyle = 'rgba(150,85,5,0.55)'; g.lineWidth = 1.6; g.stroke();

      g.save(); bodyPath(0); g.clip();
      /* Belly shade + top light */
      var sh = g.createLinearGradient(0, 2, 0, 26);
      sh.addColorStop(0, 'rgba(190,100,0,0)');
      sh.addColorStop(1, 'rgba(165,78,0,0.5)');
      g.fillStyle = sh; g.fillRect(-32, -20, 68, 50);
      g.fillStyle = 'rgba(255,246,190,0.85)';
      g.beginPath();
      g.moveTo(-20, -6);
      g.bezierCurveTo(-10, 2, 6, 4, 18, -4);
      g.bezierCurveTo(8, 9, -8, 9, -20, -6);
      g.closePath(); g.fill();
      /* Ridges running tip to stem */
      var ridges = [
        [-23, -7, -12, 8, 4, 11, 23, -6],
        [-22, -3, -10, 13, 6, 16, 24, -2],
        [-20, -9, -8, 3, 8, 5, 24, -10]
      ];
      for (var i = 0; i < ridges.length; i++) {
        var r = ridges[i];
        g.strokeStyle = i === 2 ? 'rgba(255,240,170,0.8)' : 'rgba(185,105,8,0.5)';
        g.lineWidth = i === 2 ? 2.6 : 1.8;
        g.beginPath(); g.moveTo(r[0], r[1]);
        g.bezierCurveTo(r[2], r[3], r[4], r[5], r[6], r[7]); g.stroke();
      }
      /* Glossy streak */
      g.strokeStyle = 'rgba(255,255,235,0.95)'; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(-14, 0);
      g.bezierCurveTo(-4, 6, 6, 6, 15, 0); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-6, 3.4); g.quadraticCurveTo(2, 6, 10, 2.4); g.stroke();
      /* A few ripe freckles */
      g.fillStyle = 'rgba(150,85,20,0.45)';
      [[-8, 13, 1.6], [4, 15, 1.3], [13, 9, 1.1], [-16, 6, 1.2]].forEach(function (f) {
        circ(g, f[0], f[1], f[2]); g.fill();
      });
      g.restore();

      /* Brown blossom tip */
      g.fillStyle = '#6b4423';
      g.beginPath();
      g.moveTo(-24, -10); g.quadraticCurveTo(-29, -13, -27, -7);
      g.quadraticCurveTo(-26, -3, -21, -4);
      g.quadraticCurveTo(-23, -7, -24, -10);
      g.closePath(); g.fill();
      /* Stem */
      g.strokeStyle = '#7a8c2e'; g.lineWidth = 6.5;
      g.beginPath(); g.moveTo(24, -11);
      g.quadraticCurveTo(28, -19, 25, -26); g.stroke();
      g.strokeStyle = '#a9bd4e'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(22.6, -12);
      g.quadraticCurveTo(26, -19, 23.6, -25); g.stroke();
      g.fillStyle = '#5d6e22';
      ell(g, 25, -26.5, 3.6, 2.2, -0.4); g.fill();
    });
  }

  /* ---- mossy boulder ------------------------------------------------
     Faceted stone, nominal radius 60, mossy cap and little ferns.   */
  function rockSprite(variant) {
    return sprite('rock|' + variant, 168, 156, function (g) {
      var R = rng(6100 + variant * 149);
      var cx = 84, cy = 84, pts = [], i;
      var n = 11;
      for (i = 0; i < n; i++) {
        var a = (i / n) * TAU - Math.PI / 2;
        var r = 52 + R() * 15 - (Math.sin(a) > 0.6 ? 6 : 0);
        pts.push([cx + Math.cos(a) * r * 1.12, cy + Math.sin(a) * r * 0.92]);
      }
      function outline() {
        g.beginPath();
        var m = pts.length;
        var mx = (pts[0][0] + pts[m - 1][0]) / 2, my = (pts[0][1] + pts[m - 1][1]) / 2;
        g.moveTo(mx, my);
        for (var j = 0; j < m; j++) {
          var p = pts[j], q = pts[(j + 1) % m];
          g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
        }
        g.closePath();
      }
      var grad = g.createLinearGradient(cx - 50, cy - 62, cx + 44, cy + 64);
      grad.addColorStop(0, '#aebdb8');
      grad.addColorStop(0.35, '#7e918c');
      grad.addColorStop(0.72, '#576b68');
      grad.addColorStop(1, '#374a48');
      outline(); g.fillStyle = grad; g.fill();

      g.save(); outline(); g.clip();
      /* Facets */
      for (i = 0; i < 9; i++) {
        var fx = cx + (R() - 0.5) * 110, fy = cy + (R() - 0.5) * 96;
        var s = 22 + R() * 38;
        g.fillStyle = R() > 0.5 ? 'rgba(255,255,245,0.13)' : 'rgba(16,32,32,0.16)';
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx + s, fy + (R() - 0.5) * 26);
        g.lineTo(fx + s * 0.4, fy + s * 0.8);
        g.lineTo(fx - s * 0.5, fy + s * 0.45);
        g.closePath(); g.fill();
      }
      /* Sunlit shoulder */
      g.fillStyle = 'rgba(255,250,225,0.5)';
      ell(g, cx - 26, cy - 42, 38, 15, -0.42); g.fill();
      /* Cracks */
      g.strokeStyle = 'rgba(22,36,36,0.55)';
      for (i = 0; i < 4; i++) {
        var x = cx + (R() - 0.5) * 84, y = cy - 30 + R() * 30;
        g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(x, y);
        for (var k = 0; k < 4; k++) { x += (R() - 0.5) * 26; y += 10 + R() * 14; g.lineTo(x, y); }
        g.stroke();
      }
      /* Speckle */
      for (i = 0; i < 90; i++) {
        g.fillStyle = R() > 0.5 ? 'rgba(255,255,240,0.22)' : 'rgba(14,28,28,0.22)';
        circ(g, cx + (R() - 0.5) * 128, cy + (R() - 0.5) * 112, 0.8 + R() * 1.8); g.fill();
      }
      /* Damp shade at the foot */
      var damp = g.createLinearGradient(0, cy + 14, 0, cy + 68);
      damp.addColorStop(0, 'rgba(12,34,30,0)');
      damp.addColorStop(1, 'rgba(12,34,30,0.55)');
      g.fillStyle = damp; g.fillRect(0, cy, 168, 80);
      g.restore();

      outline();
      g.strokeStyle = 'rgba(24,42,42,0.5)'; g.lineWidth = 2.4; g.stroke();

      /* Moss cap with tufts */
      for (i = 0; i < 46; i++) {
        var t = R();
        var mx2 = cx + (t - 0.5) * 118;
        var my2 = cy - 46 + Math.pow(Math.abs(t - 0.5) * 2, 2) * 30 + (R() - 0.5) * 14;
        g.fillStyle = ['#1f6b45', '#2b8a55', '#3fae68', '#69c97c'][(R() * 4) | 0];
        ell(g, mx2, my2, 6 + R() * 11, 4 + R() * 6, (R() - 0.5) * 0.8); g.fill();
      }
      for (i = 0; i < 26; i++) { /* moss dripping down the face */
        var dx = cx + (R() - 0.5) * 104;
        g.fillStyle = 'rgba(35,110,70,' + (0.3 + R() * 0.4) + ')';
        ell(g, dx, cy - 26 + R() * 44, 3 + R() * 5, 6 + R() * 12, 0.1); g.fill();
      }
      /* Tiny ferns + a mushroom in the cracks */
      for (i = 0; i < 3; i++) {
        var gx = cx + (R() - 0.5) * 88, gy = cy - 40 + R() * 16;
        for (var f = 0; f < 6; f++) {
          leafShape(g, gx, gy, 15 + R() * 10, 3.2,
            -Math.PI / 2 + (f - 2.5) * 0.46, '#2f9a5e', 'rgba(14,60,38,0.6)');
        }
      }
      if (variant % 2 === 0) {
        var ux = cx + 34, uy = cy - 30;
        g.fillStyle = '#f2e4c8';
        g.fillRect(ux - 2.4, uy - 2, 4.8, 9);
        g.fillStyle = '#d9534a';
        g.beginPath(); g.arc(ux, uy - 1, 9, Math.PI, 0); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,245,225,0.95)';
        circ(g, ux - 3.4, uy - 6, 1.9); g.fill();
        circ(g, ux + 3.6, uy - 4.4, 1.4); g.fill();
      }
    });
  }

  /* ---- spike plant --------------------------------------------------
     A grumpy purple thorn-bush, ~76 wide, base at the bottom.
     Menacing enough to read as danger, cute enough to forgive.      */
  function spikeSprite(variant) {
    return sprite('spike|' + variant, 132, 128, function (g) {
      var R = rng(7200 + variant * 83);
      var cx = 66, by = 124, i;

      /* Ground shadow + splayed base leaves */
      g.fillStyle = 'rgba(10,30,22,0.35)';
      ell(g, cx, by - 2, 46, 8, 0); g.fill();
      for (i = 0; i < 9; i++) {
        var a = lerp(2.9, 0.24, i / 8) + (R() - 0.5) * 0.16;  /* splayed flat */
        leafShape(g, cx + Math.cos(a) * 10, by - 9, 30 + Math.abs(Math.cos(a)) * 18 + R() * 8, 8,
          a, i % 2 ? '#1d5c3e' : '#276e49', 'rgba(10,40,26,0.6)');
      }

      /* Bulbous body */
      var grad = g.createRadialGradient(cx - 12, by - 46, 6, cx, by - 26, 46);
      grad.addColorStop(0, '#7c4a9e');
      grad.addColorStop(0.55, '#5b2f7d');
      grad.addColorStop(1, '#3a1c55');
      g.fillStyle = grad;
      ell(g, cx, by - 24, 34, 27, 0); g.fill();
      /* Belly segments */
      g.strokeStyle = 'rgba(30,12,50,0.5)'; g.lineWidth = 2.4;
      for (i = -2; i <= 2; i++) {
        g.beginPath();
        g.moveTo(cx + i * 12, by - 48 + Math.abs(i) * 4);
        g.quadraticCurveTo(cx + i * 15, by - 26, cx + i * 12, by - 4);
        g.stroke();
      }
      g.fillStyle = 'rgba(214,170,255,0.5)';
      ell(g, cx - 14, by - 42, 13, 7, -0.5); g.fill();
      /* Spots */
      for (i = 0; i < 16; i++) {
        g.fillStyle = 'rgba(196,140,240,' + (0.35 + R() * 0.4) + ')';
        circ(g, cx + (R() - 0.5) * 56, by - 8 - R() * 38, 1.6 + R() * 2.6); g.fill();
      }

      /* Thorns — long curved cones, bone tips, poison blush */
      var thorns = [
        [-30, 30, -0.95, 46], [-19, 44, -0.55, 62], [-6, 50, -0.18, 74],
        [7, 50, 0.16, 78], [19, 44, 0.52, 64], [30, 30, 0.92, 48],
        [-36, 14, -1.3, 34], [36, 14, 1.3, 34], [0, 52, 0.0, 58]
      ];
      thorns.forEach(function (th, idx) {
        var bx = cx + th[0], baseY = by - th[1] + 14;
        var ang = -Math.PI / 2 + th[2];
        var len = th[3] * (0.92 + hash(variant * 10 + idx, 5) * 0.16);
        var wid = 8.5 - Math.abs(th[2]) * 2;
        var tipX = bx + Math.cos(ang) * len + Math.sin(ang) * -th[2] * 8;
        var tipY = baseY + Math.sin(ang) * len;
        var px = Math.cos(ang + Math.PI / 2), py = Math.sin(ang + Math.PI / 2);
        var tg = g.createLinearGradient(bx, baseY, tipX, tipY);
        tg.addColorStop(0, '#4a2568');
        tg.addColorStop(0.45, '#8a5aa8');
        tg.addColorStop(0.8, '#e8dcc8');
        tg.addColorStop(1, '#fff6e2');
        g.beginPath();
        g.moveTo(bx + px * wid, baseY + py * wid);
        g.quadraticCurveTo(bx + Math.cos(ang) * len * 0.55 + px * wid * 0.45,
                           baseY + Math.sin(ang) * len * 0.55 + py * wid * 0.45, tipX, tipY);
        g.quadraticCurveTo(bx + Math.cos(ang) * len * 0.5 - px * wid * 0.3,
                           baseY + Math.sin(ang) * len * 0.5 - py * wid * 0.3,
                           bx - px * wid, baseY - py * wid);
        g.closePath();
        g.fillStyle = tg; g.fill();
        g.strokeStyle = 'rgba(40,16,66,0.55)'; g.lineWidth = 1.4; g.stroke();
        /* Gloss down one side + a venom bead */
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2;
        g.beginPath();
        g.moveTo(bx + px * wid * 0.35, baseY + py * wid * 0.35 - 3);
        g.quadraticCurveTo(bx + Math.cos(ang) * len * 0.55, baseY + Math.sin(ang) * len * 0.55,
                           tipX - Math.cos(ang) * 7, tipY - Math.sin(ang) * 7);
        g.stroke();
        if (idx % 3 === 1) {
          g.fillStyle = 'rgba(140,230,120,0.95)';
          circ(g, tipX, tipY + 2, 2.8); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.9)';
          circ(g, tipX - 0.8, tipY + 1, 1); g.fill();
        }
      });

      /* Grumpy little face peeking between the thorns */
      var fy = by - 22;
      g.fillStyle = '#2a1440';
      ell(g, cx, fy + 8, 11, 7, 0); g.fill();           /* mouth hollow */
      g.fillStyle = '#fff3da';                          /* fangs */
      [-7, -2.5, 2.5, 7].forEach(function (dx, j) {
        g.beginPath();
        g.moveTo(cx + dx - 2, fy + 3.4);
        g.lineTo(cx + dx + 2, fy + 3.4);
        g.lineTo(cx + dx, fy + 3.4 + (j % 2 ? 5 : 7));
        g.closePath(); g.fill();
      });
      [-11, 11].forEach(function (dx) {                 /* eyes */
        g.fillStyle = '#fff8e8';
        ell(g, cx + dx, fy - 7, 6.4, 7.4, 0); g.fill();
        g.fillStyle = '#c22e3e';
        circ(g, cx + dx + (dx < 0 ? 1.4 : -1.4), fy - 6, 3.6); g.fill();
        g.fillStyle = '#1c0a14';
        circ(g, cx + dx + (dx < 0 ? 1.4 : -1.4), fy - 6, 1.9); g.fill();
        g.fillStyle = '#fff';
        circ(g, cx + dx + (dx < 0 ? 0.2 : -2.6), fy - 8, 1.2); g.fill();
        g.strokeStyle = '#2e1547'; g.lineWidth = 3.4;   /* angry brow */
        g.beginPath();
        g.moveTo(cx + dx - 7, fy - 17 + (dx < 0 ? 0 : 5));
        g.lineTo(cx + dx + 7, fy - 17 + (dx < 0 ? 5 : 0));
        g.stroke();
      });
    });
  }

  /* ---- horseshoe magnet --------------------------------------------- */
  function magnetSprite() {
    return sprite('magnet', 84, 88, function (g) {
      g.translate(42, 46);
      var R = 24, tube = 15;
      function shoe(colour, w, dy) {
        g.strokeStyle = colour; g.lineWidth = w; g.lineCap = 'butt';
        g.beginPath();
        g.moveTo(-R, 30 + dy);
        g.lineTo(-R, -2 + dy);
        g.arc(0, -2 + dy, R, Math.PI, 0, false);
        g.lineTo(R, 30 + dy);
        g.stroke();
        g.lineCap = 'round';
      }
      shoe('rgba(90,10,16,0.9)', tube + 5, 2.5);       /* outline / shade */
      var grad = g.createLinearGradient(-34, -36, 34, 34);
      grad.addColorStop(0, '#ff7a6b');
      grad.addColorStop(0.4, '#e8323c');
      grad.addColorStop(1, '#a81224');
      shoe(grad, tube, 0);
      /* Silver pole caps */
      [-R, R].forEach(function (x) {
        var cg = g.createLinearGradient(x - 8, 0, x + 8, 0);
        cg.addColorStop(0, '#8d9aa8'); cg.addColorStop(0.35, '#eef4fa');
        cg.addColorStop(0.65, '#c3cedb'); cg.addColorStop(1, '#7c8a9a');
        g.fillStyle = cg;
        g.beginPath();
        g.rect(x - tube / 2, 14, tube, 16);
        g.fill();
        g.strokeStyle = 'rgba(60,72,88,0.7)'; g.lineWidth = 1.6;
        g.strokeRect(x - tube / 2, 14, tube, 16);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillRect(x - tube / 2 + 2.4, 15.5, 3, 13);
      });
      /* Glossy sheen along the bend */
      g.strokeStyle = 'rgba(255,220,210,0.9)'; g.lineWidth = 4.4;
      g.beginPath(); g.arc(0, -2, R + 2.5, Math.PI * 1.08, Math.PI * 1.62); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-R - 3.4, -4); g.lineTo(-R - 3.4, 10); g.stroke();
      /* Little rivets */
      g.fillStyle = 'rgba(255,200,190,0.9)';
      circ(g, 0, -26, 2.4); g.fill();
    });
  }

  /* ---- golden star --------------------------------------------------- */
  function starPath(g, cx, cy, rOut, rIn, rot, round) {
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = rot + (i / 10) * TAU - Math.PI / 2;
      var r = i % 2 ? rIn : rOut;
      var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) { g.moveTo(x, y); continue; }
      if (round) {
        var pa = rot + ((i - 0.5) / 10) * TAU - Math.PI / 2;
        var pr = (rOut + rIn) / 2 * 1.04;
        g.quadraticCurveTo(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, x, y);
      } else g.lineTo(x, y);
    }
    g.closePath();
  }

  function starSprite() {
    return sprite('star', 92, 92, function (g) {
      var cx = 46, cy = 48;
      starPath(g, cx, cy + 3, 38, 17.5, 0, true);
      g.fillStyle = '#b96a05'; g.fill();
      var grad = g.createLinearGradient(cx - 30, cy - 40, cx + 26, cy + 38);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.35, '#ffd23e');
      grad.addColorStop(0.75, '#f7a91a');
      grad.addColorStop(1, '#e07f08');
      starPath(g, cx, cy, 38, 17.5, 0, true);
      g.fillStyle = grad; g.fill();
      g.strokeStyle = 'rgba(160,90,4,0.65)'; g.lineWidth = 2; g.stroke();
      /* Facets from the heart */
      g.save(); starPath(g, cx, cy, 38, 17.5, 0, true); g.clip();
      for (var i = 0; i < 5; i++) {
        var a = (i / 5) * TAU - Math.PI / 2;
        g.fillStyle = i % 2 ? 'rgba(190,105,0,0.20)' : 'rgba(255,250,210,0.28)';
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
        g.lineTo(cx + Math.cos(a + TAU / 10) * 20, cy + Math.sin(a + TAU / 10) * 20);
        g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(255,255,240,0.85)';
      ell(g, cx - 11, cy - 18, 13, 6.5, -0.7); g.fill();
      g.restore();
      /* Cheerful face */
      g.fillStyle = '#7a4303';
      ell(g, cx - 6.4, cy - 2, 2.5, 3.6, 0); g.fill();
      ell(g, cx + 6.4, cy - 2, 2.5, 3.6, 0); g.fill();
      g.fillStyle = '#fff';
      circ(g, cx - 7.2, cy - 3.4, 1.1); g.fill();
      circ(g, cx + 5.6, cy - 3.4, 1.1); g.fill();
      g.strokeStyle = '#7a4303'; g.lineWidth = 2.6;
      g.beginPath(); g.arc(cx, cy + 2.5, 6.4, 0.25, Math.PI - 0.25); g.stroke();
      g.fillStyle = 'rgba(255,140,90,0.55)';
      ell(g, cx - 12, cy + 4, 4.4, 2.8, 0); g.fill();
      ell(g, cx + 12, cy + 4, 4.4, 2.8, 0); g.fill();
    });
  }

  /* ---- single leaf ---------------------------------------------------- */
  function leafSprite() {
    return sprite('leaf', 44, 28, function (g) {
      g.translate(4, 14);
      var grad = g.createLinearGradient(0, -12, 0, 12);
      grad.addColorStop(0, '#4fbd6d'); grad.addColorStop(0.55, '#2b9757'); grad.addColorStop(1, '#1a6b40');
      leafShape(g, 0, 0, 36, 11, 0, grad, 'rgba(190,245,190,0.8)');
      g.strokeStyle = 'rgba(16,80,46,0.55)'; g.lineWidth = 1.2;
      for (var i = 1; i < 6; i++) {
        var x = i * 5.6;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 5, -7 + Math.abs(i - 3)); g.stroke();
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 5, 7 - Math.abs(i - 3)); g.stroke();
      }
      g.strokeStyle = '#6b7a2e'; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(1, 0); g.quadraticCurveTo(-3, 1, -4.5, 4); g.stroke();
    });
  }

  /* ---- soft mist bank ----------------------------------------------- */
  function mistSprite() {
    return sprite('mist', 420, 120, function (g) {
      var R = rng(99);
      for (var i = 0; i < 26; i++) {
        var x = 30 + R() * 360, y = 38 + R() * 46, r = 34 + R() * 58;
        var grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, 'rgba(255,255,255,0.16)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.save(); g.translate(x, y); g.scale(1, 0.34);
        circ(g, 0, 0, r); g.fill(); g.restore();
      }
    });
  }

  /* ============================================================
     BACKGROUND
     Vertical parallax is anchored at a reference camera of
     camY = -600, where every layer sits at its true world height.
     Fly above that and each layer sinks by its own parallax, so
     the near crowns drop away first, the far canopy settles along
     the bottom edge, and the sky, sun and clouds take the screen.
     ============================================================ */

  var REF_CAM_Y = -600;

  function layerY(v, worldY, p) {
    return ((worldY - REF_CAM_Y) - (v.camY - REF_CAM_Y) * p) * v.scale;
  }
  function layerX(v, x, p, drift) {
    return (x - v.camX * p + (drift || 0)) * v.scale;
  }

  /* Visit every deterministic index of a layer that could be visible. */
  function eachIndex(v, p, spacing, margin, drift, cb) {
    var cam = v.camX * p - (drift || 0);
    var a = Math.floor((cam - margin) / spacing);
    var b = Math.ceil((cam + v.w / v.scale + margin) / spacing);
    for (var i = a; i <= b; i++) cb(i);
  }

  function drawSky(ctx, v) {
    var stops = [0, 0.52, 1];
    var grad = ctx.createLinearGradient(0, 0, 0, v.h);
    for (var i = 0; i < 3; i++) {
      (function (i) {
        var low = blendPal(v, function (p) { return p.skyLow[i]; });
        var high = blendPal(v, function (p) { return p.skyHigh[i]; });
        grad.addColorStop(stops[i], css(mixC(low, high, v.alt)));
      })(i);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, v.w, v.h);

    /* Stars prick through in the wild dusk (and faintly at sunset). */
    var starA = envWeight(v, 'wild') + envWeight(v, 'heights') * 0.35 * v.alt;
    if (starA > 0.02) {
      var p = 0.05, spacing = 86;
      eachIndex(v, p, spacing, 60, 0, function (i) {
        for (var j = 0; j < 3; j++) {
          var h1 = hash(i * 7 + j, 41), h2 = hash(i * 7 + j, 42);
          var x = layerX(v, i * spacing + h1 * spacing, p);
          var y = (h2 * h2) * v.h * 0.62 + layerY(v, REF_CAM_Y, 0.06) * 0.4;
          if (y < -4 || y > v.h * 0.72) continue;
          var tw = 0.55 + 0.45 * Math.sin(v.time * (1.4 + h1 * 2.4) + h2 * TAU);
          ctx.fillStyle = 'rgba(255,250,230,' + (starA * tw * (0.35 + h1 * 0.65)) + ')';
          circ(ctx, x, y, (0.8 + h2 * 1.5) * Math.max(0.7, v.scale)); ctx.fill();
          if (h1 > 0.86) { /* a few with sparkle crosses */
            ctx.strokeStyle = 'rgba(255,250,230,' + (starA * tw * 0.7) + ')';
            ctx.lineWidth = 1.1;
            var r = 6 + h2 * 5;
            ctx.beginPath();
            ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
            ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
            ctx.stroke();
          }
        }
      });
    }
  }

  function sunPos(v) {
    return {
      x: v.w * 0.79 + Math.sin(v.camX * 0.00016) * v.w * 0.045,
      y: layerY(v, -492 - envWeight(v, 'heights') * -46, 0.13)
    };
  }

  function drawSun(ctx, v) {
    var s = sunPos(v);
    var wild = envWeight(v, 'wild');
    var heights = envWeight(v, 'heights');
    var R = (46 + heights * 26 + v.alt * 6) * v.scale;
    var glowC = blendPal(v, function (p) { return p.sunGlow; });
    var coreC = blendPal(v, function (p) { return p.sun; });

    if (wild < 0.98) {
      ctx.save();
      ctx.globalAlpha = 1 - wild;
      glow(ctx, s.x, s.y, R * 5.2, glowC, 0.5 + heights * 0.25);
      glow(ctx, s.x, s.y, R * 2.4, glowC, 0.75);
      /* Halo ring, then the disc itself */
      ctx.strokeStyle = css(glowC, 0.35); ctx.lineWidth = 3 * v.scale;
      circ(ctx, s.x, s.y, R * 1.28); ctx.stroke();
      var grad = ctx.createRadialGradient(s.x - R * 0.25, s.y - R * 0.3, R * 0.1, s.x, s.y, R);
      grad.addColorStop(0, '#fffef2');
      grad.addColorStop(0.55, css(coreC));
      grad.addColorStop(1, css(glowC));
      ctx.fillStyle = grad;
      circ(ctx, s.x, s.y, R); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,248,0.9)';
      circ(ctx, s.x - R * 0.18, s.y - R * 0.2, R * 0.62); ctx.fill();
      ctx.restore();
    }

    if (wild > 0.02) { /* the wilds get a crescent moon instead */
      ctx.save();
      ctx.globalAlpha = wild;
      var mr = 34 * v.scale;
      glow(ctx, s.x, s.y, mr * 4.4, '#b9a8e8', 0.42);
      ctx.translate(s.x, s.y); ctx.rotate(-0.42);
      ctx.beginPath();
      ctx.arc(0, 0, mr, 0, TAU);
      ctx.arc(mr * 0.52, -mr * 0.16, mr * 0.88, 0, TAU);
      ctx.fillStyle = '#f6efdc';
      ctx.fill('evenodd');
      ctx.fillStyle = 'rgba(196,184,160,0.55)';
      circ(ctx, -mr * 0.55, mr * 0.3, mr * 0.14); ctx.fill();
      circ(ctx, -mr * 0.72, -mr * 0.18, mr * 0.1); ctx.fill();
      circ(ctx, -mr * 0.3, mr * 0.68, mr * 0.09); ctx.fill();
      ctx.restore();
    }

    /* Sunbeams slanting through the canopy when you are down in it. */
    var beamA = (1 - v.alt) * (1 - wild) * 0.055;
    if (beamA > 0.015) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 5; i++) {
        var sway = Math.sin(v.time * 0.11 + i * 1.7) * 0.03;
        var a = 2.28 + i * 0.17 + sway;          /* down and to the left */
        var len = v.h * 1.5;
        var wdt = (26 + hash(i, 7) * 60) * v.scale;
        var ex = s.x + Math.cos(a) * len, ey = s.y + Math.sin(a) * len;
        var px = Math.cos(a + Math.PI / 2), py = Math.sin(a + Math.PI / 2);
        var bg = ctx.createLinearGradient(s.x, s.y, ex, ey);
        bg.addColorStop(0, css(glowC, beamA));
        bg.addColorStop(0.6, css(glowC, beamA * 0.45));
        bg.addColorStop(1, css(glowC, 0));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(s.x + px * wdt * 0.2, s.y + py * wdt * 0.2);
        ctx.lineTo(ex + px * wdt, ey + py * wdt);
        ctx.lineTo(ex - px * wdt, ey - py * wdt);
        ctx.lineTo(s.x - px * wdt * 0.2, s.y - py * wdt * 0.2);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawCloudRow(ctx, v, p, py, spacing, yMin, yMax, size, a, drift, salt) {
    var heights = envWeight(v, 'heights'), wild = envWeight(v, 'wild');
    eachIndex(v, p, spacing, 340, drift, function (i) {
      if (hash(i, salt) < 0.16) return;               /* gaps in the sky */
      var x = layerX(v, i * spacing + (hash(i, salt + 1) - 0.5) * spacing * 0.55, p, drift);
      var y = layerY(v, hRange(i, salt + 2, yMin, yMax), py);
      var w = size * (0.75 + hash(i, salt + 3) * 0.7) * v.scale;
      if (y < -w * 0.4 || y > v.h + w * 0.3) return;
      var variant = ((i % 4) + 4) % 4;
      var flip = hash(i, salt + 4) > 0.5 ? -1 : 1;
      ctx.save();
      ctx.translate(x, y); ctx.scale(flip, 1);
      var kinds = [
        ['day', 1 - Math.max(heights, wild)],
        ['warm', heights], ['dusk', wild]
      ];
      for (var k = 0; k < 3; k++) {
        if (kinds[k][1] <= 0.02) continue;
        ctx.globalAlpha = a * clamp(kinds[k][1], 0, 1);
        drawSpr(ctx, cloudSprite(variant, kinds[k][0]), 0, 0, w, w * 150 / 340);
      }
      ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  /* One ridge of jungle hills / peaks. */
  function drawRidge(ctx, v, opt) {
    var p = opt.p, spacing = opt.spacing;
    var peaks = [];
    eachIndex(v, p, spacing, spacing * 1.2, 0, function (i) {
      var x = i * spacing + (hash(i, opt.salt) - 0.5) * spacing * 0.34;
      var y = hRange(i, opt.salt + 1, opt.peakTop, opt.peakBot);
      peaks.push({ i: i, x: layerX(v, x, p), y: layerY(v, y, p), wy: y });
    });
    if (peaks.length < 2) return;
    var baseScreen = Math.max(v.h + 40, layerY(v, opt.base, p));

    /* Skyline points: valley, peak, valley... Peaks are pushed up a
       little because they become curve controls, which is what makes
       these read as jungle hills instead of pyramids. */
    var pts = [];
    peaks.forEach(function (pk, j) {
      if (j > 0) {
        var prev = peaks[j - 1];
        pts.push({
          x: (prev.x + pk.x) / 2,
          y: Math.max(prev.y, pk.y) + (40 + hash(pk.i, opt.salt + 2) * 46) * v.scale
        });
      }
      pts.push({ x: pk.x, y: pk.y - 34 * v.scale });
    });
    function skyline() {
      var first = pts[0], last = pts[pts.length - 1];
      ctx.moveTo(first.x - spacing * v.scale, first.y + 120 * v.scale);
      ctx.quadraticCurveTo(first.x - spacing * 0.45 * v.scale, first.y + 60 * v.scale,
        (first.x + pts[1].x) / 2, (first.y + pts[1].y) / 2);
      for (var j = 1; j < pts.length - 1; j++) {
        ctx.quadraticCurveTo(pts[j].x, pts[j].y,
          (pts[j].x + pts[j + 1].x) / 2, (pts[j].y + pts[j + 1].y) / 2);
      }
      ctx.quadraticCurveTo(last.x + spacing * 0.4 * v.scale, last.y + 60 * v.scale,
        last.x + spacing * v.scale, last.y + 130 * v.scale);
    }
    function silhouette() {
      ctx.beginPath();
      skyline();
      ctx.lineTo(pts[pts.length - 1].x + spacing * v.scale, baseScreen);
      ctx.lineTo(pts[0].x - spacing * v.scale, baseScreen);
      ctx.closePath();
    }

    var grad = ctx.createLinearGradient(0, layerY(v, opt.peakTop, p), 0, baseScreen);
    grad.addColorStop(0, css(mixC(opt.colour, '#ffffff', 0.14)));
    grad.addColorStop(0.5, css(opt.colour));
    grad.addColorStop(1, css(mixC(opt.colour, '#0c2a26', 0.42)));
    silhouette(); ctx.fillStyle = grad; ctx.fill();

    ctx.save(); silhouette(); ctx.clip();
    /* Shaded eastern faces */
    ctx.fillStyle = 'rgba(10,34,38,0.07)';
    peaks.forEach(function (pk) {
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.y);
      ctx.lineTo(pk.x + spacing * 0.42 * v.scale, pk.y + 150 * v.scale);
      ctx.lineTo(pk.x + spacing * 0.1 * v.scale, baseScreen);
      ctx.lineTo(pk.x - spacing * 0.05 * v.scale, baseScreen);
      ctx.closePath(); ctx.fill();
    });
    /* Tree texture stippling the slopes */
    if (opt.trees) {
      eachIndex(v, p, 34, 60, 0, function (i) {
        var x = layerX(v, i * 34 + hash(i, opt.salt + 5) * 26, p);
        for (var j = 0; j < 3; j++) {
          var wy = hRange(i * 3 + j, opt.salt + 6, opt.peakBot + 24, opt.base - 10);
          var y = layerY(v, wy, p);
          var r = (5 + hash(i * 3 + j, opt.salt + 7) * 7) * v.scale;
          ctx.fillStyle = j % 2 ? 'rgba(12,44,40,0.18)' : 'rgba(190,235,205,0.10)';
          circ(ctx, x + (hash(i + j, 9) - 0.5) * 20 * v.scale, y, r); ctx.fill();
        }
      });
    }
    /* Snow / sunset-lit caps in the heights */
    if (opt.snow > 0.02) {
      peaks.forEach(function (pk) {
        var d = (34 + hash(pk.i, opt.salt + 3) * 30) * v.scale;
        ctx.fillStyle = 'rgba(255,240,222,' + (0.92 * opt.snow) + ')';
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y - 2);
        ctx.lineTo(pk.x + d * 1.15, pk.y + d * 1.25);
        for (var k = 4; k >= 0; k--) {
          var t = k / 4;
          ctx.lineTo(pk.x + lerp(d * 1.15, -d * 1.05, t),
            pk.y + d * (1.05 + Math.sin(t * 9 + pk.i) * 0.34));
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,190,150,' + (0.5 * opt.snow) + ')';
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y);
        ctx.lineTo(pk.x + d * 1.15, pk.y + d * 1.25);
        ctx.lineTo(pk.x + d * 0.15, pk.y + d * 1.1);
        ctx.closePath(); ctx.fill();
      });
    }
    ctx.restore();

    /* Warm rim along the skyline */
    ctx.save();
    ctx.globalAlpha = opt.rim;
    ctx.strokeStyle = css(blendPal(v, function (q) { return q.sunGlow; }), 0.75);
    ctx.lineWidth = 2.4 * v.scale;
    ctx.beginPath();
    skyline();
    ctx.stroke();
    ctx.restore();
  }

  function drawMistBand(ctx, v, worldY, p, a, driftSpeed, tint) {
    if (a <= 0.01) return;
    var drift = v.time * driftSpeed;
    var y = layerY(v, worldY, p);
    if (y < -140 * v.scale || y > v.h + 140 * v.scale) return;
    ctx.save();
    eachIndex(v, p, 330, 360, drift, function (i) {
      var x = layerX(v, i * 330 + (hash(i, 61) - 0.5) * 120, p, drift);
      var w = (430 + hash(i, 62) * 240) * v.scale;
      ctx.globalAlpha = a * (0.65 + hash(i, 63) * 0.5);
      drawSpr(ctx, mistSprite(), x, y + (hash(i, 64) - 0.5) * 34 * v.scale, w, w * 120 / 420);
    });
    ctx.restore();
    if (tint) { /* a wash of biome-coloured haze under the white */
      var grad = ctx.createLinearGradient(0, y - 60 * v.scale, 0, y + 90 * v.scale);
      grad.addColorStop(0, css(tint, 0));
      grad.addColorStop(0.5, css(tint, a * 0.34));
      grad.addColorStop(1, css(tint, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 60 * v.scale, v.w, 150 * v.scale);
    }
  }

  /* Distant birds, gliding in loose skeins. */
  function drawBirds(ctx, v) {
    var wild = envWeight(v, 'wild');
    var p = 0.22, drift = v.time * 17;
    ctx.save();
    ctx.strokeStyle = wild > 0.5 ? 'rgba(20,16,44,0.8)' : 'rgba(24,58,66,0.72)';
    ctx.lineCap = 'round';
    eachIndex(v, p, 1180, 420, drift, function (i) {
      if (hash(i, 71) < 0.22) return;
      var bx = i * 1180 + hash(i, 72) * 300;
      var by = hRange(i, 73, -560, -440);
      var n = 4 + ((hash(i, 74) * 4) | 0);
      for (var j = 0; j < n; j++) {
        var ox = (j - n / 2) * 44 + (hash(i * 9 + j, 75) - 0.5) * 26;
        var oy = Math.abs(j - n / 2) * 13 + Math.sin(v.time * 0.9 + j * 1.3 + i) * 6;
        var x = layerX(v, bx + ox, p, drift);
        var y = layerY(v, by + oy, 0.26);
        if (y < -30 || y > v.h + 30) continue;
        var s = (8.5 + hash(i * 9 + j, 76) * 5) * v.scale;
        var flap = Math.sin(v.time * 6.4 + j * 1.15 + i * 2) * 0.62;
        ctx.lineWidth = 2.4 * v.scale;
        ctx.beginPath();
        ctx.moveTo(x - s * 1.5, y - s * flap - s * 0.2);
        ctx.quadraticCurveTo(x - s * 0.6, y - s * (0.55 + flap * 0.5), x, y);
        ctx.quadraticCurveTo(x + s * 0.6, y - s * (0.55 + flap * 0.5), x + s * 1.5, y - s * flap - s * 0.2);
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ell(ctx, x, y + s * 0.08, s * 0.42, s * 0.18, 0); ctx.fill();
      }
    });
    ctx.restore();
  }

  /* ---- waterfall biome: cliffs, curtains of water, rainbows ------ */
  function drawWaterfalls(ctx, v, weight) {
    var p = 0.34, spacing = 840;
    eachIndex(v, p, spacing, 420, 0, function (i) {
      if (hash(i, 81) < 0.12) return;
      var x = layerX(v, i * spacing + (hash(i, 82) - 0.5) * 220, p);
      var topY = hRange(i, 83, -392, -348);
      var y = layerY(v, topY, p);
      var tall = hRange(i, 84, 300, 356);
      if (y > v.h + 60 || y + tall * v.scale < -80) return;
      var wide = hRange(i, 85, 190, 250);

      ctx.save();
      ctx.globalAlpha = weight;
      ctx.translate(x, y); ctx.scale(v.scale, v.scale);

      /* Rainbow standing in the spray, on the luckier falls */
      if (hash(i, 86) > 0.42) {
        var bands = ['#ff7a6b', '#ffb45e', '#ffe98a', '#7ed492', '#5ec8d8', '#7a8ce8', '#b48ae0'];
        ctx.save();
        ctx.globalAlpha = weight * 0.4;
        for (var b = 0; b < bands.length; b++) {
          ctx.strokeStyle = bands[b];
          ctx.lineWidth = 8.5;
          ctx.beginPath();
          ctx.arc(wide * 0.12, tall + 26, 218 - b * 8.5, Math.PI * 1.04, Math.PI * 1.96);
          ctx.stroke();
        }
        ctx.restore();
      }

      /* Cliff face */
      var R = rng(900 + ((i % 97) + 97) % 97);
      ctx.beginPath();
      ctx.moveTo(-wide / 2 - 46, tall + 40);
      ctx.quadraticCurveTo(-wide / 2 - 12, tall * 0.55, -wide / 2 + 6, 26);
      ctx.quadraticCurveTo(-wide * 0.3, -8, 0, -4);
      ctx.quadraticCurveTo(wide * 0.32, -10, wide / 2 - 2, 20);
      ctx.quadraticCurveTo(wide / 2 + 16, tall * 0.6, wide / 2 + 52, tall + 40);
      ctx.closePath();
      var cg = ctx.createLinearGradient(-wide / 2, 0, wide / 2, 0);
      cg.addColorStop(0, '#42565e'); cg.addColorStop(0.3, '#68828a');
      cg.addColorStop(0.62, '#546e7d'); cg.addColorStop(1, '#33464f');
      ctx.fillStyle = cg; ctx.fill();
      ctx.save(); ctx.clip();
      for (var s2 = 0; s2 < 15; s2++) {           /* strata */
        var sy = 16 + s2 * (tall / 13) + R() * 10;
        ctx.strokeStyle = s2 % 2 ? 'rgba(20,36,42,0.4)' : 'rgba(210,235,235,0.2)';
        ctx.lineWidth = 3 + R() * 5;
        ctx.beginPath(); ctx.moveTo(-wide / 2 - 50, sy);
        ctx.bezierCurveTo(-wide * 0.2, sy + (R() - 0.5) * 18, wide * 0.2, sy + (R() - 0.5) * 18, wide / 2 + 56, sy + 8);
        ctx.stroke();
      }
      for (var m = 0; m < 80; m++) {              /* wet moss */
        ctx.fillStyle = 'rgba(38,120,92,' + (0.35 + R() * 0.5) + ')';
        ell(ctx, (R() - 0.5) * wide * 1.15, R() * tall, 8 + R() * 22, 5 + R() * 12, R()); ctx.fill();
      }
      /* Damp streaks either side of the fall */
      var damp = ctx.createLinearGradient(0, 0, 0, tall);
      damp.addColorStop(0, 'rgba(18,44,52,0.12)');
      damp.addColorStop(1, 'rgba(18,44,52,0.55)');
      ctx.fillStyle = damp; ctx.fillRect(-wide, 0, wide * 2, tall + 50);
      ctx.restore();

      /* Jungle spilling over the lip */
      blitPuff(ctx, puffFor('waterfall', 'mid', i * 3 + 1), -wide * 0.34, -16, 58);
      blitPuff(ctx, puffFor('waterfall', 'mid', i * 3 + 2), wide * 0.36, -20, 64);
      blitPuff(ctx, puffFor('waterfall', 'near', i * 3), -wide * 0.46, 6, 40);
      blitPuff(ctx, puffFor('waterfall', 'mid', i * 3 + 5), -wide * 0.52, tall * 0.42, 44);
      blitPuff(ctx, puffFor('waterfall', 'mid', i * 3 + 6), wide * 0.54, tall * 0.66, 48);
      blitPuff(ctx, puffFor('waterfall', 'near', i * 3 + 7), -wide * 0.48, tall * 0.88, 40);

      /* The curtain of water, in two tiers */
      var fw = wide * 0.4, ledge = tall * 0.58;
      function curtain(cx, y0, y1, w0, w1, seed) {
        var wg = ctx.createLinearGradient(0, y0, 0, y1);
        wg.addColorStop(0, 'rgba(214,244,250,0.96)');
        wg.addColorStop(0.45, 'rgba(150,216,238,0.94)');
        wg.addColorStop(1, 'rgba(226,250,252,0.97)');
        ctx.beginPath();
        ctx.moveTo(cx - w0 / 2, y0);
        ctx.quadraticCurveTo(cx - w0 / 2 - 5, (y0 + y1) / 2, cx - w1 / 2, y1);
        ctx.lineTo(cx + w1 / 2, y1);
        ctx.quadraticCurveTo(cx + w0 / 2 + 5, (y0 + y1) / 2, cx + w0 / 2, y0);
        ctx.closePath();
        ctx.fillStyle = wg; ctx.fill();
        ctx.save(); ctx.clip();
        /* Falling streaks — speed lines scrolling with time */
        for (var k = 0; k < 34; k++) {
          var fx = cx + (hash(seed + k, 87) - 0.5) * w1 * 0.96;
          var sp = 240 + hash(seed + k, 88) * 200;
          var seg = 26 + hash(seed + k, 89) * 46;
          var off = ((v.time * sp + hash(seed + k, 90) * 400) % (seg * 2.2)) - seg;
          ctx.strokeStyle = k % 3 ? 'rgba(255,255,255,0.85)' : 'rgba(110,190,224,0.7)';
          ctx.lineWidth = 1.6 + hash(seed + k, 91) * 2.6;
          ctx.beginPath();
          for (var yy = y0 + off; yy < y1; yy += seg * 2.2) {
            ctx.moveTo(fx, yy);
            ctx.lineTo(fx + (hash(seed + k, 92) - 0.5) * 6, Math.min(y1, yy + seg));
          }
          ctx.stroke();
        }
        /* Bright heart of the fall */
        var hg = ctx.createLinearGradient(cx - w1 / 2, 0, cx + w1 / 2, 0);
        hg.addColorStop(0, 'rgba(255,255,255,0)');
        hg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
        hg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hg; ctx.fillRect(cx - w1 / 2, y0, w1, y1 - y0);
        ctx.restore();
        /* Lip of white water pouring over */
        ctx.fillStyle = 'rgba(240,252,255,0.98)';
        ell(ctx, cx, y0 + 3, w0 / 2 + 5, 8, 0); ctx.fill();
      }
      curtain(0, 2, ledge, fw, fw * 1.12, i * 100);
      /* Rocky ledge the water bounces off */
      drawSpr(ctx, rockSprite(seedInt(i) % 4), -fw * 0.42, ledge + 6, 92, 85);
      drawSpr(ctx, rockSprite((seedInt(i) + 2) % 4), fw * 0.46, ledge + 10, 78, 72);
      curtain(4, ledge + 4, tall, fw * 1.08, fw * 1.34, i * 100 + 50);

      /* Foam, spray and the plunge pool */
      for (var f = 0; f < 22; f++) {
        var ph = hash(i * 31 + f, 93) * TAU;
        var fx2 = (hash(i * 31 + f, 94) - 0.5) * fw * 1.9;
        var bob = Math.sin(v.time * 3.2 + ph) * 4;
        ctx.fillStyle = 'rgba(240,252,255,' + (0.55 + hash(i + f, 95) * 0.45) + ')';
        ell(ctx, fx2, tall + 4 + bob + hash(i * 31 + f, 96) * 16,
          10 + hash(i * 31 + f, 97) * 20, 5 + hash(i * 31 + f, 98) * 6, 0);
        ctx.fill();
      }
      for (var d2 = 0; d2 < 18; d2++) {           /* leaping droplets */
        var cyc = (v.time * (0.7 + hash(i * 17 + d2, 99) * 0.6) + hash(i * 17 + d2, 100)) % 1;
        var dx = (hash(i * 17 + d2, 101) - 0.5) * fw * 1.7;
        var dy = tall - Math.sin(cyc * Math.PI) * (26 + hash(i * 17 + d2, 102) * 44);
        ctx.fillStyle = 'rgba(235,250,255,' + (0.9 * (1 - cyc * 0.5)) + ')';
        circ(ctx, dx + (dx > 0 ? 1 : -1) * cyc * 18, dy, 1.8 + hash(i + d2, 103) * 2.2); ctx.fill();
      }
      ctx.globalAlpha = weight * 0.85;
      drawSpr(ctx, mistSprite(), 0, tall - 6, fw * 3.4, fw * 1.1);
      ctx.restore();
    });
  }

  /* ---- heights biome: rocky spires with pines ----------------------- */
  function drawSpires(ctx, v, weight) {
    var p = 0.42, spacing = 860;
    eachIndex(v, p, spacing, 360, 0, function (i) {
      if (hash(i, 111) < 0.18) return;
      var x = layerX(v, i * spacing + (hash(i, 112) - 0.5) * 240, p);
      var y = layerY(v, 26, p);
      var tall = hRange(i, 113, 330, 440);
      if (y - tall * v.scale > v.h + 60) return;
      ctx.save();
      ctx.globalAlpha = weight;
      ctx.translate(x, y); ctx.scale(v.scale, v.scale);
      var R = rng(1500 + ((i % 89) + 89) % 89);
      var wide = 120 + R() * 60;

      /* Crag */
      ctx.beginPath();
      ctx.moveTo(-wide, 20);
      var steps = 7;
      for (var s = 1; s <= steps; s++) {
        var t = s / steps;
        ctx.lineTo(-wide * (1 - t) * (0.75 + R() * 0.35) - 8, -tall * t);
      }
      ctx.lineTo(10 + R() * 22, -tall - 8);
      for (s = steps; s >= 1; s--) {
        var t2 = s / steps;
        ctx.lineTo(wide * (1 - t2) * (0.8 + R() * 0.4) + 14, -tall * t2 + 12);
      }
      ctx.lineTo(wide + 30, 20);
      ctx.closePath();
      var grad = ctx.createLinearGradient(-wide, 0, wide, 0);
      grad.addColorStop(0, '#4a4258'); grad.addColorStop(0.38, '#8a7280');
      grad.addColorStop(0.62, '#6b5a6e'); grad.addColorStop(1, '#3c3448');
      ctx.fillStyle = grad; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(255,196,140,0.34)';     /* sunset face */
      ctx.beginPath();
      ctx.moveTo(0, -tall - 10); ctx.lineTo(wide * 0.7, -tall * 0.3);
      ctx.lineTo(wide * 0.2, 24); ctx.lineTo(-wide * 0.15, 24);
      ctx.closePath(); ctx.fill();
      for (var k = 0; k < 22; k++) {
        ctx.strokeStyle = k % 2 ? 'rgba(28,22,40,0.4)' : 'rgba(255,220,190,0.2)';
        ctx.lineWidth = 2.5 + R() * 4;
        var sy = -R() * tall;
        ctx.beginPath(); ctx.moveTo(-wide, sy);
        ctx.lineTo(wide, sy + (R() - 0.5) * 40); ctx.stroke();
      }
      ctx.restore();
      /* Snowy shoulder */
      ctx.fillStyle = 'rgba(255,238,220,0.95)';
      ctx.beginPath();
      ctx.moveTo(-16, -tall + 6); ctx.lineTo(8, -tall - 10); ctx.lineTo(38, -tall + 20);
      ctx.lineTo(16, -tall + 34); ctx.lineTo(-2, -tall + 24); ctx.lineTo(-22, -tall + 36);
      ctx.closePath(); ctx.fill();

      /* Pines clinging to the ledges */
      function pine(px, py, s3) {
        ctx.strokeStyle = '#4a3226'; ctx.lineWidth = 4 * s3;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 16 * s3); ctx.stroke();
        for (var tier = 0; tier < 4; tier++) {
          var ty = py - (12 + tier * 17) * s3;
          var tw = (30 - tier * 6) * s3;
          ctx.fillStyle = tier % 2 ? '#1d4f3c' : '#256048';
          ctx.beginPath();
          ctx.moveTo(px - tw, ty);
          ctx.quadraticCurveTo(px - tw * 0.4, ty - 12 * s3, px, ty - 24 * s3);
          ctx.quadraticCurveTo(px + tw * 0.4, ty - 12 * s3, px + tw, ty);
          ctx.quadraticCurveTo(px, ty + 7 * s3, px - tw, ty);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,200,150,0.4)';
          ell(ctx, px + tw * 0.42, ty - 8 * s3, tw * 0.34, 5 * s3, 0.5); ctx.fill();
        }
      }
      pine(-wide * 0.42, -tall * 0.52, 1.05);
      pine(wide * 0.4, -tall * 0.34, 1.25);
      pine(-wide * 0.68, -tall * 0.16, 1.4);
      pine(6, -tall + 4, 0.8);
      ctx.restore();
    });
  }

  /* ---- ancient biome: vine-swallowed ruins -------------------------- */
  function drawRuins(ctx, v, weight) {
    var p = 0.47, spacing = 740;
    eachIndex(v, p, spacing, 400, 0, function (i) {
      if (hash(i, 121) < 0.1) return;
      var x = layerX(v, i * spacing + (hash(i, 122) - 0.5) * 180, p);
      var y = layerY(v, 24, p);
      if (y < -420 * v.scale || y > v.h + 460 * v.scale) return;
      var kind = ((i % 3) + 3) % 3;
      ctx.save();
      ctx.globalAlpha = weight;
      ctx.translate(x, y); ctx.scale(v.scale, v.scale);
      var R = rng(2600 + ((i % 83) + 83) % 83);
      var stone = '#9a927a', stoneD = '#6e6854', stoneL = '#c6bd9e';

      function block(bx, by, bw, bh, rot) {
        ctx.save(); ctx.translate(bx, by); ctx.rotate(rot || 0);
        var g2 = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
        g2.addColorStop(0, stoneL); g2.addColorStop(0.4, stone); g2.addColorStop(1, stoneD);
        ctx.fillStyle = g2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(7, bh * 0.22));
        else ctx.rect(-bw / 2, -bh / 2, bw, bh);
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,64,46,0.55)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.strokeStyle = 'rgba(80,74,54,0.5)'; ctx.lineWidth = 1.6;
        var joints = Math.max(1, Math.round(bw / 52));
        for (var j = 1; j < joints; j++) {
          ctx.beginPath();
          ctx.moveTo(-bw / 2 + (bw / joints) * j, -bh / 2 + 3);
          ctx.lineTo(-bw / 2 + (bw / joints) * j + 3, bh / 2 - 3);
          ctx.stroke();
        }
        ctx.restore();
      }
      function column(cx, hgt, broken) {
        block(cx, -10, 52, 20, 0);                       /* plinth */
        var grad = ctx.createLinearGradient(cx - 17, 0, cx + 17, 0);
        grad.addColorStop(0, stoneD); grad.addColorStop(0.34, stoneL);
        grad.addColorStop(0.66, stone); grad.addColorStop(1, '#57523f');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx - 17, -18);
        ctx.lineTo(cx - 14, -hgt);
        if (broken) {
          ctx.lineTo(cx - 5, -hgt - 14); ctx.lineTo(cx + 3, -hgt + 4);
          ctx.lineTo(cx + 10, -hgt - 10); ctx.lineTo(cx + 14, -hgt + 2);
        } else ctx.lineTo(cx + 14, -hgt);
        ctx.lineTo(cx + 17, -18);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(80,74,54,0.55)'; ctx.lineWidth = 2;
        for (var f = -2; f <= 2; f++) {                   /* fluting */
          ctx.beginPath();
          ctx.moveTo(cx + f * 6.4, -22);
          ctx.lineTo(cx + f * 5.4, -hgt + 8);
          ctx.stroke();
        }
        for (var d = 1; d < 4; d++) {                     /* drum joints */
          var dy = -18 - (hgt - 18) * d / 4;
          ctx.beginPath(); ctx.moveTo(cx - 16, dy); ctx.lineTo(cx + 16, dy); ctx.stroke();
        }
        if (!broken) {
          block(cx, -hgt - 9, 50, 18, 0);
          block(cx, -hgt - 24, 62, 14, 0);
        }
      }
      function vines(vx, vy, len, n) {
        for (var k = 0; k < n; k++) {
          var ox = (R() - 0.5) * 70, sway = (R() - 0.5) * 34;
          var l = len * (0.5 + R() * 0.7);
          ctx.strokeStyle = '#26503c'; ctx.lineWidth = 3.4;
          ctx.beginPath(); ctx.moveTo(vx + ox, vy);
          ctx.quadraticCurveTo(vx + ox + sway * 0.2, vy + l * 0.6, vx + ox + sway, vy + l);
          ctx.stroke();
          for (var j = 1; j < 6; j++) {
            var t = j / 6;
            leafShape(ctx, vx + ox + sway * t * t, vy + l * t, 15 - j, 5,
              (j % 2 ? 0.6 : 2.5) + R() * 0.5, j % 2 ? '#326548' : '#407c52', null);
          }
        }
      }
      function moss(mx, my, spread, n) {
        for (var k = 0; k < n; k++) {
          ctx.fillStyle = ['#326548', '#407c52', '#5c945f'][(R() * 3) | 0];
          ell(ctx, mx + (R() - 0.5) * spread, my + (R() - 0.5) * 16,
            8 + R() * 18, 5 + R() * 8, (R() - 0.5) * 0.6);
          ctx.fill();
        }
      }

      if (kind === 0) {            /* a little temple, roof half gone */
        block(0, -8, 330, 22, 0);
        block(0, -28, 288, 20, 0);
        ctx.save(); ctx.translate(0, -36);
        column(-122, 196, false);
        column(-42, 196, false);
        column(42, 128, true);
        column(122, 196, false);
        /* Entablature + pediment over the surviving half */
        block(-58, -238, 238, 24, -0.012);
        ctx.beginPath();
        ctx.moveTo(-182, -250); ctx.lineTo(-58, -316); ctx.lineTo(66, -250);
        ctx.closePath();
        var pg = ctx.createLinearGradient(0, -316, 0, -250);
        pg.addColorStop(0, stoneL); pg.addColorStop(1, stoneD);
        ctx.fillStyle = pg; ctx.fill();
        ctx.strokeStyle = 'rgba(70,64,46,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
        /* Sun disc carved in the pediment */
        ctx.strokeStyle = 'rgba(96,88,62,0.9)'; ctx.lineWidth = 3.4;
        circ(ctx, -58, -272, 17); ctx.stroke();
        for (var ray = 0; ray < 8; ray++) {
          var ra = ray / 8 * TAU;
          ctx.beginPath();
          ctx.moveTo(-58 + Math.cos(ra) * 21, -272 + Math.sin(ra) * 21);
          ctx.lineTo(-58 + Math.cos(ra) * 28, -272 + Math.sin(ra) * 28);
          ctx.stroke();
        }
        block(122, -232, 76, 20, 0.05);
        /* Dark doorway with something golden deep inside */
        ctx.fillStyle = '#2c2a1e';
        ctx.beginPath();
        ctx.moveTo(-30, 0); ctx.lineTo(-30, -104);
        ctx.quadraticCurveTo(0, -138, 30, -104);
        ctx.lineTo(30, 0); ctx.closePath(); ctx.fill();
        glow(ctx, 0, -34, 34, '#ffd23e', 0.5 + Math.sin(v.time * 2 + i) * 0.14);
        ctx.fillStyle = '#e8b93a';
        ell(ctx, 0, -12, 20, 9, 0); ctx.fill();
        ctx.restore();
        blitPuff(ctx, puffFor('ancient', 'mid', i + 1), 128, -300, 56);
        vines(-70, -286, 130, 4); vines(126, -262, 100, 3);
        moss(-60, -292, 200, 16); moss(0, -34, 290, 12);
        block(196, -16, 74, 30, 0.16);       /* fallen drum */
        block(-204, -12, 56, 24, -0.1);
      } else if (kind === 1) {     /* broken colonnade + a great arch */
        block(0, -8, 360, 20, 0);
        column(-150, 150, true);
        column(-78, 238, false);
        column(78, 238, false);
        column(152, 96, true);
        ctx.save();
        ctx.strokeStyle = stone; ctx.lineWidth = 34;
        ctx.beginPath(); ctx.arc(0, -252, 78, Math.PI, 0); ctx.stroke();
        ctx.strokeStyle = stoneL; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.arc(0, -252, 92, Math.PI, 0); ctx.stroke();
        ctx.strokeStyle = 'rgba(80,74,54,0.65)'; ctx.lineWidth = 2.4;
        for (var v2 = 0; v2 <= 8; v2++) {
          var aa = Math.PI + v2 / 8 * Math.PI;
          ctx.beginPath();
          ctx.moveTo(Math.cos(aa) * 61, -252 + Math.sin(aa) * 61);
          ctx.lineTo(Math.cos(aa) * 96, -252 + Math.sin(aa) * 96);
          ctx.stroke();
        }
        ctx.restore();
        block(0, -356, 44, 34, 0);           /* keystone idol */
        ctx.fillStyle = '#57523f';
        circ(ctx, -8, -360, 4); ctx.fill();
        circ(ctx, 8, -360, 4); ctx.fill();
        vines(0, -330, 150, 5); vines(-150, -168, 80, 2);
        moss(0, -338, 170, 14); moss(-40, -16, 300, 10);
        blitPuff(ctx, puffFor('ancient', 'mid', i + 2), -168, -196, 48);
        block(96, -14, 88, 26, 0.09);
      } else {                     /* a colossal stone head, dreaming */
        block(0, -10, 250, 24, 0);
        var hg = ctx.createLinearGradient(-80, -280, 80, 0);
        hg.addColorStop(0, stoneL); hg.addColorStop(0.5, stone); hg.addColorStop(1, stoneD);
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(-74, -18);
        ctx.quadraticCurveTo(-88, -150, -62, -226);
        ctx.quadraticCurveTo(-38, -282, 6, -286);
        ctx.quadraticCurveTo(58, -284, 74, -224);
        ctx.quadraticCurveTo(88, -140, 72, -18);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(70,64,46,0.5)'; ctx.lineWidth = 2.4; ctx.stroke();
        /* Headdress bands */
        ctx.strokeStyle = 'rgba(80,74,54,0.75)'; ctx.lineWidth = 5;
        for (var hb = 0; hb < 3; hb++) {
          ctx.beginPath();
          ctx.moveTo(-70 + hb * 6, -218 - hb * 20);
          ctx.quadraticCurveTo(2, -246 - hb * 22, 72 - hb * 6, -218 - hb * 20);
          ctx.stroke();
        }
        /* Serene closed eyes, long nose, calm mouth */
        ctx.strokeStyle = '#4e4a38'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        [-34, 38].forEach(function (ex) {
          ctx.beginPath();
          ctx.moveTo(ex - 17, -178);
          ctx.quadraticCurveTo(ex, -164, ex + 17, -178);
          ctx.stroke();
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(ex - 19, -196);
          ctx.quadraticCurveTo(ex, -206, ex + 19, -196);
          ctx.stroke();
          ctx.lineWidth = 5;
        });
        ctx.beginPath();
        ctx.moveTo(2, -190); ctx.lineTo(-4, -128);
        ctx.quadraticCurveTo(2, -118, 16, -126);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-26, -88);
        ctx.quadraticCurveTo(2, -76, 32, -90);
        ctx.stroke();
        /* Ears with great stone spools */
        [-80, 80].forEach(function (ex) {
          ctx.fillStyle = stone;
          ell(ctx, ex, -150, 14, 34, 0); ctx.fill();
          ctx.fillStyle = stoneD;
          circ(ctx, ex, -112, 13); ctx.fill();
          ctx.fillStyle = '#c9a13a';
          circ(ctx, ex, -112, 7); ctx.fill();
        });
        /* Cracks + a tree growing from the crown */
        ctx.strokeStyle = 'rgba(70,64,46,0.6)'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(44, -270); ctx.lineTo(30, -220); ctx.lineTo(48, -184); ctx.lineTo(36, -140);
        ctx.stroke();
        moss(0, -282, 130, 18); moss(-50, -40, 90, 8);
        vines(56, -272, 170, 3); vines(-64, -250, 120, 2);
        blitPuff(ctx, puffFor('ancient', 'near', i), -6, -330, 62);
        column(158, 130, true);
        column(-162, 82, true);
      }
      ctx.restore();
    });
  }

  /* ---- wild biome: giant leaves and lianas -------------------------- */
  function drawWildPlants(ctx, v, weight) {
    var p = 0.62, spacing = 400;
    eachIndex(v, p, spacing, 340, 0, function (i) {
      var x = layerX(v, i * spacing + (hash(i, 131) - 0.5) * 150, p);
      var y = layerY(v, 30, p);
      if (y < -380 * v.scale || y > v.h + 420 * v.scale) return;
      ctx.save();
      ctx.globalAlpha = weight;
      ctx.translate(x, y); ctx.scale(v.scale, v.scale);
      var R = rng(4200 + ((i % 71) + 71) % 71);
      var sway = Math.sin(v.time * 0.7 + i * 1.9) * 0.03;

      /* A fountain of enormous banana leaves */
      var n = 5 + ((R() * 3) | 0);
      for (var k = 0; k < n; k++) {
        var t = n === 1 ? 0.5 : k / (n - 1);
        var ang = lerp(-2.78, -0.36, t) + (R() - 0.5) * 0.22 + sway;
        var len = (210 + Math.sin(t * Math.PI) * 130 + R() * 60);
        ctx.strokeStyle = '#1a4a35'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(ang) * 40, -60, Math.cos(ang) * 66, -96 - Math.sin(t * Math.PI) * 40);
        ctx.stroke();
        ctx.save();
        ctx.translate(Math.cos(ang) * 66, -96 - Math.sin(t * Math.PI) * 40);
        ctx.rotate(ang + 0.18);
        var spr = bigLeafSprite(Math.abs(i + k) % 3, k % 2 === 0);
        ctx.drawImage(spr.c, -8, -len * 0.36, len, len * 0.5);
        ctx.restore();
      }
      /* Purple ginger flowers glowing in the dusk */
      for (k = 0; k < 4; k++) {
        var fx = (R() - 0.5) * 190, fh = 60 + R() * 110;
        ctx.strokeStyle = '#1a4a35'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(fx * 0.3, 0);
        ctx.quadraticCurveTo(fx * 0.7, -fh * 0.6, fx, -fh); ctx.stroke();
        glow(ctx, fx, -fh - 14, 34, '#c46be8', 0.4);
        for (var petal = 0; petal < 7; petal++) {
          var pa = -Math.PI / 2 + (petal - 3) * 0.5;
          leafShape(ctx, fx, -fh, 26 - Math.abs(petal - 3) * 3, 7, pa,
            petal % 2 ? '#9a4ac4' : '#c46be8', 'rgba(255,210,255,0.6)');
        }
        ctx.fillStyle = '#ffe98a';
        circ(ctx, fx, -fh - 4, 4.4); ctx.fill();
      }
      ctx.restore();
    });

    /* Lianas slung between the dark crowns */
    var p2 = 0.68;
    eachIndex(v, p2, 620, 420, 0, function (i) {
      if (hash(i, 135) < 0.2) return;
      var x0 = layerX(v, i * 620, p2);
      var x1 = layerX(v, i * 620 + 620, p2);
      var y0 = layerY(v, hRange(i, 136, -360, -300), p2);
      var y1 = layerY(v, hRange(i + 1, 136, -360, -300), p2);
      var sag = (90 + hash(i, 137) * 70) * v.scale;
      ctx.save();
      ctx.globalAlpha = weight * 0.9;
      ctx.strokeStyle = '#12362a'; ctx.lineWidth = 6 * v.scale;
      ctx.beginPath(); ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag * 2, x1, y1);
      ctx.stroke();
      ctx.strokeStyle = '#1f5c40'; ctx.lineWidth = 2.6 * v.scale;
      ctx.beginPath(); ctx.moveTo(x0, y0 - 2 * v.scale);
      ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag * 2 - 3 * v.scale, x1, y1 - 2 * v.scale);
      ctx.stroke();
      for (var k = 1; k < 12; k++) {
        var t = k / 12;
        var mx = lerp(lerp(x0, (x0 + x1) / 2, t), lerp((x0 + x1) / 2, x1, t), t);
        var my = lerp(lerp(y0, Math.max(y0, y1) + sag * 2, t), lerp(Math.max(y0, y1) + sag * 2, y1, t), t);
        leafShape(ctx, mx, my, (20 + hash(i * 13 + k, 138) * 14) * v.scale, 7 * v.scale,
          (k % 2 ? 0.7 : 2.4) + Math.sin(v.time + k) * 0.08,
          k % 2 ? '#1a4a35' : '#256048', null);
      }
      ctx.restore();
    });
  }

  /* ---- the three canopy depths -------------------------------------- */

  function drawFarCanopy(ctx, v, envName, a) {
    var p = 0.35, cols = pal(envName).far;
    var topY = layerY(v, -300, p);
    if (topY > v.h + 40) return;
    ctx.save();
    ctx.globalAlpha = a;
    /* Forest body under the crowns, with a wavy skyline of its own */
    ctx.beginPath();
    var started = false;
    eachIndex(v, p, 84, 200, 0, function (i) {
      var x = layerX(v, i * 84, p);
      var y = layerY(v, -196 + (hash(i, 141) - 0.5) * 34, p);
      if (!started) { ctx.moveTo(x - 120 * v.scale, y + 30 * v.scale); started = true; }
      ctx.quadraticCurveTo(x - 42 * v.scale, y - 18 * v.scale, x, y);
    });
    ctx.lineTo(v.w + 240 * v.scale, v.h + 60);
    ctx.lineTo(-240 * v.scale, v.h + 60);
    ctx.closePath();
    var grad = ctx.createLinearGradient(0, layerY(v, -220, p), 0, v.h);
    grad.addColorStop(0, cols[1]);
    grad.addColorStop(0.45, cols[0]);
    grad.addColorStop(1, shade(cols[0], -0.35));
    ctx.fillStyle = grad; ctx.fill();
    /* Emergent crowns poking above the sea of green */
    eachIndex(v, p, 168, 300, 0, function (i) {
      var x = layerX(v, i * 168 + (hash(i, 142) - 0.5) * 70, p);
      var y = layerY(v, hRange(i, 143, -228, -186), p);
      var r = hRange(i, 144, 62, 88) * v.scale;
      if (hash(i, 145) > 0.72) {          /* a skinny emergent trunk */
        ctx.strokeStyle = alpha(pal(envName).trunkMid, 0.85);
        ctx.lineWidth = 7 * v.scale;
        ctx.beginPath(); ctx.moveTo(x, y + r * 1.5);
        ctx.quadraticCurveTo(x + 8 * v.scale, y + r * 0.6, x, y);
        ctx.stroke();
      }
      blitPuff(ctx, puffFor(envName, 'far', i), x, y, r);
    });
    eachIndex(v, p, 132, 260, 0, function (i) {   /* lower scalloped row */
      var x = layerX(v, i * 132 + 60 + (hash(i, 146) - 0.5) * 50, p);
      var y = layerY(v, hRange(i, 147, -168, -128), p);
      blitPuff(ctx, puffFor(envName, 'far', i + 2), x, y, hRange(i, 148, 50, 70) * v.scale);
    });
    ctx.restore();
  }

  function drawTreeLayer(ctx, v, envName, a, opt) {
    var p = opt.p;
    if (layerY(v, opt.crownTop, p) > v.h + 80) return;
    ctx.save();
    ctx.globalAlpha = a;

    eachIndex(v, p, opt.spacing, opt.spacing * 0.9, 0, function (i) {
      if (hash(i, opt.salt) < opt.gaps) return;
      var x = layerX(v, i * opt.spacing + (hash(i, opt.salt + 1) - 0.5) * opt.spacing * 0.42, p);
      var crownY = hRange(i, opt.salt + 2, opt.crownMin, opt.crownMax);
      var r = hRange(i, opt.salt + 3, opt.rMin, opt.rMax);
      var baseY = 34;
      var trunkH = baseY - (crownY - 14);
      var flip = hash(i, opt.salt + 4) > 0.5 ? -1 : 1;
      var sway = Math.sin(v.time * 0.5 + i * 1.7) * opt.sway;

      ctx.save();
      ctx.translate(x, layerY(v, baseY, p));
      ctx.scale(v.scale * flip, v.scale);
      var spr = trunkSprite(envName, opt.layer, Math.abs(i) % 3);
      ctx.drawImage(spr.c, -opt.trunkW / 2, -trunkH, opt.trunkW, trunkH + 8);
      ctx.restore();

      /* Crown: a main puff with a satellite shoulder */
      var cy = layerY(v, crownY, p);
      blitPuff(ctx, puffFor(envName, opt.layer, i + 1),
        x + (r * 0.82 * flip + sway * 0.6) * v.scale, cy + r * 0.34 * v.scale, r * 0.58 * v.scale);
      blitPuff(ctx, puffFor(envName, opt.layer, i),
        x + sway * v.scale, cy, r * v.scale);
      if (hash(i, opt.salt + 5) > 0.45) {
        blitPuff(ctx, puffFor(envName, opt.layer, i + 3),
          x - r * 0.78 * flip * v.scale, cy + r * 0.42 * v.scale, r * 0.46 * v.scale);
      }

      /* Background lianas trailing from the near crowns — deliberately
         dark and thin so they never read as a vine you can grab. */
      if (opt.lianas) {
        var n = 2 + ((hash(i, opt.salt + 6) * 3) | 0);
        for (var k = 0; k < n; k++) {
          var lx = x + (hash(i * 7 + k, opt.salt + 7) - 0.5) * r * 1.9 * v.scale;
          var ly = cy + r * 0.5 * v.scale;
          var len = (90 + hash(i * 7 + k, opt.salt + 8) * 150) * v.scale;
          var sw = Math.sin(v.time * 0.8 + i * 2 + k * 1.4) * 12 * v.scale;
          ctx.strokeStyle = alpha(pal(envName)[opt.layer][0], 0.9);
          ctx.lineWidth = 3.4 * v.scale;
          ctx.beginPath(); ctx.moveTo(lx, ly);
          ctx.quadraticCurveTo(lx + sw * 0.25, ly + len * 0.6, lx + sw, ly + len);
          ctx.stroke();
          for (var j = 1; j < 6; j++) {
            var t = j / 6;
            leafShape(ctx, lx + sw * t * t, ly + len * t, (16 - j * 1.4) * v.scale, 5 * v.scale,
              (j % 2 ? 0.65 : 2.45), pal(envName)[opt.layer][1], null);
          }
        }
      }
    });

    /* Undergrowth mounds swallowing the trunk bases */
    eachIndex(v, p, opt.bushSpacing, 280, 0, function (i) {
      var x = layerX(v, i * opt.bushSpacing + opt.bushSpacing * 0.4 + (hash(i, opt.salt + 11) - 0.5) * 70, p);
      var y = layerY(v, hRange(i, opt.salt + 12, opt.bushY - 16, opt.bushY + 14), p);
      blitPuff(ctx, puffFor(envName, opt.layer, i + 2), x, y,
        hRange(i, opt.salt + 13, opt.bushR * 0.78, opt.bushR * 1.2) * v.scale);
    });
    ctx.restore();
  }

  /* Pollen drifting in the light, or fireflies in the wild dusk. */
  function drawMotes(ctx, v) {
    var wild = envWeight(v, 'wild');
    var p = 0.86;
    ctx.save();
    eachIndex(v, p, 146, 160, 0, function (i) {
      for (var j = 0; j < 2; j++) {
        var h1 = hash(i * 5 + j, 151), h2 = hash(i * 5 + j, 152);
        var driftX = Math.sin(v.time * (0.24 + h1 * 0.3) + h2 * TAU) * 36;
        var driftY = Math.cos(v.time * (0.18 + h2 * 0.26) + h1 * TAU) * 24;
        var x = layerX(v, i * 146 + h1 * 130 + driftX, p);
        var y = layerY(v, -50 - h2 * 430 + driftY, p);
        if (y < -20 || y > v.h + 20) continue;
        var tw = 0.5 + 0.5 * Math.sin(v.time * (1.2 + h1 * 2.2) + h2 * TAU * 3);
        if (wild > 0.04) {
          ctx.globalAlpha = wild;
          glow(ctx, x, y, (9 + tw * 10) * v.scale, '#b8f07a', 0.55 * tw);
          ctx.fillStyle = 'rgba(230,255,180,' + (0.4 + tw * 0.6) + ')';
          circ(ctx, x, y, 1.9 * v.scale); ctx.fill();
        }
        if (wild < 0.96) {
          ctx.globalAlpha = (1 - wild) * (1 - v.alt * 0.55);
          ctx.fillStyle = 'rgba(255,248,214,' + (0.18 + tw * 0.4) + ')';
          circ(ctx, x, y, (1.2 + h1 * 1.6) * v.scale); ctx.fill();
        }
      }
    });
    ctx.restore();
  }

  function drawBackground(ctx, view) {
    var v = normView(view);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, v.w, v.h); ctx.clip();

    drawSky(ctx, v);
    drawSun(ctx, v);

    /* High, slow clouds behind everything */
    drawCloudRow(ctx, v, 0.07, 0.2, 470, -740, -640, 225, 0.72, v.time * 5, 161);
    drawCloudRow(ctx, v, 0.12, 0.3, 430, -622, -528, 262, 0.9, v.time * 8, 171);

    var heights = envWeight(v, 'heights');
    drawRidge(ctx, v, {
      p: 0.16, spacing: 430, salt: 181,
      peakTop: -438 - heights * 96, peakBot: -362 - heights * 60, base: -60,
      colour: blendPal(v, function (q) { return q.hillFar; }),
      trees: false, snow: heights, rim: 0.35 + heights * 0.4
    });
    drawMistBand(ctx, v, -300, 0.18, 0.5, 7, blendPal(v, function (q) { return q.mist; }));
    drawRidge(ctx, v, {
      p: 0.24, spacing: 340, salt: 191,
      peakTop: -388 - heights * 74, peakBot: -304 - heights * 40, base: -20,
      colour: blendPal(v, function (q) { return q.hillNear; }),
      trees: true, snow: heights * 0.85, rim: 0.3 + heights * 0.45
    });

    /* Low clouds snagging on the peaks — they become your floor of
       cloud when you fly really high. */
    drawCloudRow(ctx, v, 0.2, 0.42, 640, -508, -438, 292, 0.78, v.time * 12, 201);
    drawBirds(ctx, v);

    var wf = envWeight(v, 'waterfall');

    /* Common layers crossfade by painting the incoming biome over
       the outgoing one at the same deterministic positions. */
    var passes = [{ env: v.env, a: 1 }];
    if (v.envT > 0.01) passes.push({ env: v.envNext, a: v.envT });

    passes.forEach(function (q) { drawFarCanopy(ctx, v, q.env, q.a); });
    drawMistBand(ctx, v, -226, 0.38, 0.72 + wf * 0.3, 11,
      blendPal(v, function (q) { return q.mist; }));

    if (wf > 0.02) drawWaterfalls(ctx, v, wf);
    if (heights > 0.02) drawSpires(ctx, v, heights);
    var ancient = envWeight(v, 'ancient');
    if (ancient > 0.02) drawRuins(ctx, v, ancient);

    passes.forEach(function (q) {
      drawTreeLayer(ctx, v, q.env, q.a, {
        p: 0.55, layer: 'mid', spacing: 368, gaps: 0.16, salt: 211,
        crownMin: -288, crownMax: -238, crownTop: -400, rMin: 62, rMax: 84,
        trunkW: 140, sway: 3, lianas: false,
        bushSpacing: 224, bushY: -30, bushR: 46
      });
    });
    drawMistBand(ctx, v, -150, 0.58, 0.5 + wf * 0.35, 15,
      blendPal(v, function (q) { return q.mist; }));

    var wild = envWeight(v, 'wild');
    if (wild > 0.02) drawWildPlants(ctx, v, wild);

    passes.forEach(function (q) {
      drawTreeLayer(ctx, v, q.env, q.a, {
        p: 0.8, layer: 'near', spacing: 730, gaps: 0.22, salt: 231,
        crownMin: -376, crownMax: -316, crownTop: -510, rMin: 82, rMax: 108,
        trunkW: 200, sway: 5, lianas: true,
        bushSpacing: 310, bushY: -20, bushR: 54
      });
    });

    /* Haze pooling at the forest floor, and the drifting motes */
    var floorY = layerY(v, 10, 0.8);
    if (floorY > -60 && floorY < v.h + 160) {
      var hz = ctx.createLinearGradient(0, floorY - 150 * v.scale, 0, floorY + 30 * v.scale);
      var mistC = blendPal(v, function (q) { return q.mist; });
      hz.addColorStop(0, css(mistC, 0));
      hz.addColorStop(1, css(mistC, 0.22 + wf * 0.16));
      ctx.fillStyle = hz;
      ctx.fillRect(0, floorY - 150 * v.scale, v.w, 180 * v.scale);
    }
    drawMotes(ctx, v);

    /* A whisper of vignette so the playfield glows in the middle */
    var vg = ctx.createRadialGradient(v.w / 2, v.h * 0.46, Math.min(v.w, v.h) * 0.42,
      v.w / 2, v.h * 0.5, Math.max(v.w, v.h) * 0.82);
    vg.addColorStop(0, 'rgba(8,30,28,0)');
    vg.addColorStop(1, 'rgba(8,30,28,' + (0.13 + wild * 0.12) + ')');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, v.w, v.h);

    ctx.restore();
  }

  /* ============================================================
     GROUND — a lush grass bank, or the waterfall plunge pool
     ============================================================ */

  function fern(ctx, x, y, s, seed, cols) {
    var spr = sprite('fern|' + (seedInt(seed) % 4), 200, 140, function (g) {
      paintFern(g, 100, 134, 1, seedInt(seed) % 4 * 977 + 13,
        ['#145232', '#1f7a4a', '#33a05f']);
    });
    ctx.save();
    ctx.translate(x, y);
    if (seedInt(seed) % 2) ctx.scale(-1, 1);
    ctx.drawImage(spr.c, -100 * s, -134 * s, 200 * s, 140 * s);
    ctx.restore();
  }

  function paintFern(ctx, x, y, s, seed, cols) {
    var R = rng(seed);
    for (var f = 0; f < 8; f++) {
      var a = -Math.PI / 2 + (f - 3.5) * 0.34 + (R() - 0.5) * 0.14;
      var len = (34 + R() * 26 - Math.abs(f - 3.5) * 4) * s;
      /* Arching frond: a stem with leaflets shrinking to the tip */
      var cx2 = x + Math.cos(a) * len * 0.55, cy2 = y + Math.sin(a) * len * 0.85;
      var ex = x + Math.cos(a) * len * 1.15, ey = y + Math.sin(a) * len * 0.72 + len * 0.22;
      ctx.strokeStyle = cols[0]; ctx.lineWidth = 2.2 * s;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(cx2, cy2, ex, ey); ctx.stroke();
      for (var k = 2; k <= 8; k++) {
        var t = k / 8;
        var px = lerp(lerp(x, cx2, t), lerp(cx2, ex, t), t);
        var py = lerp(lerp(y, cy2, t), lerp(cy2, ey, t), t);
        var ll = (13 - t * 8) * s;
        leafShape(ctx, px, py, ll, 3 * s, a - 0.95, cols[1 + (k % 2)], null);
        leafShape(ctx, px, py, ll, 3 * s, a + 0.95, cols[1], null);
      }
    }
  }

  function flower(ctx, x, y, s, seed) {
    var spr = sprite('flower|' + (seedInt(seed) % 6), 80, 92, function (g) {
      paintFlower(g, 40, 88, 1, seedInt(seed) % 6 * 1319 + 29);
    });
    ctx.save();
    ctx.translate(x, y);
    if (seedInt(seed) % 2) ctx.scale(-1, 1);
    ctx.drawImage(spr.c, -40 * s, -88 * s, 80 * s, 92 * s);
    ctx.restore();
  }

  function paintFlower(ctx, x, y, s, seed) {
    var R = rng(seed);
    var hgt = (20 + R() * 18) * s;
    var lean = (R() - 0.5) * 12 * s;
    ctx.strokeStyle = '#1f6b45'; ctx.lineWidth = 2.4 * s;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.3, y - hgt * 0.6, x + lean, y - hgt);
    ctx.stroke();
    leafShape(ctx, x + lean * 0.3, y - hgt * 0.45, 13 * s, 4 * s, -0.5, '#2b8a55', null);
    leafShape(ctx, x + lean * 0.2, y - hgt * 0.28, 11 * s, 3.6 * s, 2.7, '#23754a', null);
    var petals = ['#ff8fb0', '#ffb45e', '#c48ae8', '#ff7a6b', '#fff1f6', '#ffd23e'][(R() * 6) | 0];
    var fx = x + lean, fy = y - hgt;
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * TAU + R() * 0.2;
      ctx.fillStyle = petals;
      ell(ctx, fx + Math.cos(a) * 6.4 * s, fy + Math.sin(a) * 6.4 * s, 6 * s, 3.8 * s, a);
      ctx.fill();
    }
    ctx.fillStyle = '#f7a91a';
    circ(ctx, fx, fy, 4 * s); ctx.fill();
    ctx.fillStyle = '#ffe98a';
    circ(ctx, fx - 1.2 * s, fy - 1.2 * s, 2 * s); ctx.fill();
  }

  function drawLand(ctx, v, x0, x1, bottom, a) {
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = a;
    var wild = envWeight(v, 'wild'), ancient = envWeight(v, 'ancient');
    var i, x;

    /* Dark undergrowth wall behind the bank */
    var ug = ctx.createLinearGradient(0, -96, 0, 16);
    ug.addColorStop(0, 'rgba(10,38,28,0)');
    ug.addColorStop(0.55, 'rgba(10,38,28,0.55)');
    ug.addColorStop(1, 'rgba(8,30,22,0.9)');
    ctx.fillStyle = ug;
    ctx.fillRect(x0, -96, x1 - x0, 112);
    for (i = Math.floor(x0 / 128) - 1; i <= Math.ceil(x1 / 128) + 1; i++) {
      x = i * 128 + (hash(i, 251) - 0.5) * 56;
      blitPuff(ctx, puffFor(v.envT > 0.5 ? v.envNext : v.env, 'near', i),
        x, -26 - hash(i, 252) * 22, 46 + hash(i, 253) * 22);
    }

    /* Soil body */
    var soil = ctx.createLinearGradient(0, 0, 0, Math.max(180, bottom));
    soil.addColorStop(0, '#6b4a2c');
    soil.addColorStop(0.24, '#54371f');
    soil.addColorStop(0.62, '#3a2615');
    soil.addColorStop(1, '#221507');
    ctx.fillStyle = soil;
    ctx.beginPath();
    ctx.moveTo(x0 - 40, 4);
    for (x = x0 - 40; x <= x1 + 80; x += 64) {
      var gi = Math.round(x / 64);
      ctx.quadraticCurveTo(x + 32, -3 + (hash(gi, 254) - 0.5) * 7,
        x + 64, 2 + (hash(gi + 1, 254) - 0.5) * 6);
    }
    ctx.lineTo(x1 + 80, bottom + 40);
    ctx.lineTo(x0 - 40, bottom + 40);
    ctx.closePath(); ctx.fill();

    /* Buried stones, roots and soil crumbs */
    for (i = Math.floor(x0 / 92) - 1; i <= Math.ceil(x1 / 92) + 1; i++) {
      for (var j = 0; j < 3; j++) {
        var sx = i * 92 + hash(i * 3 + j, 255) * 92;
        var sy = 34 + hash(i * 3 + j, 256) * Math.max(60, bottom - 20);
        if (sy > bottom + 20) continue;
        var sr = 5 + hash(i * 3 + j, 257) * 15;
        ctx.fillStyle = j % 2 ? 'rgba(150,140,120,0.5)' : 'rgba(30,18,8,0.55)';
        ell(ctx, sx, sy, sr, sr * 0.68, hash(i + j, 258) * 2); ctx.fill();
        ctx.fillStyle = 'rgba(235,220,190,0.28)';
        ell(ctx, sx - sr * 0.25, sy - sr * 0.3, sr * 0.55, sr * 0.24, -0.3); ctx.fill();
      }
      if (hash(i, 259) > 0.45) {          /* a root snaking through */
        var rx = i * 92 + hash(i, 260) * 60;
        ctx.strokeStyle = 'rgba(122,90,56,0.75)'; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.moveTo(rx, 12);
        ctx.bezierCurveTo(rx + 26, 44, rx - 18, 78, rx + 34, 128);
        ctx.stroke();
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(rx + 8, 52);
        ctx.quadraticCurveTo(rx + 44, 66, rx + 62, 96); ctx.stroke();
      }
      if (ancient > 0.05 && hash(i, 261) > 0.62) {   /* half-buried carved stone */
        ctx.save();
        ctx.globalAlpha = a * ancient;
        ctx.translate(i * 92 + 40, 26 + hash(i, 262) * 40);
        ctx.rotate((hash(i, 263) - 0.5) * 0.5);
        ctx.fillStyle = '#8d856c';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-30, -13, 60, 26, 6); else ctx.rect(-30, -13, 60, 26);
        ctx.fill();
        ctx.strokeStyle = 'rgba(84,78,58,0.9)'; ctx.lineWidth = 2.4;
        circ(ctx, 0, 0, 8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-12, 0);
        ctx.moveTo(12, 0); ctx.lineTo(22, 0); ctx.stroke();
        ctx.restore();
      }
    }

    /* Grass cap with a scalloped lower edge */
    var grass = ctx.createLinearGradient(0, -10, 0, 40);
    grass.addColorStop(0, wild > 0.5 ? '#2b7a52' : '#57c46a');
    grass.addColorStop(0.4, wild > 0.5 ? '#1c5c3e' : '#33a05a');
    grass.addColorStop(1, '#17603a');
    ctx.fillStyle = grass;
    ctx.beginPath();
    ctx.moveTo(x0 - 40, 6);
    for (x = x0 - 40; x <= x1 + 80; x += 64) {
      var gi2 = Math.round(x / 64);
      ctx.quadraticCurveTo(x + 32, -6 + (hash(gi2, 254) - 0.5) * 7,
        x + 64, -1 + (hash(gi2 + 1, 254) - 0.5) * 6);
    }
    for (x = x1 + 80; x >= x0 - 40; x -= 36) {       /* scallops */
      var si = Math.round(x / 36);
      ctx.quadraticCurveTo(x - 18, 34 + hash(si, 264) * 14, x - 36, 20 + hash(si, 265) * 8);
    }
    ctx.closePath(); ctx.fill();

    /* Sunlit rim right along the top of the bank */
    ctx.strokeStyle = wild > 0.5 ? 'rgba(150,240,190,0.5)' : 'rgba(205,255,170,0.9)';
    ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    for (x = x0 - 40; x <= x1 + 80; x += 64) {
      var gi3 = Math.round(x / 64);
      if (x === x0 - 40) ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + 32, -7 + (hash(gi3, 254) - 0.5) * 7,
        x + 64, -2 + (hash(gi3 + 1, 254) - 0.5) * 6);
    }
    ctx.stroke();

    /* Clover patches and fallen leaves on the grass */
    for (i = Math.floor(x0 / 74) - 1; i <= Math.ceil(x1 / 74) + 1; i++) {
      var cxp = i * 74 + hash(i, 266) * 60;
      ctx.fillStyle = 'rgba(18,92,52,0.5)';
      ell(ctx, cxp, 14 + hash(i, 267) * 12, 22 + hash(i, 268) * 16, 7, 0); ctx.fill();
      for (var c = 0; c < 5; c++) {
        ctx.fillStyle = c % 2 ? '#69d67e' : '#3fae68';
        circ(ctx, cxp + (hash(i * 7 + c, 269) - 0.5) * 40, 10 + hash(i * 7 + c, 270) * 14, 3.4);
        ctx.fill();
      }
      if (hash(i, 271) > 0.55) {
        leafShape(ctx, cxp + 26, 20, 15, 5, hash(i, 272) * 3,
          ['#c98a3a', '#b86a2e', '#8a9a3a'][Math.abs(i) % 3], null);
      }
    }

    /* Rocks sitting on the bank */
    for (i = Math.floor(x0 / 286) - 1; i <= Math.ceil(x1 / 286) + 1; i++) {
      if (hash(i, 273) < 0.28) continue;
      var bx = i * 286 + hash(i, 274) * 180;
      var br = 17 + hash(i, 275) * 20;
      ctx.fillStyle = 'rgba(8,36,24,0.35)';
      ell(ctx, bx, 6, br * 1.15, 6, 0); ctx.fill();
      drawSpr(ctx, rockSprite(Math.abs(i) % 4), bx, 4 - br * 0.55, br * 2.8, br * 2.6);
    }

    /* Ferns, flowers, mushrooms */
    for (i = Math.floor(x0 / 168) - 1; i <= Math.ceil(x1 / 168) + 1; i++) {
      if (hash(i, 276) > 0.24) {
        fern(ctx, i * 168 + hash(i, 277) * 110, 8, 0.8 + hash(i, 278) * 0.55,
          5000 + Math.abs(i) * 13, ['#145232', '#1f7a4a', '#33a05f']);
      }
      if (hash(i, 279) > 0.68) {          /* toadstool pair */
        var mx = i * 168 + 40 + hash(i, 280) * 90;
        [[0, 1], [17, 0.66]].forEach(function (m) {
          ctx.fillStyle = '#f2e4c8';
          ctx.beginPath();
          ctx.moveTo(mx + m[0] - 4 * m[1], 8);
          ctx.quadraticCurveTo(mx + m[0] - 3 * m[1], -8 * m[1], mx + m[0], -10 * m[1]);
          ctx.quadraticCurveTo(mx + m[0] + 3 * m[1], -8 * m[1], mx + m[0] + 4 * m[1], 8);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = wild > 0.5 ? '#7a4ac4' : '#d9534a';
          ctx.beginPath();
          ctx.arc(mx + m[0], -8 * m[1], 13 * m[1], Math.PI, 0);
          ctx.quadraticCurveTo(mx + m[0], -2 * m[1], mx + m[0] - 13 * m[1], -8 * m[1]);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,246,228,0.95)';
          circ(ctx, mx + m[0] - 5 * m[1], -15 * m[1], 2.6 * m[1]); ctx.fill();
          circ(ctx, mx + m[0] + 4 * m[1], -12 * m[1], 2 * m[1]); ctx.fill();
          if (wild > 0.05) glow(ctx, mx + m[0], -12 * m[1], 26 * m[1], '#b48ae0', 0.4 * wild);
        });
      }
    }
    for (i = Math.floor(x0 / 96) - 1; i <= Math.ceil(x1 / 96) + 1; i++) {
      if (hash(i, 281) > 0.34) {
        flower(ctx, i * 96 + hash(i, 282) * 72, 8, 0.85 + hash(i, 283) * 0.5,
          7000 + Math.abs(i) * 17);
      }
    }

    /* Grass blades, swaying in a travelling breeze */
    ctx.lineCap = 'round';
    for (i = Math.floor(x0 / 17) - 1; i <= Math.ceil(x1 / 17) + 1; i++) {
      var gx = i * 17 + hash(i, 284) * 12;
      var breeze = Math.sin(v.time * 1.6 + gx * 0.012) * 3.4;
      for (var b = 0; b < 3; b++) {
        var hgt = 13 + hash(i * 3 + b, 285) * 17;
        var lean2 = (b - 1) * 6 + (hash(i * 3 + b, 286) - 0.5) * 7 + breeze;
        ctx.strokeStyle = ['#1f7a4a', '#33a05f', '#63cc74'][b];
        ctx.lineWidth = 2.6 - b * 0.4;
        ctx.beginPath();
        ctx.moveTo(gx + (b - 1) * 3.4, 6);
        ctx.quadraticCurveTo(gx + lean2 * 0.3, 6 - hgt * 0.65, gx + lean2, 6 - hgt);
        ctx.stroke();
      }
      if (hash(i, 287) > 0.9) {           /* a seed head */
        ctx.fillStyle = '#e8d9a0';
        ell(ctx, gx + breeze, -22, 3, 7, 0.3); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawWater(ctx, v, x0, x1, bottom, a) {
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = a;
    var i;

    /* Jungle wall behind the pool */
    var ug = ctx.createLinearGradient(0, -100, 0, 14);
    ug.addColorStop(0, 'rgba(8,42,44,0)');
    ug.addColorStop(1, 'rgba(8,42,44,0.88)');
    ctx.fillStyle = ug; ctx.fillRect(x0, -100, x1 - x0, 114);
    for (i = Math.floor(x0 / 132) - 1; i <= Math.ceil(x1 / 132) + 1; i++) {
      blitPuff(ctx, puffFor('waterfall', 'near', i),
        i * 132 + (hash(i, 291) - 0.5) * 60, -30 - hash(i, 292) * 20, 48 + hash(i, 293) * 20);
    }

    /* The pool itself */
    var depth = Math.max(200, bottom + 40);
    var wg = ctx.createLinearGradient(0, 0, 0, depth);
    wg.addColorStop(0, '#5ec8d8');
    wg.addColorStop(0.16, '#2f9db8');
    wg.addColorStop(0.5, '#1a7396');
    wg.addColorStop(1, '#0b4468');
    ctx.fillStyle = wg;
    ctx.fillRect(x0 - 40, 0, x1 - x0 + 80, depth + 40);

    /* Reflected canopy, wobbling in vertical smears */
    ctx.save();
    ctx.beginPath(); ctx.rect(x0 - 40, 0, x1 - x0 + 80, depth); ctx.clip();
    for (i = Math.floor(x0 / 58) - 1; i <= Math.ceil(x1 / 58) + 1; i++) {
      var rx = i * 58 + hash(i, 294) * 40;
      var rl = 60 + hash(i, 295) * 130;
      ctx.fillStyle = i % 3 ? 'rgba(16,80,66,0.34)' : 'rgba(190,240,235,0.22)';
      ctx.beginPath();
      ctx.moveTo(rx, 2);
      for (var k = 1; k <= 6; k++) {
        ctx.lineTo(rx + Math.sin(v.time * 1.8 + k * 1.3 + i) * 7, (rl * k) / 6);
      }
      for (k = 6; k >= 0; k--) {
        ctx.lineTo(rx + 17 + hash(i, 296) * 16 + Math.sin(v.time * 1.8 + k * 1.3 + i) * 7, (rl * k) / 6);
      }
      ctx.closePath(); ctx.fill();
    }
    /* Sun glitter path */
    for (i = Math.floor(x0 / 44) - 1; i <= Math.ceil(x1 / 44) + 1; i++) {
      for (var j = 0; j < 3; j++) {
        var gx = i * 44 + hash(i * 3 + j, 297) * 44;
        var gy = 12 + hash(i * 3 + j, 298) * Math.min(depth, 260);
        var tw = 0.5 + 0.5 * Math.sin(v.time * 3.4 + hash(i * 3 + j, 299) * TAU * 2);
        ctx.strokeStyle = 'rgba(255,246,200,' + (0.16 + tw * 0.6) + ')';
        ctx.lineWidth = 2.4;
        var gw = (7 + gy * 0.09) * (0.6 + tw * 0.7);
        ctx.beginPath(); ctx.moveTo(gx - gw, gy); ctx.lineTo(gx + gw, gy); ctx.stroke();
      }
    }
    ctx.restore();

    /* Expanding ripple rings */
    for (i = Math.floor(x0 / 210) - 1; i <= Math.ceil(x1 / 210) + 1; i++) {
      var cxp = i * 210 + hash(i, 301) * 150;
      var cyp = 26 + hash(i, 302) * 90;
      for (var r2 = 0; r2 < 3; r2++) {
        var cyc = ((v.time * 0.32 + hash(i, 303) + r2 / 3) % 1);
        ctx.strokeStyle = 'rgba(225,250,252,' + (0.65 * (1 - cyc)) + ')';
        ctx.lineWidth = 2.4;
        ell(ctx, cxp, cyp, 12 + cyc * 66, (12 + cyc * 66) * 0.26, 0); ctx.stroke();
      }
      if (hash(i, 304) > 0.6) {           /* a fish shadow cruising by */
        var fx = cxp + Math.sin(v.time * 0.35 + i * 2.4) * 90;
        var dir = Math.cos(v.time * 0.35 + i * 2.4) > 0 ? 1 : -1;
        ctx.save();
        ctx.translate(fx, 58 + hash(i, 305) * 70); ctx.scale(dir, 1);
        ctx.fillStyle = 'rgba(8,52,74,0.55)';
        ell(ctx, 0, 0, 24, 7.5, 0); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-20, 0); ctx.lineTo(-36, -10 + Math.sin(v.time * 7 + i) * 4);
        ctx.lineTo(-36, 10 + Math.sin(v.time * 7 + i) * 4);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    /* Lily pads with lotus blooms */
    for (i = Math.floor(x0 / 240) - 1; i <= Math.ceil(x1 / 240) + 1; i++) {
      if (hash(i, 306) < 0.2) continue;
      var lx = i * 240 + hash(i, 307) * 160;
      var ly = 30 + hash(i, 308) * 86 + Math.sin(v.time * 1.3 + i * 2) * 3;
      [[0, 0, 34], [44, 12, 23], [-40, 16, 19]].forEach(function (pad, pi) {
        var px = lx + pad[0], py = ly + pad[1], pr = pad[2];
        ctx.fillStyle = 'rgba(6,50,66,0.4)';
        ell(ctx, px, py + 5, pr, pr * 0.36, 0); ctx.fill();
        var pg = ctx.createRadialGradient(px - pr * 0.3, py - 6, 4, px, py, pr);
        pg.addColorStop(0, '#4fbd74'); pg.addColorStop(1, '#17603f');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.ellipse(px, py, pr, pr * 0.38, 0, 0.5 + pi, TAU + 0.06 + pi);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(190,245,200,0.55)'; ctx.lineWidth = 1.6;
        for (var vn = 0; vn < 6; vn++) {
          var va = vn / 6 * TAU + pi;
          ctx.beginPath(); ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(va) * pr * 0.9, py + Math.sin(va) * pr * 0.34);
          ctx.stroke();
        }
      });
      if (hash(i, 309) > 0.4) {
        for (var pt = 0; pt < 7; pt++) {
          var pa = -Math.PI / 2 + (pt - 3) * 0.46;
          leafShape(ctx, lx, ly - 4, 22 - Math.abs(pt - 3) * 3, 7, pa,
            pt % 2 ? '#ff9ec0' : '#ffc4da', 'rgba(200,90,130,0.6)');
        }
        ctx.fillStyle = '#ffd23e';
        circ(ctx, lx, ly - 10, 5); ctx.fill();
      }
    }

    /* Boulders breaking the surface, foam at their collars */
    for (i = Math.floor(x0 / 340) - 1; i <= Math.ceil(x1 / 340) + 1; i++) {
      if (hash(i, 311) < 0.24) continue;
      var bx = i * 340 + hash(i, 312) * 200;
      var br = 26 + hash(i, 313) * 30;
      drawSpr(ctx, rockSprite(Math.abs(i) % 4), bx, 16 - br * 0.4, br * 2.8, br * 2.6);
      for (var f = 0; f < 3; f++) {
        var cyc2 = ((v.time * 0.5 + f / 3 + hash(i, 314)) % 1);
        ctx.strokeStyle = 'rgba(240,252,255,' + (0.8 * (1 - cyc2)) + ')';
        ctx.lineWidth = 3;
        ell(ctx, bx, 14 + br * 0.18, br * (1.05 + cyc2 * 0.75), br * (0.3 + cyc2 * 0.2), 0);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(240,252,255,0.9)';
      for (f = 0; f < 8; f++) {
        ell(ctx, bx + (hash(i * 9 + f, 315) - 0.5) * br * 2.2,
          12 + br * 0.18 + (hash(i * 9 + f, 316) - 0.5) * 12,
          7 + hash(i * 9 + f, 317) * 11, 3.6, 0);
        ctx.fill();
      }
    }

    /* Reeds and cattails along the shore */
    for (i = Math.floor(x0 / 150) - 1; i <= Math.ceil(x1 / 150) + 1; i++) {
      if (hash(i, 318) < 0.26) continue;
      var baseX = i * 150 + hash(i, 319) * 90;
      var R = rng(8000 + Math.abs(i) * 19);
      for (var rd = 0; rd < 9; rd++) {
        var rdx = baseX + (R() - 0.5) * 54;
        var rh = 56 + R() * 70;
        var sway = Math.sin(v.time * 1.2 + i + rd) * 5 + (R() - 0.5) * 18;
        ctx.strokeStyle = rd % 2 ? '#1c6b4e' : '#2b8a5f';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(rdx, 14);
        ctx.quadraticCurveTo(rdx + sway * 0.3, 14 - rh * 0.6, rdx + sway, 14 - rh);
        ctx.stroke();
        leafShape(ctx, rdx, 12, rh * 0.72, 4.4,
          -Math.PI / 2 + (R() - 0.5) * 0.9, rd % 2 ? '#23754f' : '#33a06a', null);
        if (rd % 3 === 0) {               /* cattail head */
          ctx.fillStyle = '#6b4423';
          ell(ctx, rdx + sway, 14 - rh + 12, 5, 15, sway * 0.012); ctx.fill();
          ctx.fillStyle = '#8a6238';
          ell(ctx, rdx + sway - 1.6, 14 - rh + 8, 2, 10, sway * 0.012); ctx.fill();
        }
      }
    }

    /* Bright waterline where the pool meets the air */
    ctx.strokeStyle = 'rgba(235,252,255,0.95)'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    for (var x = x0 - 40; x <= x1 + 80; x += 46) {
      var wy = Math.sin(v.time * 2.2 + x * 0.02) * 2.6;
      if (x === x0 - 40) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawGround(ctx, view) {
    var v = normView(view);
    var groundScreenY = (0 - v.camY) * v.scale;
    if (groundScreenY > v.h + 130 * v.scale) return;   /* far below us */
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, v.w, v.h); ctx.clip();
    ctx.translate(-v.camX * v.scale, -v.camY * v.scale);
    ctx.scale(v.scale, v.scale);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    var x0 = v.camX - 60, x1 = v.camX + v.w / v.scale + 60;
    var bottom = v.camY + v.h / v.scale;
    var wf = envWeight(v, 'waterfall');
    if (wf < 0.99) drawLand(ctx, v, x0, x1, bottom, 1);
    if (wf > 0.01) drawWater(ctx, v, x0, x1, bottom, wf);
    ctx.restore();
  }

  /* ============================================================
     ENTITIES — ctx is already in world coordinates
     ============================================================ */

  function drawCanopyPuff(ctx, x, y, r, seed) {
    blitPuff(ctx, puffFor('forest', 'vivid', seed || 0), x, y, r || 80);
  }

  /* Point along a quadratic bezier. */
  function quadAt(p0, p1, p2, t) {
    return [
      lerp(lerp(p0[0], p1[0], t), lerp(p1[0], p2[0], t), t),
      lerp(lerp(p0[1], p1[1], t), lerp(p1[1], p2[1], t), t)
    ];
  }

  /* A gnarled wooden limb the vine is lashed to. */
  function drawBranch(ctx, x, y, seed, flip) {
    var R = rng(11000 + seedInt(seed) * 7);
    ctx.save();
    ctx.translate(x, y); ctx.scale(flip, 1);
    var reach = 46 + R() * 20, rise = 12 + R() * 14;

    /* Twigs first, behind the main limb */
    ctx.strokeStyle = '#4a3220'; ctx.lineCap = 'round';
    for (var i = 0; i < 4; i++) {
      var tx = -reach * (0.25 + R() * 0.7), ty = -rise * R() - 4;
      ctx.lineWidth = 4.5 - i * 0.6;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx - 14 + R() * 28, ty - 24, tx - 26 + R() * 52, ty - 44 - R() * 20);
      ctx.stroke();
    }

    /* Main limb, tapered, with a knuckle at the anchor */
    var tipX = 32 + (seedInt(seed) % 7);
    function limb(colour, w, dy) {
      ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-reach - 28, -rise - 14 + dy);
      ctx.bezierCurveTo(-reach * 0.62, -rise - 2 + dy, -reach * 0.3, 3 + dy, -8, 3 + dy);
      ctx.quadraticCurveTo(14, 3 + dy, tipX, -9 + dy);
      ctx.stroke();
    }
    limb('#3a2615', 18, 3);
    limb('#5f4128', 15, 0);
    limb('#7d5836', 9.5, -3.5);
    limb('rgba(214,178,128,0.75)', 4.5, -7);

    /* Bark fissures */
    ctx.strokeStyle = 'rgba(42,26,12,0.6)'; ctx.lineWidth = 2;
    for (i = 0; i < 6; i++) {
      var bx = -reach + i * (reach / 4.4) + (R() - 0.5) * 12;
      var by = -rise * (1 - i / 6) + 2;
      ctx.beginPath(); ctx.moveTo(bx, by - 6);
      ctx.quadraticCurveTo(bx + 12, by - 2, bx + 24, by + 2);
      ctx.stroke();
    }
    /* Knot + sawn-looking tip rings */
    ctx.fillStyle = '#3a2615';
    ell(ctx, -reach * 0.44, -rise * 0.4, 6.5, 4.6, 0.2); ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,128,0.8)'; ctx.lineWidth = 2;
    ell(ctx, -reach * 0.44, -rise * 0.4, 9.5, 7, 0.2); ctx.stroke();
    ctx.fillStyle = '#c9a06a';
    ell(ctx, tipX + 2, -10, 6, 8, 0.7); ctx.fill();
    ctx.strokeStyle = 'rgba(122,86,46,0.9)'; ctx.lineWidth = 1.6;
    ell(ctx, tipX + 2, -10, 3.6, 5, 0.7); ctx.stroke();
    ell(ctx, tipX + 2, -10, 1.5, 2.4, 0.7); ctx.stroke();

    /* Moss cushion along the top */
    for (i = 0; i < 18; i++) {
      var t = R();
      var mx = lerp(-reach - 10, 18, t);
      var my = lerp(-rise - 16, -6, Math.pow(t, 0.8)) + (R() - 0.5) * 6;
      ctx.fillStyle = ['#1f7a4a', '#2b9757', '#4fbd6d'][(R() * 3) | 0];
      ell(ctx, mx, my, 7 + R() * 10, 4.5 + R() * 4, (R() - 0.5) * 0.5); ctx.fill();
    }
    /* A fern in the fork and, sometimes, orchids */
    fern(ctx, -reach * 0.58, -rise - 8, 0.62, 13000 + seedInt(seed), ['#145232', '#1f7a4a', '#33a05f']);
    if (seedInt(seed) % 3 === 0) {
      for (i = 0; i < 4; i++) {
        var ox = -reach * 0.2 + i * 13, oy = -14 - Math.sin(i * 1.4) * 7;
        for (var pt = 0; pt < 5; pt++) {
          var pa = pt / 5 * TAU;
          ctx.fillStyle = pt % 2 ? '#e87ab8' : '#ffb0d8';
          ell(ctx, ox + Math.cos(pa) * 5, oy + Math.sin(pa) * 5, 5.4, 3.4, pa); ctx.fill();
        }
        ctx.fillStyle = '#ffe98a';
        circ(ctx, ox, oy, 2.6); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawVine(ctx, vine, time, endX, endY) {
    if (!vine) return;
    var x = vine.x, y = vine.y;
    var len = vine.len || 260;
    var seed = vine.seed === undefined ? Math.round(x / 10) : vine.seed;
    var si = seedInt(seed);
    var flip = hash(si, 331) > 0.5 ? 1 : -1;
    var taut = endX !== null && endX !== undefined && endY !== null && endY !== undefined;

    /* Crown above the anchor — two puffs so neighbouring vines
       knit into one continuous, sunlit canopy. */
    var breathe = Math.sin(time * 0.6 + si * 1.3) * 3;
    blitPuff(ctx, puffFor('forest', 'vivid', si + 2),
      x - 88 * flip, y - 34 + breathe * 0.5, 62);
    blitPuff(ctx, puffFor('forest', 'vivid', si + 1),
      x + 82 * flip, y - 26 - breathe * 0.5, 56);
    drawBranch(ctx, x, y, seed, flip);
    blitPuff(ctx, puffFor('forest', 'vivid', si),
      x + breathe * 0.4, y - 56, 80);

    /* The rope of the vine */
    var p0 = [x, y + 4], p1, p2;
    if (taut) {
      p2 = [endX, endY];
      p1 = [(x + endX) / 2, (y + 4 + endY) / 2];       /* dead straight: taut */
    } else {
      var sway = Math.sin(time * 1.05 + si * 1.7) * 9 + Math.sin(time * 0.43 + si) * 5;
      var curl = (hash(si, 332) - 0.5) * 46;
      p2 = [x + sway + curl * 0.35, y + len];
      p1 = [x + sway * 0.22 + curl, y + len * 0.52];
    }

    /* Leaves behind the rope */
    var leafN = Math.max(4, Math.round((taut ? Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) : len) / 52));
    var leaves = [];
    for (var i = 0; i < leafN; i++) {
      var t = 0.1 + (i / leafN) * 0.86;
      var pt = quadAt(p0, p1, p2, t);
      var ahead = quadAt(p0, p1, p2, Math.min(1, t + 0.03));
      var ang = Math.atan2(ahead[1] - pt[1], ahead[0] - pt[0]);
      leaves.push({
        x: pt[0], y: pt[1], ang: ang, t: t,
        side: i % 2 ? 1 : -1,
        s: (1 - t * 0.35) * (0.85 + hash(si * 13 + i, 333) * 0.5),
        i: i
      });
    }
    leaves.forEach(function (lf) {
      if (lf.side > 0) return;
      var flutter = Math.sin(time * 2.2 + lf.i * 1.6 + si) * 0.09;
      leafShape(ctx, lf.x, lf.y, 24 * lf.s, 8 * lf.s,
        lf.ang - 1.15 + flutter, '#1c6b42', 'rgba(140,230,160,0.5)');
    });

    /* Rope strands: shade, body, sunlit fibre, plus a twisting second
       strand so it reads as a living liana rather than a line. */
    ctx.lineCap = 'round';
    function rope(colour, w, off) {
      ctx.strokeStyle = colour; ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(p0[0] + off, p0[1]);
      ctx.quadraticCurveTo(p1[0] + off, p1[1], p2[0] + off, p2[1]);
      ctx.stroke();
    }
    rope('rgba(14,44,26,0.45)', 10.5, 2.5);
    rope('#2e5c26', 8.6, 0);
    rope('#4e7d2e', 6.2, -0.8);
    rope('#7aa83e', 3.4, -1.8);
    rope('rgba(214,240,150,0.85)', 1.7, -2.6);

    /* Twisting companion strand */
    ctx.strokeStyle = '#3d6e2c'; ctx.lineWidth = 3;
    ctx.beginPath();
    var ropeLen = taut ? Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) : len;
    var steps = Math.max(14, Math.round(ropeLen / 13));
    for (i = 0; i <= steps; i++) {
      var tt = i / steps;
      var q = quadAt(p0, p1, p2, tt);
      var qa = quadAt(p0, p1, p2, Math.min(1, tt + 0.02));
      var qa2 = Math.atan2(qa[1] - q[1], qa[0] - q[0]) + Math.PI / 2;
      var wob = Math.sin(tt * ropeLen * 0.085 + si) * 4.6;
      var px = q[0] + Math.cos(qa2) * wob, py = q[1] + Math.sin(qa2) * wob;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    /* Lashing where the vine is tied to the branch */
    ctx.save();
    ctx.translate(x, y + 2);
    for (i = 0; i < 4; i++) {
      ctx.strokeStyle = i % 2 ? '#4e7d2e' : '#6b9a36';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse((i - 1.5) * 5.4, 0, 4.6, 12.5, 0.16, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = '#3d6e2c';
    circ(ctx, 0, 10, 7); ctx.fill();
    ctx.fillStyle = '#7aa83e';
    circ(ctx, -2, 7.5, 4); ctx.fill();
    ctx.restore();

    /* Front leaves + the odd flower */
    leaves.forEach(function (lf) {
      var flutter = Math.sin(time * 2.4 + lf.i * 1.9 + si * 2) * 0.11;
      if (lf.side > 0) {
        leafShape(ctx, lf.x, lf.y, 27 * lf.s, 9 * lf.s,
          lf.ang + 1.1 + flutter, '#2b9757', 'rgba(190,250,190,0.75)');
        leafShape(ctx, lf.x, lf.y, 17 * lf.s, 6 * lf.s,
          lf.ang + 1.75 + flutter, '#3fae68', null);
      }
      if (hash(si * 29 + lf.i, 334) > 0.82) {
        for (var pt2 = 0; pt2 < 5; pt2++) {
          var pa = pt2 / 5 * TAU + lf.i;
          ctx.fillStyle = pt2 % 2 ? '#ffb45e' : '#ffd98a';
          ell(ctx, lf.x + Math.cos(pa) * 5, lf.y + Math.sin(pa) * 5, 5.4, 3.4, pa); ctx.fill();
        }
        ctx.fillStyle = '#e07f08';
        circ(ctx, lf.x, lf.y, 2.8); ctx.fill();
      }
    });

    if (!taut) {
      /* Curled tendril tip, with a fresh leaf unrolling */
      var tipAng = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
      ctx.strokeStyle = '#6b9a36'; ctx.lineWidth = 3.6;
      ctx.beginPath();
      var cxp = p2[0], cyp = p2[1];
      ctx.moveTo(cxp, cyp);
      for (i = 1; i <= 22; i++) {
        var t3 = i / 22;
        var a = tipAng + t3 * Math.PI * 2.5 * flip;
        var r = 15 * (1 - t3 * 0.78);
        var ox = Math.cos(tipAng) * 13 + Math.cos(a) * r - Math.cos(tipAng) * 15;
        var oy = Math.sin(tipAng) * 13 + Math.sin(a) * r - Math.sin(tipAng) * 15;
        ctx.lineTo(cxp + ox + Math.cos(tipAng) * 2, cyp + oy + Math.sin(tipAng) * 2);
      }
      ctx.stroke();
      leafShape(ctx, p2[0], p2[1] - 4, 20, 7, tipAng - 1.2, '#3fae68', 'rgba(190,250,190,0.8)');
      leafShape(ctx, p2[0], p2[1] - 2, 15, 5.4, tipAng + 1.25, '#57c46a', null);
      /* A soft hint of light on the grabbable tip */
      glow(ctx, p2[0], p2[1] - 6, 26, '#d8f79a', 0.16 + Math.sin(time * 2.4 + si) * 0.05);
    } else {
      /* Grip knot under the monkey's hands */
      ctx.fillStyle = '#3d6e2c';
      circ(ctx, p2[0], p2[1], 6.4); ctx.fill();
      ctx.fillStyle = '#7aa83e';
      circ(ctx, p2[0] - 1.8, p2[1] - 2, 3.6); ctx.fill();
    }
  }

  /* ============================================================
     THE MONKEY
     An original little jungle acrobat: chestnut fur, cream muzzle,
     enormous ears, a teal scarf that streams behind him and a tail
     with a mind of its own. About 66 world px from hands to feet.
     While swinging both hands meet at local (0, -29), exactly where
     the game pins the vine, whatever the body rotation is.
     ============================================================ */

  var FUR = {
    dark: '#4c2c17', far: '#5f3a20', body: '#7a4b2a', light: '#9a683c',
    rim: '#c08d54', cream: '#f2d7ae', muzzle: '#f9e6c2', tan: '#d9a877',
    pink: '#e8a08a', nose: '#8a5a3a'
  };

  function monkeyPose(m, time) {
    var state = m.state || 'idle';
    var vx = m.vx || 0, vy = m.vy || 0;
    var speed = Math.hypot(vx, vy);
    var fs = [-10, 1], ns = [11, 2], fh = [-6, 18], nh = [7, 18];
    var p = {
      state: state, head: [2, -14], headTilt: 0, bob: 0,
      mouth: 'smile', eyes: 'open', tail: 'curl', grip: false,
      squashX: 1, squashY: 1, breathe: 0, scarf: clamp(speed / 900, 0, 1)
    };
    var t = time;

    if (state === 'swing') {
      var kick = Math.sin(t * 3.4);
      var lean = clamp(vx / 1400, -1, 1);
      p.armFar = [fs, [-22, -21], [-2.5, -41]];
      p.armNear = [ns, [23, -20], [2.5, -41]];
      p.legFar = [fh, [-14, 27 + kick * 2], [-8 + kick * 6 + lean * 4, 39]];
      p.legNear = [nh, [15, 26 - kick * 2], [10 - kick * 5 + lean * 5, 38]];
      p.head = [2 + lean * 2, -10.5];
      p.headTilt = lean * 0.14;
      p.mouth = speed > 620 ? 'whoo' : 'grin';
      p.tail = 'swing'; p.grip = true;
      p.squashY = 1.035; p.squashX = 0.975;
    } else if (state === 'fly') {
      var w = Math.sin(t * 5.2) * 3;
      p.armNear = [ns, [23, -11 + w * 0.4], [36, -17 + w]];       /* superman! */
      p.armFar = [fs, [-19, 1 - w * 0.5], [-27, 10 - w]];
      p.legFar = [fh, [-6, 29], [-21, 33 + w * 0.6]];
      p.legNear = [nh, [4, 30], [-12, 39 - w * 0.5]];
      p.head = [5, -15]; p.headTilt = 0.1;
      p.mouth = 'whoo'; p.eyes = 'joy'; p.tail = 'stream';
      p.squashY = 1.02;
    } else if (state === 'fall') {
      var f = Math.sin(t * 12), f2 = Math.sin(t * 12 + 2.4);
      p.armFar = [fs, [-21, -13 + f * 6], [-29, -26 + f * 11]];
      p.armNear = [ns, [22, -12 + f2 * 6], [31, -27 + f2 * 11]];
      p.legFar = [fh, [-15, 26 + f2 * 4], [-19, 38 + f * 5]];
      p.legNear = [nh, [16, 27 + f * 4], [20, 37 + f2 * 5]];
      p.head = [1, -15.5]; p.headTilt = Math.sin(t * 9) * 0.12;
      p.mouth = 'o'; p.eyes = 'wide'; p.tail = 'flail';
    } else if (state === 'dive') {
      p.armFar = [fs, [-13, -18], [-3, -35]];
      p.armNear = [ns, [14, -18], [3, -36]];
      p.legFar = [fh, [-5, 30], [-3, 43]];
      p.legNear = [nh, [7, 30], [6, 44]];
      p.head = [2, -13];
      p.mouth = 'grin'; p.eyes = 'keen'; p.tail = 'stream';
      p.squashY = 1.07; p.squashX = 0.93; p.grip = false;
    } else if (state === 'run') {
      var cyc = t * 13.5;
      var s1 = Math.sin(cyc), s2 = Math.sin(cyc + Math.PI);
      p.bob = -Math.abs(Math.cos(cyc)) * 3.4;
      p.legNear = [nh, [7 + s1 * 11, 27 - Math.max(0, s2) * 5],
        [8 + s1 * 17, 39 - Math.max(0, Math.cos(cyc)) * 9]];
      p.legFar = [fh, [-6 + s2 * 11, 27 - Math.max(0, s1) * 5],
        [-5 + s2 * 17, 39 - Math.max(0, -Math.cos(cyc)) * 9]];
      p.armNear = [ns, [12 + s2 * 9, 8], [16 + s2 * 13, 2 + Math.abs(s2) * 4]];
      p.armFar = [fs, [-12 + s1 * 9, 8], [-16 + s1 * 13, 3 + Math.abs(s1) * 4]];
      p.head = [5, -14.5]; p.headTilt = 0.08;
      p.mouth = 'grin'; p.tail = 'run';
    } else if (state === 'dead') {
      p.armFar = [fs, [-20, 2], [-28, 14]];
      p.armNear = [ns, [21, 0], [29, 10]];
      p.legFar = [fh, [-14, 28], [-20, 38]];
      p.legNear = [nh, [15, 29], [21, 36]];
      p.head = [0, -12]; p.headTilt = -0.22;
      p.mouth = 'dizzy'; p.eyes = 'dead'; p.tail = 'limp';
      p.squashY = 0.95; p.squashX = 1.05;
    } else {                                   /* idle */
      var br = Math.sin(t * 2.1);
      p.breathe = br;
      p.bob = br * 1.1;
      var scratch = Math.sin(t * 0.55) > 0.72;  /* now and then, a scratch */
      p.armFar = [fs, [-16, 7], [-15, 19 + br * 1.5]];
      p.armNear = scratch
        ? [ns, [21, -6], [15, -20 + Math.sin(t * 16) * 2.4]]
        : [ns, [17, 7], [13, 18 - br * 1.5]];
      p.legFar = [fh, [-10, 28], [-10, 39]];
      p.legNear = [nh, [12, 28], [13, 39]];
      p.head = [2 + Math.sin(t * 0.7) * 1.6, -14 + br * 0.8];
      p.headTilt = Math.sin(t * 0.7) * 0.07 + (scratch ? 0.16 : 0);
      p.mouth = scratch ? 'o' : 'smile';
      p.tail = 'curl';
    }

    /* Reaching for the next vine overrides the near arm. */
    var reach = clamp(Number(m.reach) || 0, 0, 1);
    if (!p.grip && reach > 0.04 && m.armAngle !== null && m.armAngle !== undefined &&
        (state === 'fly' || state === 'fall' || state === 'run' || state === 'dive')) {
      var local = m.armAngle - (m.rot || 0);
      var dist = 21 + reach * 17;
      var hand = [ns[0] + Math.cos(local) * dist, ns[1] + Math.sin(local) * dist];
      var bend = (1 - reach) * 11 + 2;
      var elbow = [
        (ns[0] + hand[0]) / 2 + Math.cos(local + Math.PI / 2) * bend,
        (ns[1] + hand[1]) / 2 + Math.sin(local + Math.PI / 2) * bend
      ];
      p.armNear = [ns, elbow, hand];
      p.reaching = true;
      if (state === 'fly') { p.eyes = 'keen'; p.mouth = 'grin'; }
    }
    return p;
  }

  /* A tapered, furred limb through shoulder / elbow / hand. */
  function drawLimb(ctx, pts, w0, colour, rimColour) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = FUR.dark; ctx.lineWidth = w0 + 2.6;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] + 1.2);
    ctx.quadraticCurveTo(pts[1][0], pts[1][1] + 1.2, pts[2][0], pts[2][1] + 1.2);
    ctx.stroke();
    ctx.strokeStyle = colour; ctx.lineWidth = w0;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]); ctx.stroke();
    ctx.lineWidth = w0 * 0.78;
    ctx.beginPath(); ctx.moveTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]); ctx.stroke();
    /* Sunlit edge along the top of the limb */
    ctx.strokeStyle = rimColour; ctx.lineWidth = w0 * 0.34;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] - 1, pts[0][1] - w0 * 0.28);
    ctx.quadraticCurveTo(pts[1][0] - 1, pts[1][1] - w0 * 0.3, pts[2][0], pts[2][1] - w0 * 0.2);
    ctx.stroke();
    /* Elbow tuft */
    ctx.fillStyle = colour;
    circ(ctx, pts[1][0], pts[1][1], w0 * 0.52); ctx.fill();
  }

  function drawHand(ctx, x, y, ang, grip, open) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang || 0);
    if (grip) {
      ctx.scale(0.82, 0.82);
      /* Fingers wrapped right around the vine */
      ctx.fillStyle = FUR.tan;
      ell(ctx, 0, 1, 6.4, 6, 0); ctx.fill();
      ctx.strokeStyle = '#b9824e'; ctx.lineWidth = 1.7;
      for (var i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, -3.4 + i * 2.9, 5.6 - Math.abs(i - 1.5) * 0.5, 0.35, Math.PI - 0.2);
        ctx.stroke();
      }
      ctx.fillStyle = '#eec493';
      ell(ctx, -2.4, -2.6, 3.4, 2.4, -0.5); ctx.fill();
      ctx.fillStyle = FUR.tan;                 /* thumb */
      ell(ctx, 5.6, 3.4, 3, 2.2, 0.8); ctx.fill();
    } else {
      ctx.fillStyle = FUR.tan;
      ell(ctx, 0, 0, 6, 5.4, 0); ctx.fill();
      ctx.fillStyle = '#eec493';
      ell(ctx, -1.4, -1.6, 3.6, 2.8, -0.4); ctx.fill();
      /* Fingers — splayed when reaching or flailing */
      ctx.strokeStyle = FUR.tan; ctx.lineCap = 'round';
      var spread = open ? 0.52 : 0.3;
      for (var f = 0; f < 4; f++) {
        var a = (f - 1.5) * spread;
        var len = open ? 8.5 - Math.abs(f - 1.5) * 1.2 : 6;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
        ctx.quadraticCurveTo(Math.cos(a) * len * 0.7, Math.sin(a) * len * 0.7 - 1,
          Math.cos(a) * len, Math.sin(a) * len + (open ? 0 : 2.4));
        ctx.stroke();
      }
      ctx.lineWidth = 3.2;                     /* thumb */
      ctx.beginPath(); ctx.moveTo(1, 4);
      ctx.quadraticCurveTo(6, 7, 9, 5); ctx.stroke();
    }
    ctx.restore();
  }

  function drawFoot(ctx, x, y, ang) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang || 0); ctx.scale(0.86, 0.86);
    ctx.fillStyle = FUR.dark;
    ell(ctx, 1, 2.2, 8.4, 4.6, 0); ctx.fill();
    ctx.fillStyle = FUR.tan;
    ell(ctx, 1, 0.6, 8.4, 4.8, 0); ctx.fill();
    ctx.fillStyle = '#eec493';
    ell(ctx, -1, -1.2, 5.4, 2.8, -0.12); ctx.fill();
    /* Toes, because monkeys grip with everything */
    ctx.fillStyle = FUR.tan;
    for (var i = 0; i < 4; i++) {
      ell(ctx, 8.6, -3.4 + i * 2.5, 3.6 - Math.abs(i - 1.2) * 0.5, 1.9, (i - 1.5) * 0.22);
      ctx.fill();
    }
    ctx.fillStyle = '#c98f5c';
    ell(ctx, 2, 3.4, 5.6, 1.9, 0); ctx.fill();   /* sole */
    ctx.restore();
  }

  function drawTail(ctx, pose, time, m) {
    var base = [-9, 19];
    var pts = [];
    var i, t;
    if (pose.tail === 'stream') {
      for (i = 0; i <= 16; i++) {
        t = i / 16;
        pts.push([
          base[0] - t * 52 + Math.sin(time * 7 - t * 7) * 4 * t,
          base[1] + t * 12 + Math.sin(time * 8.4 - t * 9) * 8 * t - t * t * 10
        ]);
      }
    } else if (pose.tail === 'flail') {
      for (i = 0; i <= 16; i++) {
        t = i / 16;
        pts.push([
          base[0] - Math.sin(t * 4.4 + time * 9) * 20 * t - t * 16,
          base[1] + t * 34 + Math.cos(time * 10 - t * 6) * 7 * t
        ]);
      }
    } else if (pose.tail === 'limp') {
      for (i = 0; i <= 14; i++) {
        t = i / 14;
        pts.push([base[0] - Math.sin(t * 2.6) * 22, base[1] + t * 26 - Math.sin(t * Math.PI) * 4]);
      }
    } else if (pose.tail === 'run') {
      for (i = 0; i <= 16; i++) {
        t = i / 16;
        pts.push([
          base[0] - t * 40 + Math.sin(t * 5 - time * 13) * 5 * t,
          base[1] - Math.sin(t * Math.PI * 0.9) * 22 + Math.sin(time * 13.5 - t * 6) * 5 * t
        ]);
      }
    } else {                                     /* the classic curl */
      var sway = Math.sin(time * (pose.tail === 'swing' ? 3.4 : 1.7)) * (pose.tail === 'swing' ? 9 : 4);
      for (i = 0; i <= 22; i++) {
        t = i / 22;
        if (t < 0.46) {
          var u = t / 0.46;
          pts.push([
            base[0] - Math.sin(u * 1.5) * 26 + sway * u * 0.4,
            base[1] + u * 14 - Math.sin(u * Math.PI) * 3
          ]);
        } else {
          var u2 = (t - 0.46) / 0.54;
          var a = Math.PI * 0.52 + u2 * Math.PI * 2.35;
          var r = 14.5 * (1 - u2 * 0.62);
          pts.push([
            base[0] - 26 + sway * 0.4 + Math.cos(a) * r + sway * u2 * 0.5,
            base[1] + 14 - 14.5 + Math.sin(a) * r + 2
          ]);
        }
      }
    }
    /* Tapered, banded, with a cream tip */
    ctx.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) {
      for (i = 1; i < pts.length; i++) {
        t = i / (pts.length - 1);
        ctx.strokeStyle = pass === 0 ? FUR.dark
          : (t > 0.84 ? FUR.cream : (Math.floor(t * 9) % 2 ? FUR.body : '#6e4225'));
        ctx.lineWidth = (5.8 * (1 - t * 0.55)) + (pass === 0 ? 1.8 : 0);
        ctx.beginPath();
        ctx.moveTo(pts[i - 1][0], pts[i - 1][1] + (pass === 0 ? 1.4 : 0));
        ctx.lineTo(pts[i][0], pts[i][1] + (pass === 0 ? 1.4 : 0));
        ctx.stroke();
      }
    }
    var tip = pts[pts.length - 1];
    ctx.fillStyle = FUR.cream;
    circ(ctx, tip[0], tip[1], 4.6); ctx.fill();
    ctx.fillStyle = '#fff3da';
    circ(ctx, tip[0] - 1.4, tip[1] - 1.4, 2.6); ctx.fill();
  }

  /* His teal scarf — knotted at the throat, streaming with speed. */
  function drawScarfTail(ctx, pose, time) {
    var flow = 0.35 + pose.scarf * 0.9;
    var len = 20 + pose.scarf * 24;
    var pts = [];
    for (var i = 0; i <= 12; i++) {
      var t = i / 12;
      pts.push([
        -6 - t * len * flow + Math.sin(time * 6 - t * 6) * 3 * t,
        -3 + t * (26 - pose.scarf * 30) + Math.sin(time * 8.5 - t * 8) * (4 + pose.scarf * 7) * t
      ]);
    }
    function ribbon(colour, w, dy) {
      ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(function (q, j) {
        if (j === 0) ctx.moveTo(q[0], q[1] + dy); else ctx.lineTo(q[0], q[1] + dy);
      });
      ctx.stroke();
    }
    ribbon('#0d5c5e', 7.6, 1.2);
    ribbon('#14a3a0', 6.4, 0);
    ribbon('#2fc8c0', 3, -1.4);
    /* Coral stripes near the fluttering end */
    ctx.strokeStyle = '#ff7a5e'; ctx.lineCap = 'round';
    [0.9].forEach(function (t) {
      var idx = Math.min(11, Math.floor(t * 12));
      ctx.lineWidth = 6.8;
      ctx.beginPath();
      ctx.moveTo(pts[idx][0], pts[idx][1]);
      ctx.lineTo(pts[idx + 1][0], pts[idx + 1][1]);
      ctx.stroke();
    });
  }

  function drawMonkeyHead(ctx, pose, m, time) {
    var hx = pose.head[0], hy = pose.head[1];
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(pose.headTilt);
    var lookX = clamp((m.vx || 0) / 700, -1, 1) * 2.2 + (pose.reaching ? 1.4 : 0);
    var lookY = clamp((m.vy || 0) / 900, -1, 1) * 1.8;

    /* Enormous ears */
    [[-14.5, -1, 8.6, FUR.far], [15.5, -1, 9.4, FUR.body]].forEach(function (e) {
      ctx.fillStyle = FUR.dark;
      circ(ctx, e[0], e[1] + 1.6, e[2] + 1.4); ctx.fill();
      var eg = ctx.createRadialGradient(e[0] - 3, e[1] - 4, 2, e[0], e[1], e[2] + 2);
      eg.addColorStop(0, FUR.light); eg.addColorStop(1, e[3]);
      ctx.fillStyle = eg;
      circ(ctx, e[0], e[1], e[2]); ctx.fill();
      ctx.fillStyle = FUR.pink;
      ell(ctx, e[0] + (e[0] < 0 ? 1 : -1), e[1] + 0.5, e[2] * 0.58, e[2] * 0.66, e[0] < 0 ? 0.3 : -0.3);
      ctx.fill();
      ctx.fillStyle = '#c97a66';
      ell(ctx, e[0] + (e[0] < 0 ? 1.6 : -1.6), e[1] + 1.4, e[2] * 0.32, e[2] * 0.42, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,225,205,0.8)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(e[0], e[1], e[2] * 0.82, -2.4, -0.7); ctx.stroke();
    });

    /* Skull with cheek fluff */
    ctx.fillStyle = FUR.dark;
    ell(ctx, 0, 1.8, 15.6, 14.6, 0); ctx.fill();
    var hg = ctx.createRadialGradient(-6, -9, 3, 0, 0, 19);
    hg.addColorStop(0, FUR.light);
    hg.addColorStop(0.55, FUR.body);
    hg.addColorStop(1, '#5f3a20');
    ctx.fillStyle = hg;
    ell(ctx, 0, 0, 15.2, 14.2, 0); ctx.fill();
    for (var i = 0; i < 9; i++) {                 /* fluff around the jaw */
      var a = 0.35 + (i / 8) * (Math.PI - 0.7);
      ctx.fillStyle = i % 2 ? FUR.body : '#6e4225';
      circ(ctx, Math.cos(a) * 14.4, Math.sin(a) * 13.4, 4.6 - Math.abs(i - 4) * 0.4);
      ctx.fill();
    }
    /* Sunlit rim on the crown */
    ctx.strokeStyle = 'rgba(232,190,130,0.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 13.6, -2.75, -1.15); ctx.stroke();

    /* Tuft + a little leaf sprout he is very proud of */
    ctx.fillStyle = FUR.body;
    [[-6, -12, -0.7], [-1, -14, -0.15], [4.5, -13.4, 0.45], [9, -11, 0.95]].forEach(function (tf) {
      ctx.save(); ctx.translate(tf[0], tf[1]); ctx.rotate(tf[2]);
      ctx.beginPath();
      ctx.moveTo(-4, 3);
      ctx.quadraticCurveTo(-3, -5, 1.5, -8);
      ctx.quadraticCurveTo(3.4, -4, 4.4, 3);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    });
    ctx.strokeStyle = '#2b7a45'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(3, -15);
    ctx.quadraticCurveTo(5, -20, 8.5, -22); ctx.stroke();
    leafShape(ctx, 8.5, -22, 11, 4.4, -0.55 + Math.sin(time * 3.2) * 0.14, '#3fae68', 'rgba(200,250,200,0.8)');
    leafShape(ctx, 8, -21.4, 8.5, 3.6, -2.5 + Math.sin(time * 3.2 + 1) * 0.12, '#2b9757', null);

    /* Cream face mask: two eye patches flowing into the muzzle */
    ctx.fillStyle = FUR.cream;
    ell(ctx, -5.4, -3.4, 7.4, 8, -0.12); ctx.fill();
    ell(ctx, 6.4, -3.4, 7.4, 8, 0.12); ctx.fill();
    ell(ctx, 0.6, 2.4, 8.6, 7.4, 0); ctx.fill();
    var mg = ctx.createRadialGradient(-3, 2, 2, 1, 7, 13);
    mg.addColorStop(0, FUR.muzzle);
    mg.addColorStop(1, '#e8c491');
    ctx.fillStyle = mg;
    ell(ctx, 1, 7.2, 10.4, 7.6, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,235,0.85)';
    ell(ctx, -2.4, 3.6, 6, 3.4, -0.2); ctx.fill();

    /* Blush */
    ctx.fillStyle = 'rgba(244,150,120,0.5)';
    ell(ctx, -10.4, 4.6, 4.2, 2.8, -0.2); ctx.fill();
    ell(ctx, 12.4, 4.6, 4.2, 2.8, 0.2); ctx.fill();

    /* ---- eyes ---- */
    var blinkCycle = time % 3.6;
    var blink = (blinkCycle < 0.13 && pose.eyes !== 'dead' && pose.eyes !== 'wide')
      ? Math.sin(blinkCycle / 0.13 * Math.PI) : 0;
    [-5.4, 6.6].forEach(function (ex, side) {
      var ey = -3.6;
      if (pose.eyes === 'dead') {
        ctx.strokeStyle = '#33200f'; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
        /* Dizzy spirals */
        ctx.beginPath();
        for (var k = 0; k <= 26; k++) {
          var t = k / 26;
          var sa = t * Math.PI * 3.1 + time * 3 + side * 2;
          var sr = 5.6 * (1 - t * 0.85);
          var px = ex + Math.cos(sa) * sr, py = ey + Math.sin(sa) * sr;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        return;
      }
      if (pose.eyes === 'joy' && blink < 0.2 && Math.sin(time * 0.9) > 0.25) {
        /* Happy closed arcs, some of the time */
        ctx.strokeStyle = '#33200f'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(ex, ey + 2.4, 4.8, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        return;
      }
      var wide = pose.eyes === 'wide' ? 1.22 : 1;
      var eh = 6.4 * wide * (1 - blink * 0.92);
      ctx.fillStyle = '#fffaf0';
      ell(ctx, ex, ey, 5 * wide, Math.max(0.7, eh), 0); ctx.fill();
      if (blink < 0.75) {
        var px2 = ex + lookX, py2 = ey + lookY + (pose.eyes === 'wide' ? -0.6 : 0.4);
        var ig = ctx.createRadialGradient(px2 - 1.4, py2 - 1.8, 0.6, px2, py2, 5);
        ig.addColorStop(0, '#7a4a20');
        ig.addColorStop(0.55, '#3c2210');
        ig.addColorStop(1, '#180c04');
        ctx.fillStyle = ig;
        ell(ctx, px2, py2, 4.1 * (pose.eyes === 'wide' ? 0.82 : 1), Math.max(0.6, 5.2 * (1 - blink)), 0);
        ctx.fill();
        ctx.fillStyle = '#120801';
        ell(ctx, px2, py2, 2.3, Math.max(0.5, 3.1 * (1 - blink)), 0); ctx.fill();
        ctx.fillStyle = '#ffffff';
        circ(ctx, px2 - 1.7, py2 - 2.3, 1.75); ctx.fill();
        circ(ctx, px2 + 1.9, py2 + 1.8, 1); ctx.fill();
      }
      /* Lash line */
      ctx.strokeStyle = '#33200f'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 5.2 * wide, Math.max(0.8, eh + 0.4), 0, Math.PI * 1.06, Math.PI * 1.96);
      ctx.stroke();
      if (side === 1) {                            /* one cheeky lash flick */
        ctx.beginPath();
        ctx.moveTo(ex + 4.8, ey - 3.4);
        ctx.quadraticCurveTo(ex + 8, ey - 5.4, ex + 9.4, ey - 8.4);
        ctx.stroke();
      }
    });

    /* Brows, telling the whole story */
    ctx.strokeStyle = '#4c2c17'; ctx.lineWidth = 2.3; ctx.lineCap = 'round';
    var browY = pose.eyes === 'wide' ? -14.2 : pose.eyes === 'keen' ? -11.4 : -12.6;
    [[-5.4, -1], [6.6, 1]].forEach(function (b) {
      ctx.beginPath();
      if (pose.eyes === 'keen') {
        ctx.moveTo(b[0] - b[1] * 5.4, browY - 2.2);
        ctx.lineTo(b[0] + b[1] * 5.4, browY + 2.6);
      } else if (pose.eyes === 'dead') {
        ctx.moveTo(b[0] - 5, browY + 2);
        ctx.quadraticCurveTo(b[0], browY - 2.6, b[0] + 5, browY + 3.4);
      } else {
        ctx.moveTo(b[0] - 5.4, browY + 1.4);
        ctx.quadraticCurveTo(b[0], browY - 3, b[0] + 5.4, browY + 0.6);
      }
      ctx.stroke();
    });

    /* Nose */
    ctx.fillStyle = FUR.nose;
    ell(ctx, 1, 3.4, 4.4, 3, 0); ctx.fill();
    ctx.fillStyle = '#a97a52';
    ell(ctx, -0.4, 2.2, 2.6, 1.7, -0.3); ctx.fill();
    ctx.fillStyle = '#4c2c17';
    ell(ctx, -1.4, 3.8, 1.5, 1.9, 0.3); ctx.fill();
    ell(ctx, 3.6, 3.8, 1.5, 1.9, -0.3); ctx.fill();
    ctx.strokeStyle = 'rgba(122,80,48,0.75)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(1, 6.2); ctx.lineTo(1, 8.2); ctx.stroke();

    /* ---- mouth ---- */
    ctx.lineCap = 'round';
    if (pose.mouth === 'whoo') {
      ctx.fillStyle = '#5c2418';
      ctx.beginPath();
      ctx.moveTo(-6.4, 7.6);
      ctx.quadraticCurveTo(1, 5.6, 9, 7.2);
      ctx.quadraticCurveTo(8, 16.4, 1.4, 17.4);
      ctx.quadraticCurveTo(-5.4, 16.6, -6.4, 7.6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e86a72';                  /* tongue */
      ell(ctx, 1.6, 15.4, 5, 3, 0); ctx.fill();
      ctx.fillStyle = '#ff9aa2';
      ell(ctx, 0.2, 14.2, 3, 1.8, -0.15); ctx.fill();
      ctx.fillStyle = '#fffaf0';                  /* top teeth */
      ctx.beginPath();
      ctx.moveTo(-5.6, 7.4);
      ctx.quadraticCurveTo(1, 6, 8.2, 7);
      ctx.quadraticCurveTo(6.4, 10.6, 3.4, 10.2);
      ctx.lineTo(1.2, 8.6); ctx.lineTo(-1.2, 10.4);
      ctx.quadraticCurveTo(-4.4, 10.4, -5.6, 7.4);
      ctx.closePath(); ctx.fill();
    } else if (pose.mouth === 'o') {
      ctx.fillStyle = '#5c2418';
      ell(ctx, 1.2, 11.4, 4.4, 5.6, 0); ctx.fill();
      ctx.fillStyle = '#e86a72';
      ell(ctx, 1.2, 14.4, 3, 2.2, 0); ctx.fill();
      ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 2;
      ell(ctx, 1.2, 11.4, 4.4, 5.6, 0); ctx.stroke();
    } else if (pose.mouth === 'grin') {
      ctx.fillStyle = '#5c2418';
      ctx.beginPath();
      ctx.moveTo(-7.4, 7.8);
      ctx.quadraticCurveTo(1, 16.6, 10, 7.4);
      ctx.quadraticCurveTo(1.4, 11.6, -7.4, 7.8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.moveTo(-6.6, 8);
      ctx.quadraticCurveTo(1, 14.4, 9.2, 7.6);
      ctx.quadraticCurveTo(1.4, 10.8, -6.6, 8);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(180,150,120,0.9)'; ctx.lineWidth = 1.4;
      [-2.6, 1.2, 5].forEach(function (tx) {
        ctx.beginPath(); ctx.moveTo(tx, 9.4); ctx.lineTo(tx + 0.4, 12.2); ctx.stroke();
      });
      ctx.strokeStyle = '#6e4225'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7.4, 7.8);
      ctx.quadraticCurveTo(1, 16.6, 10, 7.4);
      ctx.stroke();
    } else if (pose.mouth === 'dizzy') {
      ctx.strokeStyle = '#6e4225'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-7, 9.4);
      ctx.quadraticCurveTo(-3, 6.4, 0.4, 9.4);
      ctx.quadraticCurveTo(3.6, 12.4, 8.4, 8.8);
      ctx.stroke();
      ctx.fillStyle = '#e86a72';                  /* tongue lolling out */
      ctx.beginPath();
      ctx.moveTo(2.4, 10);
      ctx.quadraticCurveTo(1.4, 19, 5.6, 20.4);
      ctx.quadraticCurveTo(10, 20.6, 9.2, 11.4);
      ctx.quadraticCurveTo(6, 8.6, 2.4, 10);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(170,60,72,0.8)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(5.8, 12); ctx.lineTo(6, 18.6); ctx.stroke();
    } else {
      ctx.strokeStyle = '#6e4225'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-5.6, 8.4);
      ctx.quadraticCurveTo(1, 14.6, 8.6, 7.8);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(-6.4, 7.6, 2.2, 0.4, 2.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(9.2, 7, 2.2, 0.8, 2.9); ctx.stroke();
      ctx.fillStyle = '#fffaf0';                  /* one little fang */
      ctx.beginPath();
      ctx.moveTo(4.6, 10.6); ctx.lineTo(7.4, 9.2); ctx.lineTo(6.4, 13.4);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    /* Stars orbiting a dizzy head */
    if (pose.eyes === 'dead') {
      for (var s = 0; s < 3; s++) {
        var a2 = time * 3.4 + s * TAU / 3;
        var sx = hx + Math.cos(a2) * 24;
        var sy = hy - 20 + Math.sin(a2) * 7;
        ctx.save();
        ctx.translate(sx, sy); ctx.rotate(time * 5 + s * 2);
        ctx.globalAlpha = 0.55 + 0.45 * Math.cos(a2);
        starPath(ctx, 0, 0, 7.5, 3.4, 0, true);
        ctx.fillStyle = '#ffd23e'; ctx.fill();
        ctx.strokeStyle = '#d98a08'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.restore();
      }
    }
    /* Panic droplets when falling */
    if (pose.eyes === 'wide') {
      ctx.fillStyle = 'rgba(170,230,255,0.95)';
      for (var d = 0; d < 4; d++) {
        var cyc = (time * 1.7 + d * 0.27) % 1;
        var dx = hx + (d % 2 ? 1 : -1) * (16 + cyc * 15);
        var dy = hy - 12 - cyc * 13 + d * 4;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate((d % 2 ? 1 : -1) * 0.7);
        ctx.globalAlpha = 1 - cyc;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.quadraticCurveTo(4.4, 1, 0, 4.6);
        ctx.quadraticCurveTo(-4.4, 1, 0, -6);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawMonkey(ctx, m, time) {
    if (!m) return;
    time = Number(time) || 0;
    var pose = monkeyPose(m, time);
    ctx.save();
    ctx.translate(m.x || 0, m.y || 0);
    ctx.rotate(m.rot || 0);
    var sc = Number(m.scale) > 0 ? Number(m.scale) : 1;
    ctx.scale(sc * pose.squashX, sc * pose.squashY);
    ctx.translate(0, pose.bob);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    drawTail(ctx, pose, time, m);
    drawScarfTail(ctx, pose, time);

    /* Far limbs, a shade deeper */
    drawLimb(ctx, pose.legFar, 8.6, FUR.far, 'rgba(192,141,84,0.55)');
    drawFoot(ctx, pose.legFar[2][0], pose.legFar[2][1],
      Math.atan2(pose.legFar[2][1] - pose.legFar[1][1], pose.legFar[2][0] - pose.legFar[1][0]) - Math.PI / 2.4);
    drawLimb(ctx, pose.armFar, 7, FUR.far, 'rgba(192,141,84,0.55)');
    if (!pose.grip) {
      drawHand(ctx, pose.armFar[2][0], pose.armFar[2][1],
        Math.atan2(pose.armFar[2][1] - pose.armFar[1][1], pose.armFar[2][0] - pose.armFar[1][0]),
        false, pose.state === 'fall');
    }

    /* ---- body ---- */
    var breathe = pose.breathe * 0.9;
    ctx.fillStyle = FUR.dark;
    ell(ctx, 0, 9.5, 15.4 + breathe * 0.5, 18, 0.06); ctx.fill();
    var bg = ctx.createRadialGradient(-7, -4, 3, 0, 8, 24);
    bg.addColorStop(0, FUR.light);
    bg.addColorStop(0.5, FUR.body);
    bg.addColorStop(1, '#5f3a20');
    ctx.fillStyle = bg;
    ell(ctx, 0, 8, 15 + breathe * 0.5, 17.6, 0.06); ctx.fill();
    /* Fluffy silhouette */
    for (var i = 0; i < 12; i++) {
      var a = -0.5 + (i / 11) * (Math.PI + 1.1);
      ctx.fillStyle = i % 2 ? FUR.body : '#6e4225';
      circ(ctx, Math.cos(a) * 14.6, 8 + Math.sin(a) * 17, 4.4 - Math.abs(i - 5.5) * 0.22);
      ctx.fill();
    }
    /* Cream belly */
    var belly = ctx.createRadialGradient(-3, 2, 2, 2, 12, 17);
    belly.addColorStop(0, FUR.muzzle);
    belly.addColorStop(0.7, FUR.cream);
    belly.addColorStop(1, '#dfb982');
    ctx.fillStyle = belly;
    ell(ctx, 2, 11.5, 9.6 + breathe * 0.7, 13 + breathe * 0.5, 0.05); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,235,0.8)';
    ell(ctx, -1.4, 4.4, 5.6, 6.4, -0.25); ctx.fill();
    ctx.strokeStyle = 'rgba(160,112,66,0.65)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(2.4, 16.4, 2.4, 0.3, Math.PI - 0.3); ctx.stroke();  /* belly button */
    /* Chest fluff */
    ctx.fillStyle = FUR.muzzle;
    for (i = 0; i < 5; i++) {
      circ(ctx, -4 + i * 3.2, -1.4 + Math.abs(i - 2) * 1.3, 3.6);
      ctx.fill();
    }
    /* Fur strokes + sunlit rim down his back */
    ctx.strokeStyle = 'rgba(60,36,18,0.22)'; ctx.lineWidth = 1.5;
    for (i = 0; i < 7; i++) {
      var fy = -2 + i * 4.2;
      ctx.beginPath();
      ctx.moveTo(-13 + Math.abs(i - 3), fy);
      ctx.quadraticCurveTo(-9, fy + 3, -6.4, fy + 5.4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(232,190,130,0.8)'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(0, 8, 14.4, 17, 0.06, Math.PI * 1.02, Math.PI * 1.52); ctx.stroke();

    /* Near leg */
    drawLimb(ctx, pose.legNear, 9.2, FUR.body, 'rgba(220,175,115,0.8)');
    drawFoot(ctx, pose.legNear[2][0], pose.legNear[2][1],
      Math.atan2(pose.legNear[2][1] - pose.legNear[1][1], pose.legNear[2][0] - pose.legNear[1][0]) - Math.PI / 2.4);

    /* Scarf knot at the throat */
    ctx.save();
    ctx.translate(1, -3.4);
    ctx.fillStyle = '#0d5c5e';
    ell(ctx, 0, 2.4, 11.4, 5.2, 0.05); ctx.fill();
    var scg = ctx.createLinearGradient(-12, 0, 12, 0);
    scg.addColorStop(0, '#0f7a7c'); scg.addColorStop(0.45, '#1fc0b8'); scg.addColorStop(1, '#0d6e72');
    ctx.fillStyle = scg;
    ell(ctx, 0, 0.6, 11.4, 5, 0.05); ctx.fill();
    ctx.strokeStyle = 'rgba(8,70,72,0.65)'; ctx.lineWidth = 2;
    for (i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 4.6, -5);
      ctx.quadraticCurveTo(i * 5.2, 0, i * 4.6, 5.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#14a3a0';                     /* the knot */
    circ(ctx, 8.6, 3.4, 5.4); ctx.fill();
    ctx.fillStyle = '#2fc8c0';
    circ(ctx, 7, 1.8, 3.2); ctx.fill();
    ctx.strokeStyle = '#14a3a0'; ctx.lineWidth = 6.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(9, 6);
    ctx.quadraticCurveTo(12 + Math.sin(time * 6) * 2.4, 13, 9.4, 19);
    ctx.stroke();
    ctx.strokeStyle = '#ff7a5e'; ctx.lineWidth = 6.6;
    ctx.beginPath(); ctx.moveTo(10.4, 15.4); ctx.lineTo(9.4, 19); ctx.stroke();
    ctx.restore();

    /* Near arm behind the head (shoulders tuck under the jaw);
       the hands are painted after, so the grip sits on the vine. */
    drawLimb(ctx, pose.armNear, 7.6, FUR.body, 'rgba(220,175,115,0.85)');
    drawMonkeyHead(ctx, pose, m, time);
    if (pose.grip) {
      drawHand(ctx, -2.5, -41, 0, true, false);
      drawHand(ctx, 2.5, -41.6, 0, true, false);
    } else {
      drawHand(ctx, pose.armNear[2][0], pose.armNear[2][1],
        Math.atan2(pose.armNear[2][1] - pose.armNear[1][1], pose.armNear[2][0] - pose.armNear[1][0]),
        false, pose.reaching || pose.state === 'fall' || pose.state === 'fly');
    }

    ctx.restore();
  }

  /* ---- pickups, hazards and props ------------------------------------ */

  function drawBanana(ctx, x, y, time, seed, big) {
    time = Number(time) || 0;
    var si = seedInt(seed === undefined ? Math.round(x / 10) : seed);
    var phase = hash(si, 341) * TAU;
    var bob = Math.sin(time * 2.6 + phase) * 5;
    var spin = Math.sin(time * 1.7 + phase) * 0.34;
    var s = big ? 1.55 : 1;
    ctx.save();
    ctx.translate(x, y + bob);
    if (big) {
      glow(ctx, 0, 0, 58 + Math.sin(time * 4 + phase) * 7, '#ffd23e', 0.65);
      ctx.strokeStyle = 'rgba(255,224,130,' + (0.55 + Math.sin(time * 4 + phase) * 0.3) + ')';
      ctx.lineWidth = 3;
      circ(ctx, 0, 0, 40 + Math.sin(time * 4 + phase) * 4); ctx.stroke();
      /* Orbiting sparkles */
      for (var i = 0; i < 5; i++) {
        var a = time * 2.2 + i * TAU / 5 + phase;
        var sx = Math.cos(a) * 44, sy = Math.sin(a) * 36;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(time * 4 + i);
        starPath(ctx, 0, 0, 7, 2.8, 0, true);
        ctx.fillStyle = '#fff0a8'; ctx.fill();
        ctx.restore();
      }
    } else {
      glow(ctx, 0, 0, 34, '#ffe98a', 0.26 + Math.sin(time * 3 + phase) * 0.08);
    }
    ctx.rotate(spin);
    ctx.scale(s, s);
    /* A bunch for the big one, a single fruit otherwise */
    if (big) {
      [[-13, 6, -0.62, 0.92], [13, 8, 0.58, 0.92], [0, -3, 0, 1.08]].forEach(function (b) {
        ctx.save();
        ctx.translate(b[0], b[1]); ctx.rotate(b[2]); ctx.scale(b[3], b[3]);
        drawSpr(ctx, bananaSprite(), 0, 0, 58, 58);
        ctx.restore();
      });
    } else {
      drawSpr(ctx, bananaSprite(), 0, 0, 68, 68);
    }
    ctx.restore();
  }

  function drawRock(ctx, x, y, r, seed) {
    r = Number(r) > 0 ? Number(r) : 34;
    var si = seedInt(seed === undefined ? Math.round(x / 10) : seed);
    ctx.save();
    ctx.translate(x, y);
    if (hash(si, 351) > 0.5) ctx.scale(-1, 1);
    drawSpr(ctx, rockSprite(si % 4), 0, 0, r * 2.8, r * 2.6);
    ctx.restore();
  }

  function drawSpike(ctx, x, y, seed) {
    var si = seedInt(seed === undefined ? Math.round(x / 10) : seed);
    ctx.save();
    ctx.translate(x, y);
    if (hash(si, 361) > 0.5) ctx.scale(-1, 1);
    /* Poisonous aura so it always reads as danger */
    glow(ctx, 0, -26, 48, '#9a4ac4', 0.3);
    var spr = spikeSprite(si % 3);
    ctx.drawImage(spr.c, -44, -83, 88, 85);
    ctx.restore();
  }

  /* A trunk you must not hit: the bole stays a clear, honest 46 px
     wide from the roots to the crown, whatever the decoration does. */
  function drawTrunkObstacle(ctx, x, y, h, seed) {
    h = Number(h) > 40 ? Number(h) : 240;
    var si = seedInt(seed === undefined ? Math.round(x / 10) : seed);
    var R = rng(15000 + si * 11);
    var flip = hash(si, 371) > 0.5 ? 1 : -1;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    /* Ground shadow + root flare */
    ctx.fillStyle = 'rgba(8,36,24,0.4)';
    ell(ctx, 6, 6, 62, 10, 0); ctx.fill();

    /* Branches behind the crown */
    ctx.strokeStyle = '#4a3220';
    for (var i = 0; i < 5; i++) {
      var dir = (i % 2 ? 1 : -1) * flip;
      var sy = -h + 26 + R() * 70;
      ctx.lineWidth = 11 - i;
      ctx.beginPath(); ctx.moveTo(0, sy);
      ctx.quadraticCurveTo(dir * 46, sy - 14, dir * (78 + R() * 44), sy - 52 - R() * 36);
      ctx.stroke();
    }
    /* One broken stub halfway up, with a bird nest */
    var stubY = -h * (0.52 + hash(si, 372) * 0.16);
    ctx.strokeStyle = '#54371f'; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(0, stubY);
    ctx.quadraticCurveTo(flip * 34, stubY - 8, flip * 58, stubY - 26);
    ctx.stroke();
    ctx.strokeStyle = '#7d5836'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, stubY - 4);
    ctx.quadraticCurveTo(flip * 34, stubY - 12, flip * 58, stubY - 29);
    ctx.stroke();
    if (si % 2 === 0) {
      ctx.save();
      ctx.translate(flip * 52, stubY - 30);
      ctx.fillStyle = '#7a5a30';
      ctx.beginPath();
      ctx.moveTo(-19, -4);
      ctx.quadraticCurveTo(0, 12, 19, -4);
      ctx.quadraticCurveTo(0, -11, -19, -4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#a07a42'; ctx.lineWidth = 2;
      for (i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(-18 + i * 3, -6 + (i % 3) * 3);
        ctx.quadraticCurveTo(0, 4, 18 - i * 2, -7 + (i % 2) * 4);
        ctx.stroke();
      }
      [[-7, '#bfe6f2'], [2, '#a8d8ec'], [10, '#cfeef8']].forEach(function (egg) {
        ctx.fillStyle = egg[1];
        ell(ctx, egg[0], -8, 5.4, 7, 0.15); ctx.fill();
        ctx.fillStyle = 'rgba(90,130,150,0.6)';
        circ(ctx, egg[0] - 2, -9, 1.2); ctx.fill();
        circ(ctx, egg[0] + 2.4, -5.4, 1); ctx.fill();
      });
      ctx.restore();
    }

    /* The bole — 46 wide, gently waisted, flaring into buttresses */
    function bolePath() {
      ctx.beginPath();
      ctx.moveTo(-58, 8);
      ctx.quadraticCurveTo(-34, 2, -26, -46);
      ctx.quadraticCurveTo(-22, -h * 0.4, -23, -h * 0.72);
      ctx.quadraticCurveTo(-23, -h + 18, -15, -h - 6);
      ctx.quadraticCurveTo(0, -h - 16, 15, -h - 6);
      ctx.quadraticCurveTo(23, -h + 18, 23, -h * 0.72);
      ctx.quadraticCurveTo(22, -h * 0.4, 26, -46);
      ctx.quadraticCurveTo(34, 2, 58, 8);
      ctx.closePath();
    }
    var grad = ctx.createLinearGradient(-30, 0, 30, 0);
    grad.addColorStop(0, '#3a2615');
    grad.addColorStop(0.3, '#7d5836');
    grad.addColorStop(0.52, '#66452a');
    grad.addColorStop(0.8, '#4a3220');
    grad.addColorStop(1, '#2e1c0e');
    bolePath(); ctx.fillStyle = grad; ctx.fill();

    ctx.save(); bolePath(); ctx.clip();
    for (i = 0; i < 30; i++) {                    /* bark fissures */
      var bx = (R() - 0.5) * 46;
      var y0 = -R() * h * 0.7, y1 = y0 - 40 - R() * 130;
      ctx.strokeStyle = R() > 0.4 ? 'rgba(34,20,9,0.6)' : 'rgba(226,192,142,0.3)';
      ctx.lineWidth = 1.8 + R() * 2.6;
      ctx.beginPath(); ctx.moveTo(bx, y0);
      ctx.bezierCurveTo(bx + (R() - 0.5) * 12, lerp(y0, y1, 0.33),
        bx + (R() - 0.5) * 12, lerp(y0, y1, 0.66), bx + (R() - 0.5) * 8, y1);
      ctx.stroke();
    }
    for (i = 0; i < 4; i++) {                     /* knots and a hollow */
      var kx = (R() - 0.5) * 26, ky = -40 - R() * (h - 90);
      ctx.fillStyle = 'rgba(26,15,6,0.9)';
      ell(ctx, kx, ky, i === 0 ? 9 : 5, i === 0 ? 14 : 7.5, 0.12); ctx.fill();
      ctx.strokeStyle = 'rgba(214,178,128,0.7)'; ctx.lineWidth = 2.4;
      ell(ctx, kx, ky, i === 0 ? 13 : 8.4, i === 0 ? 19 : 11, 0.12); ctx.stroke();
      if (i === 0) {                              /* eyes in the hollow */
        ctx.fillStyle = '#ffe98a';
        circ(ctx, kx - 3.6, ky - 1, 2.2); ctx.fill();
        circ(ctx, kx + 3.6, ky - 1, 2.2); ctx.fill();
        ctx.fillStyle = '#180c04';
        circ(ctx, kx - 3.6, ky - 1, 1.1); ctx.fill();
        circ(ctx, kx + 3.6, ky - 1, 1.1); ctx.fill();
      }
    }
    for (i = 0; i < 54; i++) {                    /* moss */
      var my = -Math.pow(R(), 1.5) * h;
      ctx.fillStyle = ['rgba(31,122,74,0.75)', 'rgba(43,151,87,0.7)', 'rgba(79,189,109,0.6)'][(R() * 3) | 0];
      ell(ctx, -20 + R() * 26, my, 5 + R() * 11, 4 + R() * 7, R()); ctx.fill();
    }
    /* Warning stripes of pale bark where monkeys have bounced off */
    ctx.fillStyle = 'rgba(226,192,142,0.22)';
    ell(ctx, -19, -h * 0.58, 7, 34, 0.06); ctx.fill();
    ctx.restore();

    bolePath();
    ctx.strokeStyle = 'rgba(30,18,8,0.65)'; ctx.lineWidth = 2.6; ctx.stroke();

    /* Liana spiralling up, ferns in the cracks */
    var turns = Math.max(2, h / 120), phase = R() * TAU;
    for (var pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? '#3d8a52' : '#1c5c36';
      ctx.lineWidth = pass ? 3.4 : 6;
      ctx.beginPath();
      var started = false;
      for (i = 0; i <= 80; i++) {
        var t = i / 80;
        var s = Math.sin(phase + t * turns * TAU);
        if (s < -0.2) { started = false; continue; }
        var px = s * 25, py = -t * (h - 10);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    for (i = 0; i < 16; i++) {
      var tl = R();
      var sl = Math.sin(phase + tl * turns * TAU);
      if (sl < 0) continue;
      leafShape(ctx, sl * 26, -tl * (h - 10), 17 + R() * 9, 6,
        (sl > 0.4 ? -0.5 : 2.7) + (R() - 0.5) * 0.6, '#2b9757', 'rgba(180,245,190,0.6)');
    }
    fern(ctx, -30 * flip, 6, 1.05, 16000 + si, ['#145232', '#1f7a4a', '#33a05f']);
    fern(ctx, 34 * flip, 8, 0.8, 17000 + si, ['#145232', '#1f7a4a', '#33a05f']);

    /* Crown */
    blitPuff(ctx, puffFor('forest', 'vivid', si + 1), -74 * flip, -h - 6, 58);
    blitPuff(ctx, puffFor('forest', 'vivid', si + 3), 72 * flip, -h + 4, 52);
    blitPuff(ctx, puffFor('forest', 'vivid', si), 0, -h - 34, 82);
    ctx.restore();
  }

  function drawMagnet(ctx, x, y, time) {
    time = Number(time) || 0;
    var bob = Math.sin(time * 2.4) * 6;
    ctx.save();
    ctx.translate(x, y + bob);
    glow(ctx, 0, 0, 64 + Math.sin(time * 4.4) * 8, '#ff6b5e', 0.55);
    /* Pulsing field rings */
    for (var i = 0; i < 3; i++) {
      var cyc = (time * 0.72 + i / 3) % 1;
      ctx.strokeStyle = 'rgba(255,150,130,' + (0.75 * (1 - cyc)) + ')';
      ctx.lineWidth = 3.2 - cyc * 1.6;
      ell(ctx, 0, 2, 34 + cyc * 42, (34 + cyc * 42) * 0.92, 0); ctx.stroke();
    }
    /* Field arcs leaping between the poles, plus attracted sparkles */
    ctx.strokeStyle = 'rgba(190,240,255,0.9)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (i = 0; i < 3; i++) {
      var sag = 16 + i * 13 + Math.sin(time * 6 + i * 2) * 3;
      ctx.setLineDash([6, 7]);
      ctx.lineDashOffset = -time * 46 - i * 6;
      ctx.beginPath();
      ctx.moveTo(-24, 30);
      ctx.quadraticCurveTo(0, 30 + sag * 1.7, 24, 30);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (i = 0; i < 6; i++) {
      var a = time * 1.6 + i * TAU / 6;
      var rr = 52 + Math.sin(time * 3.4 + i * 2.2) * 9;
      ctx.fillStyle = i % 2 ? '#ffd23e' : '#bfeef8';
      circ(ctx, Math.cos(a) * rr, Math.sin(a) * rr * 0.86, 3); ctx.fill();
    }
    ctx.rotate(Math.sin(time * 1.9) * 0.16);
    drawSpr(ctx, magnetSprite(), 0, 0, 72, 75);
    ctx.restore();
  }

  function drawStar(ctx, x, y, time) {
    time = Number(time) || 0;
    var bob = Math.sin(time * 2.7) * 6;
    ctx.save();
    ctx.translate(x, y + bob);
    glow(ctx, 0, 0, 74 + Math.sin(time * 4.8) * 10, '#ffd23e', 0.72);
    /* Rotating light rays */
    ctx.save();
    ctx.rotate(time * 0.55);
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 8; i++) {
      var a = i / 8 * TAU;
      var len = (i % 2 ? 56 : 78) + Math.sin(time * 4.8 + i) * 8;
      var grad = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      grad.addColorStop(0, 'rgba(255,226,140,0.55)');
      grad.addColorStop(1, 'rgba(255,226,140,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a + 0.1) * 14, Math.sin(a + 0.1) * 14);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineTo(Math.cos(a - 0.1) * 14, Math.sin(a - 0.1) * 14);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,232,160,' + (0.5 + Math.sin(time * 4.8) * 0.3) + ')';
    ctx.lineWidth = 3;
    circ(ctx, 0, 0, 46 + Math.sin(time * 4.8) * 4); ctx.stroke();
    for (i = 0; i < 6; i++) {
      var a2 = -time * 2.4 + i * TAU / 6;
      ctx.save();
      ctx.translate(Math.cos(a2) * 52, Math.sin(a2) * 46);
      ctx.rotate(time * 5 + i);
      starPath(ctx, 0, 0, 7.5, 3, 0, true);
      ctx.fillStyle = '#fff3b0'; ctx.fill();
      ctx.restore();
    }
    ctx.rotate(Math.sin(time * 2.1) * 0.2);
    var pulse = 1 + Math.sin(time * 4.8) * 0.06;
    ctx.scale(pulse, pulse);
    drawSpr(ctx, starSprite(), 0, 0, 78, 78);
    ctx.restore();
  }

  /* A carved wooden signpost — "YOUR BEST!" and friends. */
  function drawSign(ctx, x, y, text, sub) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.8, 0.8);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(8,36,24,0.38)';
    ell(ctx, 8, 7, 56, 9, 0); ctx.fill();

    /* Post, slightly crooked the way jungle carpentry is */
    ctx.save();
    ctx.rotate(-0.035);
    var pg = ctx.createLinearGradient(-9, 0, 9, 0);
    pg.addColorStop(0, '#3a2615'); pg.addColorStop(0.35, '#7d5836');
    pg.addColorStop(0.7, '#5f4128'); pg.addColorStop(1, '#2e1c0e');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(-8, 10); ctx.lineTo(-7, -128);
    ctx.quadraticCurveTo(0, -136, 7.5, -128);
    ctx.lineTo(8.5, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(34,20,9,0.6)'; ctx.lineWidth = 1.8;
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-5 + i * 3.4, 6);
      ctx.quadraticCurveTo(-3 + i * 3, -60, -5 + i * 3.4, -122);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a06a';
    ell(ctx, 0, -130, 7.6, 4.4, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(122,86,46,0.9)'; ctx.lineWidth = 1.5;
    ell(ctx, 0, -130, 4.4, 2.6, 0); ctx.stroke();
    ctx.restore();

    /* Boards — the main one points the way you are going */
    function board(bx, by, bw, bh, rot, arrow) {
      ctx.save();
      ctx.translate(bx, by); ctx.rotate(rot);
      ctx.fillStyle = 'rgba(30,18,8,0.55)';
      ctx.beginPath();
      ctx.moveTo(-bw / 2 + 3, -bh / 2 + 5);
      ctx.lineTo(bw / 2 - (arrow ? 18 : 0) + 3, -bh / 2 + 5);
      if (arrow) ctx.lineTo(bw / 2 + 16, 5);
      ctx.lineTo(bw / 2 - (arrow ? 18 : 0) + 3, bh / 2 + 5);
      ctx.lineTo(-bw / 2 + 3, bh / 2 + 5);
      ctx.closePath(); ctx.fill();

      var g2 = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
      g2.addColorStop(0, '#a97a48');
      g2.addColorStop(0.35, '#8a6238');
      g2.addColorStop(1, '#66452a');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.moveTo(-bw / 2 + 6, -bh / 2);
      ctx.lineTo(bw / 2 - (arrow ? 18 : 6), -bh / 2);
      if (arrow) { ctx.lineTo(bw / 2 + 14, 0); ctx.lineTo(bw / 2 - 18, bh / 2); }
      else ctx.quadraticCurveTo(bw / 2, -bh / 2, bw / 2, -bh / 2 + 7);
      if (!arrow) ctx.lineTo(bw / 2, bh / 2 - 7);
      ctx.quadraticCurveTo(bw / 2 - 4, bh / 2, bw / 2 - 12, bh / 2);
      ctx.lineTo(-bw / 2 + 8, bh / 2);
      ctx.quadraticCurveTo(-bw / 2, bh / 2 - 4, -bw / 2, bh / 2 - 10);
      ctx.lineTo(-bw / 2, -bh / 2 + 8);
      ctx.quadraticCurveTo(-bw / 2, -bh / 2, -bw / 2 + 6, -bh / 2);
      ctx.closePath(); ctx.fill();
      ctx.save(); ctx.clip();
      /* Plank seams + grain */
      ctx.strokeStyle = 'rgba(60,38,18,0.65)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-bw / 2, -bh * 0.08); ctx.lineTo(bw / 2 + 16, -bh * 0.02); ctx.stroke();
      ctx.lineWidth = 1.5;
      for (var k = 0; k < 9; k++) {
        var gy = -bh / 2 + (k + 0.6) * bh / 9;
        ctx.strokeStyle = k % 2 ? 'rgba(70,46,22,0.4)' : 'rgba(226,192,142,0.28)';
        ctx.beginPath();
        ctx.moveTo(-bw / 2, gy);
        ctx.bezierCurveTo(-bw * 0.15, gy + 3.4, bw * 0.18, gy - 3.4, bw / 2 + 16, gy + 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,232,190,0.35)';
      ctx.fillRect(-bw / 2, -bh / 2, bw + 20, 5);
      ctx.restore();
      ctx.strokeStyle = 'rgba(48,30,14,0.8)'; ctx.lineWidth = 2.6;
      ctx.stroke();
      /* Nails */
      [[-bw / 2 + 13, -bh / 2 + 10], [-bw / 2 + 13, bh / 2 - 10],
       [bw / 2 - 26, -bh / 2 + 10], [bw / 2 - 26, bh / 2 - 10]].forEach(function (n) {
        ctx.fillStyle = '#4a4238';
        circ(ctx, n[0], n[1], 3.4); ctx.fill();
        ctx.fillStyle = '#c8ccd4';
        circ(ctx, n[0] - 1, n[1] - 1.2, 1.7); ctx.fill();
      });
      ctx.restore();
    }

    var label = String(text === undefined || text === null ? '' : text);
    var subLabel = String(sub === undefined || sub === null ? '' : sub);
    board(14, -108, 196, 58, -0.045, true);
    if (subLabel) board(2, -58, 132, 42, 0.05, false);

    /* Carved-and-painted lettering, shrunk to fit whatever it is given */
    function lettering(str, cx, cy, maxW, size, rot, colour) {
      if (!str) return;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(rot);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var s = size;
      ctx.font = '900 ' + s + 'px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
      var w = ctx.measureText(str).width;
      if (w > maxW) {
        s = Math.max(9, s * maxW / w);
        ctx.font = '900 ' + s + 'px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(52,32,14,0.95)';
      ctx.lineWidth = Math.max(3, s * 0.2);
      ctx.strokeText(str, 0, 2);
      ctx.fillStyle = colour;
      ctx.fillText(str, 0, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fillText(str, 0, -s * 0.06);
      ctx.restore();
    }
    lettering(label, 8, -108, 168, 30, -0.045, '#ffe9b8');
    if (subLabel) lettering(subLabel, 2, -58, 112, 26, 0.05, '#a8f0c8');

    /* Rope lashing, a perched frog and a drape of moss */
    ctx.strokeStyle = '#6b9a36'; ctx.lineWidth = 4;
    for (i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, -82 + i * 6, 11, 4.6, 0.1, 0, TAU);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(-62, -140);
    ctx.fillStyle = '#2f9a5e';
    ell(ctx, 0, 0, 13, 10, 0); ctx.fill();
    ctx.fillStyle = '#4fbd74';
    ell(ctx, -2, -3.4, 9.6, 7, -0.15); ctx.fill();
    ctx.fillStyle = '#d8f5c8';
    ell(ctx, 2, 4.4, 7.6, 5.4, 0); ctx.fill();
    [[-6.4, -10], [5.4, -11]].forEach(function (e) {
      ctx.fillStyle = '#2f9a5e';
      circ(ctx, e[0], e[1], 5.6); ctx.fill();
      ctx.fillStyle = '#fffaf0';
      circ(ctx, e[0], e[1] - 1, 4.4); ctx.fill();
      ctx.fillStyle = '#180c04';
      circ(ctx, e[0] + 1.2, e[1] - 1, 2.6); ctx.fill();
      ctx.fillStyle = '#fff';
      circ(ctx, e[0], e[1] - 2.6, 1.2); ctx.fill();
    });
    ctx.strokeStyle = '#17603a'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(1, -2, 8.4, 0.35, Math.PI - 0.5); ctx.stroke();
    ctx.fillStyle = 'rgba(244,150,140,0.65)';
    ell(ctx, -9, 1, 3.6, 2.4, 0); ctx.fill();
    ell(ctx, 11, 0, 3.6, 2.4, 0); ctx.fill();
    ctx.fillStyle = '#2f9a5e';
    ell(ctx, -12, 8, 7, 4.4, 0.4); ctx.fill();
    ell(ctx, 12, 8, 7, 4.4, -0.4); ctx.fill();
    ctx.restore();

    for (i = 0; i < 12; i++) {
      ctx.fillStyle = ['#1f7a4a', '#2b9757', '#4fbd6d'][i % 3];
      ell(ctx, -70 + i * 13 + Math.sin(i * 3.1) * 5, -140 + Math.abs(Math.sin(i * 2.2)) * 6,
        9, 5, Math.sin(i) * 0.4);
      ctx.fill();
    }
    fern(ctx, -26, 10, 0.85, 19000 + Math.round(x), ['#145232', '#1f7a4a', '#33a05f']);
    flower(ctx, 30, 10, 1, 20000 + Math.round(x));
    ctx.restore();
  }

  /* Collection burst: golden stars, rings and embers, t = 0..1 */
  function drawSparkle(ctx, x, y, t, seed) {
    t = clamp(Number(t) || 0, 0, 1);
    var si = seedInt(seed === undefined ? 7 : seed);
    var ease = 1 - Math.pow(1 - t, 3);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    if (t < 0.5) glow(ctx, 0, 0, 30 + ease * 46, '#ffd23e', 0.8 * (1 - t * 2));
    /* Shockwave ring */
    ctx.strokeStyle = 'rgba(255,232,160,' + (0.85 * (1 - t)) + ')';
    ctx.lineWidth = 4.4 * (1 - t) + 0.6;
    circ(ctx, 0, 0, 8 + ease * 58); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,80,' + (0.55 * (1 - t)) + ')';
    ctx.lineWidth = 2.4 * (1 - t) + 0.4;
    circ(ctx, 0, 0, 4 + ease * 40); ctx.stroke();

    for (var i = 0; i < 16; i++) {
      var a = (i / 16) * TAU + hash(si * 17 + i, 381) * 0.7;
      var dist = (26 + hash(si * 17 + i, 382) * 62) * ease;
      var px = Math.cos(a) * dist;
      var py = Math.sin(a) * dist + t * t * 34;          /* they settle */
      var aFade = clamp(1 - Math.pow(t, 1.6) * 1.15, 0, 1);
      if (i % 2 === 0) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + t * 7 * (i % 4 ? 1 : -1));
        ctx.globalAlpha = aFade;
        var sr = (9 + hash(si + i, 383) * 7) * (1 - t * 0.45);
        starPath(ctx, 0, 0, sr, sr * 0.42, 0, true);
        ctx.fillStyle = i % 4 ? '#ffd23e' : '#fff3b0';
        ctx.fill();
        ctx.restore();
      } else {
        /* Ember with a motion streak */
        ctx.strokeStyle = 'rgba(255,214,110,' + (aFade * 0.9) + ')';
        ctx.lineWidth = 3.2 * (1 - t * 0.6);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(a) * 15 * (1 - t), py - Math.sin(a) * 15 * (1 - t));
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,248,220,' + aFade + ')';
        circ(ctx, px, py, 3.2 * (1 - t * 0.5)); ctx.fill();
      }
    }
    /* A few green leaf bits for jungle flavour */
    ctx.globalCompositeOperation = 'source-over';
    for (i = 0; i < 5; i++) {
      var la = hash(si * 23 + i, 384) * TAU;
      var ld = (20 + hash(si * 23 + i, 385) * 46) * ease;
      ctx.save();
      ctx.globalAlpha = clamp(1 - t * 1.2, 0, 1);
      leafShape(ctx, Math.cos(la) * ld, Math.sin(la) * ld + t * t * 46,
        15, 5.4, la + t * 6, '#3fae68', 'rgba(200,250,200,0.7)');
      ctx.restore();
    }
    ctx.restore();
  }

  function drawLeafParticle(ctx, x, y, rot, s, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    /* Flutter: the leaf foreshortens as it tumbles */
    ctx.scale((s || 1) * (0.45 + 0.55 * Math.abs(Math.cos((rot || 0) * 1.7))), s || 1);
    ctx.globalAlpha = a === undefined ? 1 : clamp(a, 0, 1);
    drawSpr(ctx, leafSprite(), 0, 0, 36, 23);
    ctx.restore();
  }

  /* ============================================================
     FOREGROUND — out-of-focus leaves hugging the very edges.
     Sparse, dark, translucent: framing, never obstruction.
     ============================================================ */
  function drawForeground(ctx, view) {
    var v = normView(view);
    var p = 1.15;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, v.w, v.h); ctx.clip();

    /* Clusters sweeping past overhead */
    eachIndex(v, p, 760, 420, 0, function (i) {
      if (hash(i, 391) < 0.3) return;
      var x = layerX(v, i * 760 + (hash(i, 392) - 0.5) * 240, p);
      var s = (0.85 + hash(i, 393) * 0.6) * v.scale;
      var sway = Math.sin(v.time * 0.8 + i * 2.1) * 8 * v.scale;
      ctx.save();
      ctx.globalAlpha = 0.5 * (1 - v.alt * 0.88);
      ctx.translate(x + sway, -96 * s);
      if (hash(i, 394) > 0.5) ctx.scale(-1, 1);
      ctx.drawImage(leafClusterSprite(Math.abs(i) % 3).c, -150 * s, 0, 300 * s, 257 * s);
      ctx.restore();
    });

    /* Low fronds brushing the bottom edge — only when the ground
       is actually down there, so the open sky stays open. */
    var groundY = (0 - v.camY) * v.scale;
    var lowA = clamp(1 - (groundY - v.h) / (260 * v.scale), 0, 1);
    if (lowA > 0.03) {
      eachIndex(v, p, 640, 400, 0, function (i) {
        if (hash(i, 395) < 0.36) return;
        var x = layerX(v, i * 640 + 300 + (hash(i, 396) - 0.5) * 200, p);
        var s = (0.8 + hash(i, 397) * 0.55) * v.scale;
        ctx.save();
        ctx.globalAlpha = 0.46 * lowA;
        ctx.translate(x + Math.sin(v.time * 0.7 + i * 1.6) * 6 * v.scale, v.h + 92 * s);
        ctx.scale(hash(i, 398) > 0.5 ? -1 : 1, -1);
        ctx.drawImage(leafClusterSprite(Math.abs(i + 1) % 3).c, -150 * s, 0, 300 * s, 257 * s);
        ctx.restore();
      });
    }

    /* A permanent whisper of foliage in the top corners */
    [[0, 1], [v.w, -1]].forEach(function (c, idx) {
      ctx.save();
      ctx.globalAlpha = 0.3 * (1 - v.alt * 0.8);
      ctx.translate(c[0], 0);
      ctx.scale(c[1], 1);
      var s = Math.min(1.1, Math.max(0.55, v.w / 1100)) * (0.8 + v.scale * 0.25);
      ctx.rotate(Math.sin(v.time * 0.6 + idx * 2.4) * 0.02);
      ctx.drawImage(leafClusterSprite(idx).c, -128 * s, -118 * s, 280 * s, 240 * s);
      ctx.restore();
    });

    ctx.restore();
  }

  /* ============================================================ */

  MS.Art = {
    drawBackground: drawBackground,
    drawGround: drawGround,
    drawForeground: drawForeground,
    drawVine: drawVine,
    drawMonkey: drawMonkey,
    drawBanana: drawBanana,
    drawRock: drawRock,
    drawSpike: drawSpike,
    drawTrunkObstacle: drawTrunkObstacle,
    drawMagnet: drawMagnet,
    drawStar: drawStar,
    drawSign: drawSign,
    drawSparkle: drawSparkle,
    drawLeafParticle: drawLeafParticle,
    drawCanopyPuff: drawCanopyPuff
  };
})();

