'use strict';
/* ============================================================
   MONKEY SWING v3 — ui-art.js  (Agent 05: UI/UX)
   Canvas UI kit: window.UIArt (also window.MS.UIArt).

   Painted, procedural, no image assets required: wood grain,
   bark rims, parchment fibre, grass, gloss and carved shadows
   are all drawn in code with seeded RNG, so every element is
   stable frame-to-frame (no shimmer) and cheap enough to redraw
   every frame. If Agent 02's generated textures land in
   v3-assets/env/, call UIArt.loadTextures('v3-assets/env/')
   (or UIArt.setTextures({wood: img, parchment: img, bark: img}))
   and they are blended over the painted surfaces automatically.
   Nothing is fetched unless loadTextures() is called, so there
   are no 404s in the console when textures are absent.

   Conventions (same as js/art.js): every function takes ctx
   first, coordinates are CSS pixels in the game's design space,
   `u` in opts is the UI scale unit (game: min(H/720, W/560)).
   Buttons do NOT register hit areas — the game keeps owning
   its `buttons` array; this kit only paints. Pass
   opts.state: 'normal' | 'hover' | 'pressed' | 'disabled'
   (or opts.hover / opts.press booleans) for interaction states.

   Load order: after art.js, before game.js. No dependencies.
   ============================================================ */
window.MS = window.MS || {};

window.UIArt = (function () {
  var TAU = Math.PI * 2;
  var FONT = '"Baloo 2","Comic Sans MS",system-ui,sans-serif';

  /* ---------------- helpers ---------------- */
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rr(ctx, x, y, w, h, r) {
    w = Math.max(0, w); h = Math.max(0, h); r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU); }
  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, TAU); }

  function text(ctx, str, x, y, size, fill, align, outline, weight) {
    ctx.save();
    ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = Math.max(3, size * 0.17); ctx.strokeText(str, x, y); }
    ctx.fillStyle = fill || '#fff'; ctx.fillText(str, x, y);
    ctx.restore();
  }
  function textW(ctx, str, size, weight) {
    ctx.save(); ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT;
    var w = ctx.measureText(str).width; ctx.restore(); return w;
  }
  // Carved-into-wood label: dark drop below, warm face, top light.
  function carvedText(ctx, str, x, y, size, fill, align) {
    text(ctx, str, x, y + Math.max(2, size * 0.055), size, 'rgba(38,18,2,.85)', align);
    text(ctx, str, x, y, size, fill || '#fff6df', align, 'rgba(74,40,8,.55)');
    ctx.save(); ctx.globalAlpha = 0.35;
    text(ctx, str, x, y - Math.max(1, size * 0.03), size, '#fffdf2', align);
    ctx.restore();
  }
  function wrapText(ctx, str, x, y, maxW, size, color, align, weight, lineH) {
    var words = String(str).split(' '), line = '', ly = y, lh = (lineH || 1.18) * size;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (textW(ctx, test, size, weight || 700) > maxW && line) {
        text(ctx, line, x, ly, size, color, align, null, weight || 700); line = words[i]; ly += lh;
      } else line = test;
    }
    if (line) text(ctx, line, x, ly, size, color, align, null, weight || 700);
    return ly - y + size;
  }

  /* ---------------- optional generated textures ---------------- */
  var textures = {};   // {plank, panel, wood, parchment, bark} -> Image
  function setTextures(map) {
    if (!map) return;
    ['plank', 'panel', 'wood', 'parchment', 'bark'].forEach(function (k) {
      if (map[k]) textures[k] = map[k];
    });
  }
  /* Explicit opt-in. Agent 02's generated UI pieces (alpha cutouts):
     <base>plank-sign.webp       painted plank sign, nails baked in
     <base>parchment-panel.webp  bark-frame parchment, grass on top
     When loaded, woodButton (wide signs) and parchmentPanel draw the
     artwork stretched to size; everything else stays painted, and
     the painted version is the automatic fallback until load. */
  function loadTextures(base) {
    if (typeof Image === 'undefined') return;
    [['plank', 'plank-sign.webp'], ['panel', 'parchment-panel.webp']].forEach(function (pair) {
      var img = new Image();
      img.onload = function () { textures[pair[0]] = img; };
      img.src = base + pair[1];
    });
  }
  function hasTex(kind) { var i = textures[kind]; return !!(i && i.width); }
  // Blend a texture over the current clip. Caller sets clip + alpha.
  function textureOverlay(ctx, kind, x, y, w, h, alpha) {
    var img = textures[kind];
    if (!img || !img.width) return false;
    ctx.save(); ctx.globalAlpha = alpha == null ? 0.35 : alpha;
    ctx.globalCompositeOperation = 'overlay';
    // cover-fit
    var s = Math.max(w / img.width, h / img.height);
    ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.restore(); return true;
  }

  /* ---------------- banana / leaf / grass ---------------- */
  function banana(ctx, x, y, s, rot, glow) {
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    if (glow) {
      var gg = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 0.95);
      gg.addColorStop(0, 'rgba(255,242,150,.9)'); gg.addColorStop(1, 'rgba(255,220,80,0)');
      ctx.fillStyle = gg; circ(ctx, 0, 0, s * 0.95); ctx.fill();
    }
    ctx.scale(s / 72, s / 72); ctx.rotate(-0.5);
    var g = ctx.createLinearGradient(-22, -26, 26, 30);
    g.addColorStop(0, '#fff6b0'); g.addColorStop(0.38, '#ffe14a'); g.addColorStop(0.75, '#ffc21c'); g.addColorStop(1, '#e8930c');
    ctx.fillStyle = g; ctx.strokeStyle = '#7c4d0a'; ctx.lineWidth = 3.6; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, -27); ctx.quadraticCurveTo(-18, 4, 6, 24); ctx.quadraticCurveTo(19, 32, 27, 25);
    ctx.quadraticCurveTo(3, 13, 3, -21); ctx.quadraticCurveTo(3, -31, -7, -27); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // ridges
    ctx.strokeStyle = 'rgba(176,104,14,.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, -19); ctx.quadraticCurveTo(-9, 4, 13, 21); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,200,.85)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-1, -20); ctx.quadraticCurveTo(-4, 2, 17, 19); ctx.stroke();
    // stem + tip
    ctx.fillStyle = '#5d7d22'; ctx.strokeStyle = '#3f5a14'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-9, -26); ctx.quadraticCurveTo(-6, -37, 4, -35);
    ctx.quadraticCurveTo(6, -28, 0, -24); ctx.quadraticCurveTo(-5, -22, -9, -26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6d4210'; circ(ctx, 24, 24, 3.4); ctx.fill();
    ctx.restore();
  }

  function leaf(ctx, x, y, s, rot, flip) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); if (flip) ctx.scale(-1, 1);
    var g = ctx.createLinearGradient(-s / 2, 0, s / 2, 0);
    g.addColorStop(0, '#1e7a34'); g.addColorStop(0.55, '#3fae3f'); g.addColorStop(1, '#8ce84f');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(18,80,30,.75)'; ctx.lineWidth = Math.max(1.6, s * 0.035); ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s / 2, 0);
    ctx.quadraticCurveTo(-s * 0.08, -s * 0.42, s / 2, -s * 0.06);
    ctx.quadraticCurveTo(s * 0.05, s * 0.30, -s / 2, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,255,200,.75)'; ctx.lineWidth = Math.max(1.4, s * 0.028); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.44, 0); ctx.quadraticCurveTo(0, -s * 0.10, s * 0.42, -s * 0.06); ctx.stroke();
    ctx.strokeStyle = 'rgba(20,90,35,.5)';
    for (var i = 0; i < 4; i++) {
      var t = -0.3 + i * 0.2;
      ctx.beginPath(); ctx.moveTo(s * t, -s * 0.03);
      ctx.quadraticCurveTo(s * (t + 0.08), -s * 0.16, s * (t + 0.16), -s * 0.20); ctx.stroke();
    }
    ctx.restore();
  }

  // A strip of grass blades along (x..x+w) sitting on baseline y.
  function grassStrip(ctx, x, y, w, h, seed) {
    var R = rng(seed || 5);
    ctx.save(); ctx.lineCap = 'round';
    var n = Math.max(10, Math.min(220, Math.round(w / 4.5)));
    for (var layer = 0; layer < 2; layer++) {
      for (var i = 0; i < n; i++) {
        var gx = x + (i + R() * 0.8) / n * w;
        var gh = h * (0.45 + R() * 0.65) * (layer ? 1 : 0.72);
        var lean = (R() - 0.5) * h * 0.55;
        var hue = layer ? (R() < 0.3 ? '#69c93f' : '#3fae3f') : '#1e7a34';
        ctx.strokeStyle = hue; ctx.lineWidth = Math.max(2.6, h * 0.10);
        ctx.beginPath(); ctx.moveTo(gx, y);
        ctx.quadraticCurveTo(gx + lean * 0.3, y - gh * 0.6, gx + lean, y - gh); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ---------------- wood ---------------- */
  // Irregular plank outline: knocked corners, wobbling bark edge.
  function plankPath(ctx, x, y, w, h, seed, amp) {
    var R = rng(seed || 7);
    amp = amp == null ? Math.min(6, h * 0.06) : amp;
    var inset = Math.min(12, w * 0.05, h * 0.16);
    var step = Math.max(26, Math.min(64, w / 6));
    var pts = [];
    pts.push([x + inset, y + (R() - 0.5) * amp]);
    for (var px = x + step; px < x + w - inset; px += step) pts.push([px, y + (R() - 0.5) * amp * 2]);
    pts.push([x + w - inset, y + (R() - 0.5) * amp]);
    for (var py = y + step * 0.7; py < y + h - inset; py += step * 0.7) pts.push([x + w + (R() - 0.5) * amp * 2, py]);
    pts.push([x + w - inset, y + h + (R() - 0.5) * amp]);
    for (var px2 = x + w - step; px2 > x + inset; px2 -= step) pts.push([px2, y + h + (R() - 0.5) * amp * 2]);
    pts.push([x + inset, y + h + (R() - 0.5) * amp]);
    for (var py2 = y + h - step * 0.7; py2 > y + inset; py2 -= step * 0.7) pts.push([x + (R() - 0.5) * amp * 2, py2]);
    ctx.beginPath();
    pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.closePath();
    return pts;
  }

  var WOOD_TONES = {
    normal: ['#9c6a34', '#7d4f20', '#5d3a14', '#452a0c'],
    warm:   ['#a9743a', '#8a5a26', '#6b421a', '#4e2e0e'],
    dark:   ['#7a5226', '#5f3d18', '#472c0e', '#331e08'],
    pale:   ['#b98a4e', '#9c6f36', '#7d5524', '#5d3d16']
  };

  // Paints wood inside the CURRENT path (caller built + will stroke it).
  function woodSurface(ctx, x, y, w, h, seed, tone) {
    var cols = WOOD_TONES[tone] || WOOD_TONES.normal;
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, cols[0]); g.addColorStop(0.42, cols[1]);
    g.addColorStop(0.78, cols[2]); g.addColorStop(1, cols[3]);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    var R = rng((seed || 3) + 101);
    // plank seams with bevel light under each seam
    var planks = Math.max(1, Math.round(h / 46));
    for (var i = 1; i < planks; i++) {
      var py = y + h * i / planks, ph = hash(seed * 7 + i) * 6.28;
      ctx.strokeStyle = 'rgba(34,17,3,.72)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 8, py);
      for (var px = x; px <= x + w + 8; px += 46) ctx.lineTo(px, py + Math.sin(px * 0.016 + ph) * 2.6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,214,150,.30)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 8, py + 3.4);
      for (var px3 = x; px3 <= x + w + 8; px3 += 46) ctx.lineTo(px3, py + 3.4 + Math.sin(px3 * 0.016 + ph) * 2.6);
      ctx.stroke();
    }
    // long sinuous grain: dark + light pairs
    var grain = Math.max(6, Math.min(64, Math.round(w * h / 5200)));
    for (var j = 0; j < grain; j++) {
      var gy = y + R() * h, gx = x - 10 + R() * w * 0.35, gl = w * (0.35 + R() * 0.75);
      var wob = (R() - 0.5) * 9, dark = R() < 0.58;
      ctx.strokeStyle = dark ? 'rgba(46,24,6,' + (0.16 + R() * 0.22) + ')'
                             : 'rgba(255,212,148,' + (0.10 + R() * 0.16) + ')';
      ctx.lineWidth = 1.4 + R() * 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.bezierCurveTo(gx + gl * 0.33, gy + wob, gx + gl * 0.66, gy - wob, gx + gl, gy + wob * 0.4);
      ctx.stroke();
    }
    // knots with growth rings
    var knots = Math.min(4, Math.round(w / 150));
    for (var k = 0; k < knots; k++) {
      var kx = x + w * (0.14 + R() * 0.72), ky = y + h * (0.2 + R() * 0.6), kr = 5 + R() * 7;
      for (var ring = 3; ring >= 1; ring--) {
        ell(ctx, kx, ky, kr * ring * 0.85, kr * ring * 0.55, 0.15);
        ctx.strokeStyle = 'rgba(40,20,4,' + (0.20 + ring * 0.10) + ')'; ctx.lineWidth = 1.8; ctx.stroke();
      }
      ell(ctx, kx, ky, kr * 0.5, kr * 0.34, 0.15);
      ctx.fillStyle = 'rgba(38,19,4,.8)'; ctx.fill();
      ell(ctx, kx - kr * 0.16, ky - kr * 0.14, kr * 0.18, kr * 0.11, 0.15);
      ctx.fillStyle = 'rgba(255,220,160,.5)'; ctx.fill();
    }
    // pores
    ctx.fillStyle = 'rgba(40,20,4,.20)';
    var pores = Math.min(160, Math.round(w * h / 2600));
    for (var p = 0; p < pores; p++) { circ(ctx, x + R() * w, y + R() * h, 0.8 + R() * 1.5); ctx.fill(); }
    textureOverlay(ctx, 'wood', x, y, w, h, 0.32);
    // top sheen + bottom shade + side vignette
    var sheen = ctx.createLinearGradient(x, y, x, y + h);
    sheen.addColorStop(0, 'rgba(255,236,190,.30)'); sheen.addColorStop(0.22, 'rgba(255,236,190,0)');
    sheen.addColorStop(0.82, 'rgba(0,0,0,0)'); sheen.addColorStop(1, 'rgba(20,8,0,.34)');
    ctx.fillStyle = sheen; ctx.fillRect(x - 12, y - 12, w + 24, h + 24);
    var side = ctx.createLinearGradient(x, y, x + w, y);
    side.addColorStop(0, 'rgba(20,8,0,.26)'); side.addColorStop(0.08, 'rgba(20,8,0,0)');
    side.addColorStop(0.92, 'rgba(20,8,0,0)'); side.addColorStop(1, 'rgba(20,8,0,.26)');
    ctx.fillStyle = side; ctx.fillRect(x - 12, y - 12, w + 24, h + 24);
    ctx.restore();
  }

  function nail(ctx, x, y, r) {
    ctx.save();
    circ(ctx, x, y + r * 0.28, r); ctx.fillStyle = 'rgba(24,10,0,.45)'; ctx.fill();
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
    g.addColorStop(0, '#f4e3c2'); g.addColorStop(0.55, '#b08d57'); g.addColorStop(1, '#6e5226');
    circ(ctx, x, y, r); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(46,28,6,.8)'; ctx.lineWidth = Math.max(1.2, r * 0.22); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,40,12,.75)'; ctx.lineWidth = Math.max(1.1, r * 0.2); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x + r * 0.45, y); ctx.stroke();
    circ(ctx, x - r * 0.34, y - r * 0.38, r * 0.2); ctx.fillStyle = 'rgba(255,255,240,.9)'; ctx.fill();
    ctx.restore();
  }

  function stateOf(opts) {
    if (opts.state) return opts.state;
    if (opts.disabled) return 'disabled';
    if (opts.press || opts.pressed) return 'pressed';
    if (opts.hover) return 'hover';
    return 'normal';
  }

  /* Wooden plank sign/button. opts: seed, size, color, icon(ctx,cx,cy,s),
     leaf, banana, nails (default on when big enough), state/hover/press,
     tone, textDx, shadow (default on). */
  function woodButton(ctx, x, y, w, h, label, opts) {
    opts = opts || {};
    var seed = opts.seed || 11, st = stateOf(opts);
    var lift = st === 'hover' ? -3 : st === 'pressed' ? 3.5 : 0;
    ctx.save();
    ctx.translate(0, lift);
    // Generated plank artwork for wide signs (square icon buttons stay
    // painted — stretching the sign that far would smear the nails).
    if (hasTex('plank') && !opts.painted && w / h >= 1.35 && w / h <= 4.2) {
      if (opts.shadow !== false) {
        ctx.shadowColor = 'rgba(16,26,8,' + (st === 'pressed' ? 0.30 : 0.48) + ')';
        ctx.shadowBlur = st === 'pressed' ? 5 : 12;
        ctx.shadowOffsetY = st === 'pressed' ? 2 : 6;
      }
      try {
        ctx.filter = st === 'hover' ? 'brightness(1.13) saturate(1.08)'
          : st === 'pressed' ? 'brightness(0.84)'
          : st === 'disabled' ? 'grayscale(0.65) brightness(0.92)' : 'none';
      } catch (e) { /* canvas filter unsupported: draw plain */ }
      ctx.drawImage(textures.plank, x - w * 0.012, y - h * 0.03, w * 1.024, h * 1.06);
      try { ctx.filter = 'none'; } catch (e) {}
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (opts.leaf) leaf(ctx, x + w * 0.27, y + h * 0.54, h * 0.62, -0.55);
      if (opts.banana) banana(ctx, x + w * 0.90, y + h * 0.32, h * 0.52, 0.5);
      if (label) {
        var lines2 = String(label).split('\n');
        var size2 = opts.size || Math.min(h * (lines2.length > 1 ? 0.34 : 0.47),
          w / (Math.max.apply(null, lines2.map(function (l) { return l.length; })) * 0.60));
        for (var li = 0; li < lines2.length; li++) {
          carvedText(ctx, lines2[li], x + w / 2 + (opts.textDx || 0),
            y + h / 2 + (li - (lines2.length - 1) / 2) * size2 * 1.06, size2, opts.color || '#fff6df');
        }
      }
      if (opts.icon) opts.icon(ctx, x + w / 2, y + h / 2, Math.min(w, h));
      ctx.restore();
      return;
    }
    if (opts.shadow !== false) {
      ctx.shadowColor = 'rgba(16,26,8,' + (st === 'pressed' ? 0.30 : 0.48) + ')';
      ctx.shadowBlur = st === 'pressed' ? 5 : 12;
      ctx.shadowOffsetY = st === 'pressed' ? 2 : 6;
    }
    // bark rim: outer dark jagged plate behind the face
    plankPath(ctx, x - 3, y - 3, w + 6, h + 6, seed + 40, Math.min(7, h * 0.075));
    var rim = ctx.createLinearGradient(x, y, x, y + h);
    rim.addColorStop(0, '#5d3a14'); rim.addColorStop(1, '#331e08');
    ctx.fillStyle = rim; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    // face
    plankPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
    woodSurface(ctx, x, y, w, h, seed + 1, opts.tone);
    // rim light (cream, reference-style) + inner carved line
    plankPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
    ctx.strokeStyle = st === 'hover' ? 'rgba(255,250,224,.98)' : 'rgba(255,246,220,.88)';
    ctx.lineWidth = 3; ctx.stroke();
    plankPath(ctx, x + 5, y + 5, w - 10, h - 10, seed + 2, 4);
    ctx.strokeStyle = 'rgba(38,19,4,.55)'; ctx.lineWidth = 2.6; ctx.stroke();
    plankPath(ctx, x + 8, y + 8, w - 16, h - 16, seed + 3, 4);
    ctx.strokeStyle = 'rgba(255,222,168,.20)'; ctx.lineWidth = 1.8; ctx.stroke();
    if (st === 'hover') {
      plankPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
      ctx.save(); ctx.clip();
      var hg = ctx.createLinearGradient(x, y, x, y + h);
      hg.addColorStop(0, 'rgba(255,240,190,.34)'); hg.addColorStop(0.5, 'rgba(255,240,190,0)');
      ctx.fillStyle = hg; ctx.fillRect(x, y, w, h); ctx.restore();
    }
    if (st === 'pressed') {
      plankPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
      ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(30,14,0,.20)'; ctx.fillRect(x, y, w, h); ctx.restore();
    }
    if (opts.leaf) leaf(ctx, x + w * 0.27, y + h * 0.54, h * 0.62, -0.55);
    if (opts.banana) banana(ctx, x + w * 0.90, y + h * 0.32, h * 0.52, 0.5);
    if (label) {
      var lines = String(label).split('\n');
      var size = opts.size || Math.min(h * (lines.length > 1 ? 0.34 : 0.47),
        w / (Math.max.apply(null, lines.map(function (l) { return l.length; })) * 0.60));
      for (var i = 0; i < lines.length; i++) {
        carvedText(ctx, lines[i], x + w / 2 + (opts.textDx || 0),
          y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.06, size, opts.color || '#fff6df');
      }
    }
    if (opts.icon) opts.icon(ctx, x + w / 2, y + h / 2, Math.min(w, h));
    if (opts.nails !== false && w > 120 && h > 56) {
      var nr = clamp(h * 0.055, 4, 8), nx = Math.min(20, w * 0.07), ny = Math.min(17, h * 0.20);
      nail(ctx, x + nx, y + ny, nr); nail(ctx, x + w - nx, y + ny, nr);
      nail(ctx, x + nx, y + h - ny, nr); nail(ctx, x + w - nx, y + h - ny, nr);
    }
    if (st === 'disabled') {
      plankPath(ctx, x - 3, y - 3, w + 6, h + 6, seed + 40, Math.min(7, h * 0.075));
      ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(96,96,88,.48)'; ctx.fillRect(x - 6, y - 6, w + 12, h + 12); ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------- parchment bark-frame panel ---------------- */
  /* opts: seed, grass (default true), title (chunky white on the bark
     top edge, reference popup style), titleSize, inset.
     Returns the parchment inset (px) so callers can lay out inside. */
  // Inner parchment rect for a panel at (x,y,w,h) — same numbers
  // whether the generated artwork or the painted panel is in use.
  function panelInner(x, y, w, h) {
    if (hasTex('panel')) {
      return { x: x + w * 0.118, y: y + h * 0.175, w: w * 0.764, h: h * 0.705 };
    }
    var inset = Math.max(28, Math.min(50, h * 0.08));
    return { x: x + inset, y: y + inset, w: w - inset * 2, h: h - inset * 2 };
  }

  function parchmentPanel(ctx, x, y, w, h, opts) {
    opts = opts || {};
    var seed = opts.seed || 21;
    if (hasTex('panel') && !opts.painted) {
      ctx.save();
      ctx.shadowColor = 'rgba(8,22,12,.5)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
      // artwork carries its own grass + bark; slight oversize so the
      // parchment area lands on (x,y,w,h)
      ctx.drawImage(textures.panel, x - w * 0.012, y - h * 0.055, w * 1.024, h * 1.10);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (opts.title) {
        var ts2 = opts.titleSize || Math.min(46, h * 0.085);
        text(ctx, opts.title, x + w / 2, y + h * 0.085, ts2, '#fff',
          'center', 'rgba(74,44,14,.92)');
      }
      ctx.restore();
      return Math.round(w * 0.118);
    }
    ctx.save();
    ctx.shadowColor = 'rgba(8,22,12,.52)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    plankPath(ctx, x, y, w, h, seed, 13);
    woodSurface(ctx, x, y, w, h, seed + 3, 'dark');
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    // bark ridges around the frame
    ctx.save();
    plankPath(ctx, x, y, w, h, seed, 13); ctx.clip();
    var R = rng(seed + 31);
    ctx.lineCap = 'round';
    for (var i = 0; i < Math.min(90, Math.round((w + h) / 22)); i++) {
      var side = i % 4, bx, by, ang;
      if (side === 0) { bx = x + R() * w; by = y + R() * 30; ang = (R() - 0.5) * 0.7; }
      else if (side === 1) { bx = x + R() * w; by = y + h - R() * 30; ang = (R() - 0.5) * 0.7; }
      else if (side === 2) { bx = x + R() * 30; by = y + R() * h; ang = Math.PI / 2 + (R() - 0.5) * 0.7; }
      else { bx = x + w - R() * 30; by = y + R() * h; ang = Math.PI / 2 + (R() - 0.5) * 0.7; }
      var bl = 16 + R() * 34;
      ctx.strokeStyle = R() < 0.6 ? 'rgba(28,14,2,.55)' : 'rgba(190,138,80,.4)';
      ctx.lineWidth = 3 + R() * 4;
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + Math.cos(ang) * bl * 0.5, by + Math.sin(ang) * bl * 0.5 + (R() - 0.5) * 8,
        bx + Math.cos(ang) * bl, by + Math.sin(ang) * bl);
      ctx.stroke();
    }
    // moss patches on the bark
    for (var m = 0; m < 14; m++) {
      var ms = m % 4, mx, my;
      if (ms === 0) { mx = x + R() * w; my = y + 6 + R() * 22; }
      else if (ms === 1) { mx = x + R() * w; my = y + h - 6 - R() * 22; }
      else if (ms === 2) { mx = x + 6 + R() * 22; my = y + R() * h; }
      else { mx = x + w - 6 - R() * 22; my = y + R() * h; }
      ell(ctx, mx, my, 12 + R() * 22, 6 + R() * 10, R() * TAU);
      ctx.fillStyle = 'rgba(63,140,52,' + (0.16 + R() * 0.22) + ')'; ctx.fill();
    }
    textureOverlay(ctx, 'bark', x, y, w, h, 0.30);
    ctx.restore();
    plankPath(ctx, x, y, w, h, seed, 13);
    ctx.strokeStyle = 'rgba(255,246,220,.85)'; ctx.lineWidth = 3; ctx.stroke();

    // parchment sheet
    var inset = opts.inset || Math.max(28, Math.min(50, h * 0.08));
    var ix = x + inset, iy = y + inset, iw = w - inset * 2, ih = h - inset * 2;
    // sheet drop shadow onto bark
    plankPath(ctx, ix + 3, iy + 6, iw, ih, seed + 5, 9);
    ctx.fillStyle = 'rgba(30,16,2,.45)'; ctx.fill();
    plankPath(ctx, ix, iy, iw, ih, seed + 5, 9);
    var pg = ctx.createRadialGradient(x + w / 2, y + h * 0.40, 40, x + w / 2, y + h / 2, w * 0.74);
    pg.addColorStop(0, '#fae8c2'); pg.addColorStop(0.55, '#f3daa9');
    pg.addColorStop(0.85, '#e8c78c'); pg.addColorStop(1, '#d9ae6e');
    ctx.fillStyle = pg; ctx.fill();
    ctx.save();
    plankPath(ctx, ix, iy, iw, ih, seed + 5, 9); ctx.clip();
    var R2 = rng(seed + 47);
    // fibres + speckles
    ctx.lineCap = 'round';
    for (var f = 0; f < Math.min(240, Math.round(iw * ih / 4200)); f++) {
      var fx = ix + R2() * iw, fy = iy + R2() * ih, fa = R2() * TAU, fl = 4 + R2() * 11;
      ctx.strokeStyle = R2() < 0.5 ? 'rgba(190,148,82,.28)' : 'rgba(255,248,224,.5)';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(176,130,66,.18)';
    for (var s2 = 0; s2 < Math.min(200, Math.round(iw * ih / 5200)); s2++) {
      circ(ctx, ix + R2() * iw, iy + R2() * ih, 0.8 + R2() * 2.2); ctx.fill();
    }
    // age stains
    for (var st2 = 0; st2 < 5; st2++) {
      var sx = ix + R2() * iw, sy = iy + R2() * ih, sr = 40 + R2() * 110;
      var sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
      sg.addColorStop(0, 'rgba(198,148,78,.16)'); sg.addColorStop(1, 'rgba(198,148,78,0)');
      ctx.fillStyle = sg; circ(ctx, sx, sy, sr); ctx.fill();
    }
    textureOverlay(ctx, 'parchment', ix, iy, iw, ih, 0.28);
    // inner edge shading (sheet curls into the frame)
    var edge = ctx.createLinearGradient(ix, iy, ix, iy + ih);
    edge.addColorStop(0, 'rgba(122,84,36,.30)'); edge.addColorStop(0.06, 'rgba(122,84,36,0)');
    edge.addColorStop(0.94, 'rgba(122,84,36,0)'); edge.addColorStop(1, 'rgba(122,84,36,.34)');
    ctx.fillStyle = edge; ctx.fillRect(ix, iy, iw, ih);
    ctx.restore();
    plankPath(ctx, ix, iy, iw, ih, seed + 5, 9);
    ctx.strokeStyle = 'rgba(120,78,34,.6)'; ctx.lineWidth = 3; ctx.stroke();

    if (opts.grass !== false) {
      grassStrip(ctx, x + 14, y + 8, w - 28, Math.min(52, h * 0.09), seed + 61);
      leaf(ctx, x + 30, y + 14, 74, -2.5); leaf(ctx, x + 44, y + 8, 60, -2.0);
      leaf(ctx, x + w - 30, y + 14, 74, -0.65, true); leaf(ctx, x + w - 44, y + 8, 60, -1.15, true);
    }
    if (opts.title) {
      var ts = opts.titleSize || Math.min(46, h * 0.085);
      text(ctx, opts.title, x + w / 2, y + inset * 0.42, ts, '#fff',
        'center', 'rgba(74,44,14,.92)');
    }
    ctx.restore();
    return inset;
  }

  /* ---------------- logo ---------------- */
  // One arched chunky word. size = cap height-ish px.
  function logoWord(ctx, word, cx, cy, size, opts) {
    opts = opts || {};
    var arc = opts.arc == null ? 0.30 : opts.arc;
    ctx.save();
    ctx.font = '800 ' + size + 'px ' + FONT;
    var widths = [], total = 0, i, ch;
    for (i = 0; i < word.length; i++) {
      var wdt = ctx.measureText(word[i]).width * 0.94;
      widths.push(wdt); total += wdt;
    }
    var x = cx - total / 2;
    for (i = 0; i < word.length; i++) {
      ch = word[i];
      var t = word.length === 1 ? 0 : (i / (word.length - 1) - 0.5);
      var ly = cy + t * t * size * arc * 1.5 - size * 0.06;
      var jitter = (hash(i * 13.7 + word.length) - 0.5) * 0.045;
      var grow = 1 + (1 - Math.abs(t) * 2) * 0.07;   // middle letters bigger
      ctx.save();
      ctx.translate(x + widths[i] / 2, ly);
      ctx.rotate(t * arc * 1.5 + jitter);
      ctx.scale(grow, grow);
      ctx.font = '800 ' + size + 'px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      // 3D extrusion
      var depth = Math.max(4, Math.round(size * 0.11));
      for (var d = depth; d >= 1; d--) {
        ctx.fillStyle = d > depth * 0.55 ? '#3d1e04' : '#5d3208';
        ctx.fillText(ch, 0, d * 1.25);
      }
      // thick brown outline
      ctx.strokeStyle = '#4a2405'; ctx.lineWidth = size * 0.19;
      ctx.strokeText(ch, 0, 0);
      // gradient face
      var g = ctx.createLinearGradient(0, -size * 0.58, 0, size * 0.58);
      if (opts.green) {
        g.addColorStop(0, '#f2ffb0'); g.addColorStop(0.35, '#a5e84f');
        g.addColorStop(0.72, '#3fae3f'); g.addColorStop(1, '#1e7a34');
      } else {
        g.addColorStop(0, '#fff9c4'); g.addColorStop(0.32, '#ffe14a');
        g.addColorStop(0.68, '#ffab1c'); g.addColorStop(1, '#f06414');
      }
      ctx.fillStyle = g; ctx.fillText(ch, 0, 0);
      // gloss band across the top third
      ctx.save();
      ctx.beginPath(); ctx.rect(-widths[i], -size * 0.62, widths[i] * 2, size * 0.40); ctx.clip();
      ctx.globalAlpha = 0.55; ctx.fillStyle = '#fffef4';
      ctx.fillText(ch, 0, -size * 0.015);
      ctx.restore();
      // warm rim at the bottom
      ctx.save();
      ctx.beginPath(); ctx.rect(-widths[i], size * 0.30, widths[i] * 2, size * 0.34); ctx.clip();
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#a83c05';
      ctx.fillText(ch, 0, size * 0.01);
      ctx.restore();
      ctx.restore();
      x += widths[i];
    }
    ctx.restore();
    return total;
  }

  /* Full MONKEY SWING logo centred on (cx, cy); scale 1 ≈ 1280x720
     title size (matches v2 art.logo footprint). opts: leaf, banana. */
  function logo(ctx, cx, cy, scale, opts) {
    opts = opts || {};
    scale = scale || 1;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale);
    logoWord(ctx, 'MONKEY', 0, -62, 94, { arc: 0.30 });
    logoWord(ctx, 'SWING', 0, 38, 108, { arc: 0.34 });
    if (opts.leaf !== false) leaf(ctx, 128, -128, 64, -0.5);
    if (opts.banana) banana(ctx, -214, 34, 70, 0.55, true);
    // sparkles
    sparkle(ctx, -218, -104, 15, 0.4); sparkle(ctx, 226, -36, 12, 1.1);
    ctx.restore();
  }

  function sparkle(ctx, x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    var g = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(1, 'rgba(255,240,170,.25)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.15, -r * 0.15, r, 0);
    ctx.quadraticCurveTo(r * 0.15, r * 0.15, 0, r);
    ctx.quadraticCurveTo(-r * 0.15, r * 0.15, -r, 0);
    ctx.quadraticCurveTo(-r * 0.15, -r * 0.15, 0, -r);
    ctx.fill(); ctx.restore();
  }

  /* ---------------- bank pill / buy / pips / bars ---------------- */
  /* opts: plus (green + button), state. Amount is right-of-medallion. */
  function bankPill(ctx, x, y, w, h, amount, opts) {
    opts = opts || {};
    var st = stateOf(opts);
    ctx.save();
    if (st === 'pressed') ctx.translate(0, 2.5);
    ctx.shadowColor = 'rgba(16,26,8,.45)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 4;
    rr(ctx, x, y, w, h, h / 2);
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#f0dcb2'); g.addColorStop(0.5, '#dec08e'); g.addColorStop(1, '#c09a5c');
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip();
    var R = rng(77);
    ctx.fillStyle = 'rgba(150,108,52,.20)';
    for (var i = 0; i < 60; i++) { circ(ctx, x + R() * w, y + R() * h, 0.8 + R() * 1.6); ctx.fill(); }
    var sheen = ctx.createLinearGradient(x, y, x, y + h);
    sheen.addColorStop(0, 'rgba(255,250,230,.55)'); sheen.addColorStop(0.42, 'rgba(255,250,230,0)');
    sheen.addColorStop(1, 'rgba(96,62,20,.30)');
    ctx.fillStyle = sheen; ctx.fillRect(x, y, w, h);
    ctx.restore();
    rr(ctx, x, y, w, h, h / 2);
    ctx.strokeStyle = '#6e4a1a'; ctx.lineWidth = 3.6; ctx.stroke();
    rr(ctx, x + 3.5, y + 3.5, w - 7, h - 7, h / 2);
    ctx.strokeStyle = 'rgba(255,248,224,.65)'; ctx.lineWidth = 1.8; ctx.stroke();
    // banana medallion (carved wood disc)
    var mcx = x + h * 0.52, mcy = y + h / 2, mr = h * 0.47;
    circ(ctx, mcx, mcy + 2, mr); ctx.fillStyle = 'rgba(60,36,8,.5)'; ctx.fill();
    var mg = ctx.createRadialGradient(mcx - mr * 0.35, mcy - mr * 0.4, mr * 0.15, mcx, mcy, mr);
    mg.addColorStop(0, '#b98348'); mg.addColorStop(0.6, '#8a5a26'); mg.addColorStop(1, '#5d3a14');
    circ(ctx, mcx, mcy, mr); ctx.fillStyle = mg; ctx.fill();
    ctx.strokeStyle = '#452a0c'; ctx.lineWidth = 3; ctx.stroke();
    circ(ctx, mcx, mcy, mr * 0.8);
    ctx.strokeStyle = 'rgba(255,222,168,.35)'; ctx.lineWidth = 1.8; ctx.stroke();
    banana(ctx, mcx, mcy, h * 0.84, 0.35);
    carvedText(ctx, String(amount), x + w / 2 + h * 0.20, y + h / 2 + 1, h * 0.54, '#fff8e8');
    if (opts.plus) {
      var px = x + w - h * 0.06, py = y + h / 2, ps = h * 0.70;
      ctx.save();
      ctx.shadowColor = 'rgba(16,40,10,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
      rr(ctx, px - ps / 2, py - ps / 2, ps, ps, ps * 0.28);
      var pg = ctx.createLinearGradient(px, py - ps / 2, px, py + ps / 2);
      pg.addColorStop(0, '#9df25e'); pg.addColorStop(0.55, '#57c93a'); pg.addColorStop(1, '#2a9e34');
      ctx.fillStyle = pg; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#eaffea'; ctx.lineWidth = 3; ctx.stroke();
      ell(ctx, px - ps * 0.14, py - ps * 0.28, ps * 0.26, ps * 0.13, -0.35);
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = h * 0.14; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - ps * 0.26, py); ctx.lineTo(px + ps * 0.26, py);
      ctx.moveTo(px, py - ps * 0.26); ctx.lineTo(px, py + ps * 0.26);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /* Green grass buy button. opts.state: 'buy'|'equip'|'inuse'|'max'|
     'disabled' plus hover/press via opts.hover/opts.press; opts.seed. */
  function buyButton(ctx, x, y, w, h, label, opts) {
    opts = opts || {};
    var kind = opts.state || 'buy';
    var pressed = opts.press || opts.pressed, hover = opts.hover;
    ctx.save();
    ctx.translate(0, pressed ? 3 : hover ? -2 : 0);
    ctx.shadowColor = 'rgba(12,34,10,' + (pressed ? 0.3 : 0.5) + ')';
    ctx.shadowBlur = pressed ? 4 : 9; ctx.shadowOffsetY = pressed ? 2 : 5;
    rr(ctx, x, y, w, h, Math.min(14, h * 0.24));
    var g = ctx.createLinearGradient(x, y, x, y + h);
    if (kind === 'inuse') { g.addColorStop(0, '#ffe95e'); g.addColorStop(0.55, '#ffc21c'); g.addColorStop(1, '#e8930c'); }
    else if (kind === 'max' || kind === 'disabled') { g.addColorStop(0, '#a8b39a'); g.addColorStop(1, '#71805f'); }
    else { g.addColorStop(0, '#9df25e'); g.addColorStop(0.5, '#57c93a'); g.addColorStop(1, '#2a9e34'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.save(); rr(ctx, x, y, w, h, Math.min(14, h * 0.24)); ctx.clip();
    // grass blades growing from the bottom edge
    var R = rng((opts.seed || 9) + 201);
    ctx.lineCap = 'round';
    var blades = Math.max(8, Math.min(30, Math.round(w / 11)));
    for (var i = 0; i < blades; i++) {
      var gx = x + (i + 0.5) / blades * w + (R() - 0.5) * 6;
      var gh = h * (0.5 + R() * 0.48), lean = (R() - 0.5) * 14;
      ctx.strokeStyle = kind === 'inuse' ? 'rgba(166,104,10,.4)'
        : (kind === 'max' || kind === 'disabled') ? 'rgba(70,84,58,.45)'
        : (R() < 0.4 ? 'rgba(18,110,32,.5)' : 'rgba(220,255,190,.4)');
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(gx, y + h + 2);
      ctx.quadraticCurveTo(gx + lean * 0.3, y + h - gh * 0.6, gx + lean, y + h - gh);
      ctx.stroke();
    }
    var sheen = ctx.createLinearGradient(x, y, x, y + h);
    sheen.addColorStop(0, 'rgba(255,255,255,' + (hover ? 0.5 : 0.38) + ')');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(10,50,14,.28)');
    ctx.fillStyle = sheen; ctx.fillRect(x, y, w, h);
    if (pressed) { ctx.fillStyle = 'rgba(10,40,10,.18)'; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    rr(ctx, x, y, w, h, Math.min(14, h * 0.24));
    ctx.strokeStyle = kind === 'inuse' ? '#fff3c4' : '#eaffea'; ctx.lineWidth = 3; ctx.stroke();
    rr(ctx, x + 3, y + 3, w - 6, h - 6, Math.min(11, h * 0.2));
    ctx.strokeStyle = 'rgba(14,70,20,.35)'; ctx.lineWidth = 1.8; ctx.stroke();
    if (label) {
      var size = opts.size || Math.min(h * 0.52, w / (label.length * 0.58));
      text(ctx, label, x + w / 2, y + h / 2 + 1, size, '#fff', 'center',
        kind === 'inuse' ? 'rgba(140,84,6,.8)' : 'rgba(18,84,28,.8)');
    }
    ctx.restore();
  }

  /* Carved level slots. opts: u (scale), gap. Returns total width. */
  function levelPips(ctx, x, y, level, max, opts) {
    opts = opts || {};
    var u = opts.u || 1, pw = 26 * u, ph = 15 * u, gap = (opts.gap || 6) * u;
    max = max || 5;
    ctx.save();
    for (var i = 0; i < max; i++) {
      var px = x + i * (pw + gap);
      rr(ctx, px, y, pw, ph, ph * 0.36);
      ctx.fillStyle = 'rgba(30,17,4,.55)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,232,190,.35)'; ctx.lineWidth = 1.6; ctx.stroke();
      if (i < level) {
        rr(ctx, px + 2, y + 2, pw - 4, ph - 4, ph * 0.3);
        var g = ctx.createLinearGradient(px, y, px, y + ph);
        g.addColorStop(0, '#c4ff7a'); g.addColorStop(0.55, '#69c93f'); g.addColorStop(1, '#2a9e34');
        ctx.fillStyle = g; ctx.fill();
        ell(ctx, px + pw * 0.36, y + ph * 0.32, pw * 0.26, ph * 0.16, -0.2);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
      }
    }
    ctx.restore();
    return max * pw + (max - 1) * gap;
  }

  /* Carved trough progress bar. opts: fill color pair, shine. */
  function progressBar(ctx, x, y, w, h, frac, opts) {
    opts = opts || {};
    frac = clamp(frac || 0, 0, 1);
    ctx.save();
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = opts.track || 'rgba(28,16,4,.62)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,232,190,.30)'; ctx.lineWidth = 1.8; ctx.stroke();
    if (frac > 0) {
      var fw = Math.max(h, w * frac);
      ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip();
      rr(ctx, x, y, fw, h, h / 2);
      var g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, opts.fillTop || '#c4ff7a');
      g.addColorStop(0.55, opts.fill || '#69c93f');
      g.addColorStop(1, opts.fillBottom || '#2a9e34');
      ctx.fillStyle = g; ctx.fill();
      // moving-free gloss stripe + segment ticks
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      rr(ctx, x + 3, y + h * 0.14, fw - 6, h * 0.3, h * 0.15); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------- shop / mission cards ---------------- */
  /* Dark brown shop card with grain. opts: seed, done (green tint),
     highlight (gold rim). */
  function card(ctx, x, y, w, h, opts) {
    opts = opts || {};
    ctx.save();
    ctx.shadowColor = 'rgba(24,14,2,.4)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    rr(ctx, x, y, w, h, Math.min(16, h * 0.16));
    var g = ctx.createLinearGradient(x, y, x, y + h);
    if (opts.done) { g.addColorStop(0, '#6d8f34'); g.addColorStop(1, '#4a6b22'); }
    else { g.addColorStop(0, '#73502c'); g.addColorStop(0.55, '#5d3f20'); g.addColorStop(1, '#472c12'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.save(); rr(ctx, x, y, w, h, Math.min(16, h * 0.16)); ctx.clip();
    var R = rng((opts.seed || 13) + 301);
    ctx.lineCap = 'round';
    for (var i = 0; i < Math.min(26, Math.round(w / 22)); i++) {
      var gy = y + R() * h, gx = x + R() * w * 0.4, gl = w * (0.3 + R() * 0.6);
      ctx.strokeStyle = R() < 0.6 ? 'rgba(34,19,4,.28)' : 'rgba(255,216,160,.14)';
      ctx.lineWidth = 1.6 + R() * 1.8;
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + gl / 2, gy + (R() - 0.5) * 7, gx + gl, gy + (R() - 0.5) * 5);
      ctx.stroke();
    }
    var sheen = ctx.createLinearGradient(x, y, x, y + h);
    sheen.addColorStop(0, 'rgba(255,240,205,.20)'); sheen.addColorStop(0.3, 'rgba(255,240,205,0)');
    sheen.addColorStop(1, 'rgba(16,8,0,.30)');
    ctx.fillStyle = sheen; ctx.fillRect(x, y, w, h);
    ctx.restore();
    rr(ctx, x, y, w, h, Math.min(16, h * 0.16));
    ctx.strokeStyle = opts.highlight ? 'rgba(255,217,59,.95)' : 'rgba(255,232,190,.38)';
    ctx.lineWidth = opts.highlight ? 3.4 : 2.4; ctx.stroke();
    ctx.restore();
  }

  function sectionHeader(ctx, x, y, w, h, label, opts) {
    opts = opts || {};
    ctx.save();
    ctx.shadowColor = 'rgba(24,14,2,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rr(ctx, x, y, w, h, Math.min(10, h * 0.22));
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#eed3a2'); g.addColorStop(0.55, '#dcb87e'); g.addColorStop(1, '#c39c5a');
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(110,74,26,.65)'; ctx.lineWidth = 2.2; ctx.stroke();
    leaf(ctx, x + h * 0.55, y + h / 2, h * 0.72, -0.4);
    leaf(ctx, x + w - h * 0.55, y + h / 2, h * 0.72, -0.4, true);
    carvedText(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || h * 0.56, '#fff8e8');
    ctx.restore();
  }

  // Shop background: warm brown with fibre speckle + soft vignette.
  function shopBackdrop(ctx, W, H) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#a37f54'); g.addColorStop(0.55, '#8d6c42'); g.addColorStop(1, '#75552f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save();
    var R = rng(401);
    for (var i = 0; i < 420; i++) {
      ctx.fillStyle = R() < 0.55 ? 'rgba(84,58,28,.22)' : 'rgba(255,230,190,.13)';
      circ(ctx, R() * W, R() * H, 0.8 + R() * 1.9); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (var j = 0; j < 26; j++) {
      var gy = R() * H, gx = R() * W * 0.5, gl = W * (0.25 + R() * 0.5);
      ctx.strokeStyle = 'rgba(84,58,28,.13)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.bezierCurveTo(gx + gl * 0.3, gy + (R() - 0.5) * 22, gx + gl * 0.7, gy + (R() - 0.5) * 22, gx + gl, gy);
      ctx.stroke();
    }
    var v = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.3, W / 2, H / 2, W * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(40,24,6,.34)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function newStamp(ctx, x, y, u, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot == null ? -0.28 : rot);
    text(ctx, 'NEW!', 0, 0, 26 * (u || 1), '#ffe95e', 'center', 'rgba(122,68,6,.92)');
    ctx.restore();
  }

  /* One mission row. theme 'dark' (shop column card) or 'parchment'
     (missions panel, no card bg). m: {text, prog, target, reward,
     isNew, done, claimed}. opts: u, seed. Layout assumes h ≈ 104u. */
  function missionRow(ctx, x, y, w, h, m, opts) {
    opts = opts || {};
    var u = opts.u || 1, dark = opts.theme !== 'parchment';
    var frac = m.target > 0 ? clamp(m.prog / m.target, 0, 1) : 0;
    ctx.save();
    if (dark) card(ctx, x, y, w, h, { seed: opts.seed || 17, done: m.done || m.claimed });
    var textCol = dark ? '#fff3d6' : (m.done || m.claimed ? '#4a7d2e' : '#7a5518');
    var subCol = dark ? '#e8cf9e' : '#96702f';
    if (m.isNew && !m.done && !m.claimed) newStamp(ctx, x + 40 * u, y + 26 * u, u);
    var tx = x + (m.isNew && !m.done && !m.claimed ? 78 : 24) * u;
    wrapText(ctx, m.text, tx, y + 32 * u,
      x + w - 98 * u - tx, 25 * u, textCol, 'left', 800, 1.12);
    // progress
    var barW = w - 150 * u;
    progressBar(ctx, x + 22 * u, y + h - 30 * u, barW, 15 * u, frac,
      dark ? {} : { track: 'rgba(122,84,36,.35)' });
    text(ctx, m.prog + '/' + m.target, x + 30 * u + barW, y + h - 22 * u,
      20 * u, subCol, 'left', dark ? 'rgba(60,38,12,.6)' : null, 800);
    // reward
    banana(ctx, x + w - 54 * u, y + 34 * u, 46 * u, 0.3, m.done && !m.claimed);
    text(ctx, '+' + m.reward, x + w - 54 * u, y + 70 * u, 24 * u,
      dark ? '#ffe9a8' : '#8a6a1e', 'center', dark ? 'rgba(60,38,12,.8)' : null);
    if (m.done || m.claimed) checkIcon(ctx, x + w - 54 * u, y + 34 * u, 54 * u);
    ctx.restore();
  }

  /* Vine slider with banana knob. Returns knob centre x.
     opts: u, value 0..1 passed separately. */
  function slider(ctx, x, y, w, value, opts) {
    opts = opts || {};
    var u = opts.u || 1, h = 24 * u;
    value = clamp(value || 0, 0, 1);
    ctx.save();
    rr(ctx, x, y - h / 2, w, h, h / 2);
    ctx.fillStyle = 'rgba(96,62,24,.42)'; ctx.fill();
    ctx.strokeStyle = 'rgba(110,74,26,.55)'; ctx.lineWidth = 2.2; ctx.stroke();
    if (value > 0) {
      ctx.save(); rr(ctx, x, y - h / 2, w, h, h / 2); ctx.clip();
      rr(ctx, x, y - h / 2, Math.max(h, w * value), h, h / 2);
      var g = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2);
      g.addColorStop(0, '#c4ff7a'); g.addColorStop(0.55, '#57c93a'); g.addColorStop(1, '#2a9e34');
      ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      rr(ctx, x + 3, y - h * 0.36, Math.max(h, w * value) - 6, h * 0.3, h * 0.15); ctx.fill();
      ctx.restore();
    }
    var kx = x + w * value;
    circ(ctx, kx, y + 3, 23 * u); ctx.fillStyle = 'rgba(60,36,8,.4)'; ctx.fill();
    var kg = ctx.createRadialGradient(kx - 8 * u, y - 9 * u, 3, kx, y, 23 * u);
    kg.addColorStop(0, '#fff6df'); kg.addColorStop(0.65, '#f0dcb2'); kg.addColorStop(1, '#c8a468');
    circ(ctx, kx, y, 23 * u); ctx.fillStyle = kg; ctx.fill();
    ctx.strokeStyle = '#8a6224'; ctx.lineWidth = 3; ctx.stroke();
    banana(ctx, kx, y, 34 * u, 0.3);
    ctx.restore();
    return kx;
  }

  function toggle(ctx, x, y, w, h, on, opts) {
    opts = opts || {};
    ctx.save();
    rr(ctx, x, y, w, h, h / 2);
    var g = ctx.createLinearGradient(x, y, x, y + h);
    if (on) { g.addColorStop(0, '#8ce84f'); g.addColorStop(1, '#2a9e34'); }
    else { g.addColorStop(0, '#9a8a72'); g.addColorStop(1, '#6e5f48'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,248,224,.8)'; ctx.lineWidth = 2.6; ctx.stroke();
    var kx = on ? x + w - h / 2 : x + h / 2;
    circ(ctx, kx, y + h / 2 + 2, h * 0.40); ctx.fillStyle = 'rgba(40,24,4,.35)'; ctx.fill();
    var kg = ctx.createRadialGradient(kx - h * 0.14, y + h * 0.32, 2, kx, y + h / 2, h * 0.42);
    kg.addColorStop(0, '#fffdf4'); kg.addColorStop(1, '#e2c491');
    circ(ctx, kx, y + h / 2, h * 0.40); ctx.fillStyle = kg; ctx.fill();
    ctx.strokeStyle = '#8a6224'; ctx.lineWidth = 2.4; ctx.stroke();
    if (on) checkIcon(ctx, kx, y + h / 2, h * 0.52);
    ctx.restore();
  }

  /* ---------------- HUD ---------------- */
  // Small wooden pause button (top-right in game).
  function hudPause(ctx, x, y, s, opts) {
    opts = opts || {};
    woodButton(ctx, x, y, s, s, null, {
      seed: opts.seed || 41, state: opts.state, nails: false,
      icon: function (c, cx, cy, is) { pauseIcon(c, cx, cy, is * 0.92); }
    });
  }

  /* Right-aligned distance / banana stack under the pause button.
     (x, y) = top-right anchor. opts: u, world (shows multiplier). */
  function hudStats(ctx, x, y, dist, bananas, opts) {
    opts = opts || {};
    var u = opts.u || 1;
    ctx.save();
    text(ctx, Math.floor(dist) + ' m', x, y + 20 * u, 36 * u, '#fff', 'right', 'rgba(36,58,26,.78)');
    text(ctx, String(bananas), x - 38 * u, y + 60 * u, 33 * u, '#fff', 'right', 'rgba(36,58,26,.78)');
    banana(ctx, x - 16 * u, y + 60 * u, 42 * u, 0.3);
    if (opts.world > 1) {
      text(ctx, 'World ' + opts.world + ' · bananas x' + opts.world,
        x, y + 94 * u, 21 * u, '#ffe9a8', 'right', 'rgba(36,58,26,.72)');
    }
    ctx.restore();
  }

  // Magnet countdown ring with icon (bottom-right in game).
  function magnetTimer(ctx, cx, cy, s, frac) {
    ctx.save();
    circ(ctx, cx, cy, s * 0.62); ctx.fillStyle = 'rgba(16,34,20,.42)'; ctx.fill();
    magnetIcon(ctx, cx, cy, s);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.62, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ff6a55';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.62, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(frac || 0, 0, 1));
    ctx.stroke();
    ctx.restore();
  }

  // Wooden toast banner with check. alpha 0..1.
  function toast(ctx, cx, y, str, u, alpha) {
    u = u || 1;
    var tw = textW(ctx, str, 27 * u) + 116 * u, th = 58 * u;
    ctx.save(); ctx.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    woodButton(ctx, cx - tw / 2, y, tw, th, str,
      { seed: 55, size: 27 * u, textDx: 24 * u, nails: false });
    checkIcon(ctx, cx - tw / 2 + 40 * u, y + th / 2, 34 * u);
    ctx.restore();
    return tw;
  }

  // Tutorial hint text with soft plate-less outline (reference style).
  function hintText(ctx, str, x, y, size, color) {
    text(ctx, str, x, y, size, color || '#fff', 'center', 'rgba(52,80,36,.82)');
  }

  function finger(ctx, x, y, s, press, t) {
    ctx.save(); ctx.translate(x, y + (press ? s * 0.05 : 0));
    if (press) {
      var pulse = 1 + Math.sin((t || 0) * 6) * 0.08;
      ctx.strokeStyle = 'rgba(232,58,46,.9)'; ctx.lineWidth = 5;
      circ(ctx, 0, -s * 0.52, s * 0.30 * pulse); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.4;
      circ(ctx, 0, -s * 0.52, s * 0.38 * pulse); ctx.stroke();
    }
    var g = ctx.createLinearGradient(-s * 0.3, 0, s * 0.3, 0);
    g.addColorStop(0, '#e2a06e'); g.addColorStop(0.45, '#f7c491'); g.addColorStop(1, '#dd9663');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(146,86,46,.8)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.27, s * 0.95); ctx.lineTo(-s * 0.27, -s * 0.26);
    ctx.quadraticCurveTo(-s * 0.27, -s * 0.64, 0, -s * 0.64);
    ctx.quadraticCurveTo(s * 0.27, -s * 0.64, s * 0.27, -s * 0.26);
    ctx.lineTo(s * 0.27, s * 0.95); ctx.closePath(); ctx.fill(); ctx.stroke();
    ell(ctx, 0, -s * 0.35, s * 0.165, s * 0.215);
    ctx.fillStyle = '#fdeadd'; ctx.fill();
    ctx.strokeStyle = 'rgba(198,146,114,.85)'; ctx.lineWidth = 2; ctx.stroke();
    ell(ctx, -s * 0.05, -s * 0.44, s * 0.06, s * 0.09, -0.3);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fill();
    ctx.strokeStyle = 'rgba(170,104,60,.55)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.18, s * 0.06); ctx.quadraticCurveTo(0, s * 0.12, s * 0.18, s * 0.06); ctx.stroke();
    ctx.restore();
  }

  // Dim + vignette behind panels.
  function dim(ctx, W, H, alpha) {
    ctx.save();
    ctx.fillStyle = 'rgba(10,30,20,' + (alpha == null ? 0.42 : alpha) + ')';
    ctx.fillRect(0, 0, W, H);
    var v = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, W * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,16,10,.42)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* ---------------- icons (detailed, painted) ----------------
     All icons: (ctx, cx, cy, s) where s ≈ bounding box size. */
  function iconShadow(ctx, cx, cy, s) {
    ell(ctx, cx, cy + s * 0.40, s * 0.34, s * 0.09);
    ctx.fillStyle = 'rgba(24,14,2,.35)'; ctx.fill();
  }

  function pauseIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    [-1, 1].forEach(function (dir) {
      var bx = dir * s * 0.17 - s * 0.085;
      rr(ctx, bx, -s * 0.27 + 3, s * 0.17, s * 0.54, s * 0.06);
      ctx.fillStyle = 'rgba(40,22,4,.55)'; ctx.fill();
      var g = ctx.createLinearGradient(bx, -s * 0.27, bx, s * 0.27);
      g.addColorStop(0, '#fffdf2'); g.addColorStop(0.55, '#f3e2bc'); g.addColorStop(1, '#d9ba84');
      rr(ctx, bx, -s * 0.27, s * 0.17, s * 0.54, s * 0.06);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(90,58,18,.7)'; ctx.lineWidth = Math.max(1.6, s * 0.03); ctx.stroke();
    });
    ctx.restore();
  }

  function gearShape(ctx, r, teeth, rot) {
    ctx.beginPath();
    for (var i = 0; i < teeth * 4; i++) {
      var a = rot + i / (teeth * 4) * TAU;
      var rad = (i % 4 === 1 || i % 4 === 2) ? r * 1.14 : r * 0.86;
      var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
  function oneGear(ctx, cx, cy, r, teeth, rot) {
    ctx.save(); ctx.translate(cx, cy);
    gearShape(ctx, r, teeth, rot + 0.04);
    ctx.save(); ctx.translate(0, r * 0.10); ctx.fillStyle = 'rgba(40,22,4,.5)'; ctx.fill(); ctx.restore();
    gearShape(ctx, r, teeth, rot);
    var g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.15);
    g.addColorStop(0, '#fff8e2'); g.addColorStop(0.55, '#ecd3a0'); g.addColorStop(1, '#c39c5a');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(96,62,20,.8)'; ctx.lineWidth = Math.max(1.8, r * 0.09); ctx.lineJoin = 'round'; ctx.stroke();
    circ(ctx, 0, 0, r * 0.44);
    var hg = ctx.createRadialGradient(-r * 0.14, -r * 0.16, r * 0.06, 0, 0, r * 0.44);
    hg.addColorStop(0, '#6b421a'); hg.addColorStop(1, '#3d2408');
    ctx.fillStyle = hg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,205,.55)'; ctx.lineWidth = Math.max(1.4, r * 0.06); ctx.stroke();
    ctx.restore();
  }
  // Two meshed gears, reference settings-button style.
  function gearIcon(ctx, cx, cy, s) {
    oneGear(ctx, cx - s * 0.19, cy - s * 0.15, s * 0.235, 8, 0.2);
    oneGear(ctx, cx + s * 0.17, cy + s * 0.16, s * 0.285, 9, 0.55);
  }

  function playIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(-s * 0.27, -s * 0.40 + 4);
    ctx.quadraticCurveTo(s * 0.30, -s * 0.13 + 4, s * 0.44, 4);
    ctx.quadraticCurveTo(s * 0.30, s * 0.13 + 4, -s * 0.27, s * 0.40 + 4);
    ctx.quadraticCurveTo(-s * 0.38, 4, -s * 0.27, -s * 0.40 + 4);
    ctx.closePath(); ctx.fillStyle = 'rgba(16,52,18,.55)'; ctx.fill();
    var g = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
    g.addColorStop(0, '#b6ff70'); g.addColorStop(0.5, '#57c93a'); g.addColorStop(1, '#1e8a30');
    ctx.beginPath();
    ctx.moveTo(-s * 0.27, -s * 0.40);
    ctx.quadraticCurveTo(s * 0.30, -s * 0.13, s * 0.44, 0);
    ctx.quadraticCurveTo(s * 0.30, s * 0.13, -s * 0.27, s * 0.40);
    ctx.quadraticCurveTo(-s * 0.38, 0, -s * 0.27, -s * 0.40);
    ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(14,80,26,.85)'; ctx.lineWidth = Math.max(2.4, s * 0.045); ctx.lineJoin = 'round'; ctx.stroke();
    ell(ctx, -s * 0.06, -s * 0.19, s * 0.20, s * 0.09, -0.42);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
    ctx.restore();
  }

  function restartIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(90,16,8,.55)'; ctx.lineWidth = s * 0.155;
    ctx.beginPath(); ctx.arc(0, s * 0.07, s * 0.305, -Math.PI * 0.18, Math.PI * 1.42); ctx.stroke();
    var g = ctx.createLinearGradient(0, -s * 0.45, 0, s * 0.45);
    g.addColorStop(0, '#ff7a5c'); g.addColorStop(0.55, '#e83a2e'); g.addColorStop(1, '#b81f14');
    ctx.strokeStyle = g; ctx.lineWidth = s * 0.145;
    ctx.beginPath(); ctx.arc(0, s * 0.04, s * 0.305, -Math.PI * 0.18, Math.PI * 1.42); ctx.stroke();
    // arrow head
    ctx.fillStyle = '#e83a2e'; ctx.strokeStyle = 'rgba(122,20,10,.8)';
    ctx.lineWidth = Math.max(2, s * 0.035); ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.305, -s * 0.46); ctx.lineTo(s * 0.56, -s * 0.10); ctx.lineTo(s * 0.13, -s * 0.13);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = s * 0.05;
    ctx.beginPath(); ctx.arc(0, s * 0.04, s * 0.305, Math.PI * 0.28, Math.PI * 1.02); ctx.stroke();
    ctx.restore();
  }

  function filmIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    iconShadow(ctx, 0, s * 0.06, s);
    ctx.rotate(-0.13);
    ell(ctx, 0, 0, s * 0.54, s * 0.44);
    var g = ctx.createLinearGradient(0, -s * 0.44, 0, s * 0.44);
    g.addColorStop(0, '#7db3e8'); g.addColorStop(0.55, '#3a6fc0'); g.addColorStop(1, '#24497f');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#1a3460'; ctx.lineWidth = Math.max(2.4, s * 0.04); ctx.stroke();
    ell(ctx, -s * 0.16, -s * 0.24, s * 0.26, s * 0.12, -0.4);
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
    ctx.rotate(0.09);
    rr(ctx, -s * 0.44, -s * 0.31, s * 0.88, s * 0.62, s * 0.07);
    var fg = ctx.createLinearGradient(0, -s * 0.31, 0, s * 0.31);
    fg.addColorStop(0, '#ffffff'); fg.addColorStop(1, '#d8e2ea');
    ctx.fillStyle = fg; ctx.fill();
    ctx.strokeStyle = '#222a33'; ctx.lineWidth = Math.max(2.4, s * 0.04); ctx.stroke();
    ctx.fillStyle = '#222a33';
    for (var i = 0; i < 5; i++) {
      var fx = -s * 0.38 + i * s * 0.19;
      rr(ctx, fx, -s * 0.28, s * 0.095, s * 0.115, 2); ctx.fill();
      rr(ctx, fx, s * 0.165, s * 0.095, s * 0.115, 2); ctx.fill();
    }
    circ(ctx, 0, 0, s * 0.185);
    var cg = ctx.createRadialGradient(-s * 0.05, -s * 0.06, s * 0.03, 0, 0, s * 0.185);
    cg.addColorStop(0, '#5a6a7a'); cg.addColorStop(1, '#222a33');
    ctx.fillStyle = cg; ctx.fill();
    circ(ctx, 0, 0, s * 0.075); ctx.fillStyle = '#eaf2f8'; ctx.fill();
    circ(ctx, -s * 0.05, -s * 0.07, s * 0.035); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill();
    ctx.restore();
  }

  function giftIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    iconShadow(ctx, 0, s * 0.08, s);
    // box
    rr(ctx, -s * 0.35, -s * 0.06, s * 0.70, s * 0.50, s * 0.05);
    var g = ctx.createLinearGradient(-s * 0.35, 0, s * 0.35, 0);
    g.addColorStop(0, '#f3e6c8'); g.addColorStop(0.5, '#fffaf0'); g.addColorStop(1, '#e8d5ae');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#a89060'; ctx.lineWidth = Math.max(2.2, s * 0.038); ctx.stroke();
    // lid
    rr(ctx, -s * 0.42, -s * 0.26, s * 0.84, s * 0.22, s * 0.05);
    var lg = ctx.createLinearGradient(0, -s * 0.26, 0, -s * 0.04);
    lg.addColorStop(0, '#fffdf6'); lg.addColorStop(1, '#efe0bc');
    ctx.fillStyle = lg; ctx.fill(); ctx.stroke();
    // ribbon
    var rg = ctx.createLinearGradient(-s * 0.08, 0, s * 0.08, 0);
    rg.addColorStop(0, '#b81f14'); rg.addColorStop(0.5, '#f04a3a'); rg.addColorStop(1, '#b81f14');
    ctx.fillStyle = rg;
    ctx.fillRect(-s * 0.075, -s * 0.26, s * 0.15, s * 0.70);
    ctx.strokeStyle = 'rgba(122,20,10,.6)'; ctx.lineWidth = Math.max(1.6, s * 0.026);
    ctx.strokeRect(-s * 0.075, -s * 0.26, s * 0.15, s * 0.70);
    // bow loops + knot
    [-1, 1].forEach(function (dir) {
      ctx.save(); ctx.translate(dir * s * 0.155, -s * 0.36); ctx.rotate(dir * 0.72);
      ell(ctx, 0, 0, s * 0.185, s * 0.10);
      var bg = ctx.createRadialGradient(-s * 0.05, -s * 0.04, s * 0.02, 0, 0, s * 0.19);
      bg.addColorStop(0, '#ff8a70'); bg.addColorStop(1, '#d92c1e');
      ctx.fillStyle = bg; ctx.fill();
      ctx.strokeStyle = '#9c180e'; ctx.lineWidth = Math.max(2, s * 0.034); ctx.stroke();
      ell(ctx, 0, 0, s * 0.09, s * 0.045);
      ctx.fillStyle = 'rgba(140,24,12,.55)'; ctx.fill();
      ctx.restore();
    });
    circ(ctx, 0, -s * 0.30, s * 0.085);
    ctx.fillStyle = '#e83a2e'; ctx.fill();
    ctx.strokeStyle = '#9c180e'; ctx.lineWidth = Math.max(2, s * 0.034); ctx.stroke();
    circ(ctx, -s * 0.03, -s * 0.335, s * 0.028); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
    ctx.restore();
  }

  function checkIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20,80,26,.55)'; ctx.lineWidth = s * 0.24;
    ctx.beginPath();
    ctx.moveTo(-s * 0.43, s * 0.05); ctx.lineTo(-s * 0.13, s * 0.38); ctx.lineTo(s * 0.47, -s * 0.33);
    ctx.stroke();
    var g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.42);
    g.addColorStop(0, '#8ce84f'); g.addColorStop(1, '#2a9e34');
    ctx.strokeStyle = g; ctx.lineWidth = s * 0.215;
    ctx.beginPath();
    ctx.moveTo(-s * 0.43, 0); ctx.lineTo(-s * 0.13, s * 0.33); ctx.lineTo(s * 0.47, -s * 0.38);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = s * 0.07;
    ctx.beginPath();
    ctx.moveTo(-s * 0.43, -s * 0.055); ctx.lineTo(-s * 0.13, s * 0.26); ctx.lineTo(s * 0.47, -s * 0.435);
    ctx.stroke();
    ctx.restore();
  }

  function magnetIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    circ(ctx, 0, s * 0.03, s * 0.51); ctx.fillStyle = 'rgba(24,36,48,.35)'; ctx.fill();
    circ(ctx, 0, 0, s * 0.51);
    var g = ctx.createRadialGradient(-s * 0.18, -s * 0.22, s * 0.08, 0, 0, s * 0.51);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#eef4f9'); g.addColorStop(1, '#c4d4e2');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#93a9bc'; ctx.lineWidth = Math.max(2.2, s * 0.038); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.lineWidth = s * 0.27;
    var rg = ctx.createLinearGradient(-s * 0.3, 0, s * 0.3, 0);
    rg.addColorStop(0, '#d92c1e'); rg.addColorStop(0.5, '#ff6a55'); rg.addColorStop(1, '#d92c1e');
    ctx.strokeStyle = rg;
    ctx.beginPath(); ctx.arc(0, s * 0.03, s * 0.275, Math.PI, TAU); ctx.stroke();
    var bg = ctx.createLinearGradient(0, 0, 0, s * 0.34);
    bg.addColorStop(0, '#3a7de0'); bg.addColorStop(1, '#1e4f9e');
    ctx.strokeStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-s * 0.275, s * 0.03); ctx.lineTo(-s * 0.275, s * 0.31);
    ctx.moveTo(s * 0.275, s * 0.03); ctx.lineTo(s * 0.275, s * 0.31);
    ctx.stroke();
    // pole caps
    [-1, 1].forEach(function (dir) {
      rr(ctx, dir * s * 0.275 - s * 0.14, s * 0.27, s * 0.28, s * 0.14, s * 0.03);
      var pg = ctx.createLinearGradient(0, s * 0.27, 0, s * 0.41);
      pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#c9d6e2');
      ctx.fillStyle = pg; ctx.fill();
      ctx.strokeStyle = '#93a9bc'; ctx.lineWidth = Math.max(1.8, s * 0.03); ctx.stroke();
    });
    ell(ctx, -s * 0.20, -s * 0.32, s * 0.20, s * 0.09, -0.5);
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fill();
    ctx.restore();
  }

  function homeIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    iconShadow(ctx, 0, s * 0.06, s);
    // walls
    rr(ctx, -s * 0.32, -s * 0.02, s * 0.64, s * 0.42, s * 0.04);
    var g = ctx.createLinearGradient(0, 0, 0, s * 0.42);
    g.addColorStop(0, '#f7e3bc'); g.addColorStop(1, '#dec08e');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#8a6224'; ctx.lineWidth = Math.max(2.2, s * 0.04); ctx.stroke();
    // roof (leaf thatch)
    ctx.beginPath();
    ctx.moveTo(-s * 0.46, -s * 0.04); ctx.quadraticCurveTo(0, -s * 0.52, s * 0.46, -s * 0.04);
    ctx.quadraticCurveTo(0, -s * 0.16, -s * 0.46, -s * 0.04); ctx.closePath();
    var rg = ctx.createLinearGradient(0, -s * 0.5, 0, 0);
    rg.addColorStop(0, '#69c93f'); rg.addColorStop(1, '#1e7a34');
    ctx.fillStyle = rg; ctx.fill();
    ctx.strokeStyle = 'rgba(16,80,28,.85)'; ctx.lineWidth = Math.max(2.2, s * 0.04); ctx.lineJoin = 'round'; ctx.stroke();
    // door + window
    rr(ctx, -s * 0.11, s * 0.10, s * 0.22, s * 0.30, s * 0.09);
    ctx.fillStyle = '#6b421a'; ctx.fill();
    circ(ctx, s * 0.055, s * 0.26, s * 0.028); ctx.fillStyle = '#ffd93b'; ctx.fill();
    circ(ctx, -s * 0.20, s * 0.14, s * 0.075);
    ctx.fillStyle = '#bfe8f2'; ctx.fill();
    ctx.strokeStyle = '#8a6224'; ctx.lineWidth = Math.max(1.8, s * 0.03); ctx.stroke();
    ctx.restore();
  }

  function infoIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    circ(ctx, 0, s * 0.04, s * 0.46); ctx.fillStyle = 'rgba(60,36,8,.4)'; ctx.fill();
    circ(ctx, 0, 0, s * 0.46);
    var g = ctx.createRadialGradient(-s * 0.15, -s * 0.18, s * 0.06, 0, 0, s * 0.46);
    g.addColorStop(0, '#fffdf2'); g.addColorStop(1, '#e8cf9e');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#a87f42'; ctx.lineWidth = Math.max(2, s * 0.045); ctx.stroke();
    text(ctx, 'i', 0, s * 0.03, s * 0.68, '#6d4a26', 'center');
    ctx.restore();
  }

  function starIcon(ctx, cx, cy, s, color) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.12);
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * TAU - Math.PI / 2, rad = i % 2 ? s * 0.22 : s * 0.48;
      var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -s * 0.48, 0, s * 0.48);
    g.addColorStop(0, color || '#ffe95e'); g.addColorStop(1, '#f0a81c');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(150,92,8,.85)'; ctx.lineWidth = Math.max(2, s * 0.04); ctx.lineJoin = 'round'; ctx.stroke();
    ell(ctx, -s * 0.10, -s * 0.20, s * 0.13, s * 0.07, -0.5);
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fill();
    ctx.restore();
  }

  function heartIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    iconShadow(ctx, 0, s * 0.05, s);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.42);
    ctx.bezierCurveTo(-s * 0.52, s * 0.08, -s * 0.44, -s * 0.38, -s * 0.20, -s * 0.38);
    ctx.bezierCurveTo(-s * 0.06, -s * 0.38, 0, -s * 0.26, 0, -s * 0.18);
    ctx.bezierCurveTo(0, -s * 0.26, s * 0.06, -s * 0.38, s * 0.20, -s * 0.38);
    ctx.bezierCurveTo(s * 0.44, -s * 0.38, s * 0.52, s * 0.08, 0, s * 0.42);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.44);
    g.addColorStop(0, '#ff8a9e'); g.addColorStop(0.55, '#f04a6a'); g.addColorStop(1, '#c21840');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(140,16,48,.85)'; ctx.lineWidth = Math.max(2.2, s * 0.04); ctx.lineJoin = 'round'; ctx.stroke();
    ell(ctx, -s * 0.20, -s * 0.18, s * 0.13, s * 0.08, -0.6);
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fill();
    ctx.restore();
  }

  // Sprout = Vine Fertilizer.
  function sproutIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    ell(ctx, 0, s * 0.40, s * 0.36, s * 0.10);
    ctx.fillStyle = '#6b421a'; ctx.fill();
    ell(ctx, 0, s * 0.37, s * 0.30, s * 0.075);
    ctx.fillStyle = '#8a5a26'; ctx.fill();
    ctx.strokeStyle = '#2a7a34'; ctx.lineWidth = s * 0.075; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, s * 0.38);
    ctx.quadraticCurveTo(s * 0.03, s * 0.05, 0, -s * 0.18); ctx.stroke();
    leaf(ctx, -s * 0.20, -s * 0.16, s * 0.52, -2.75);
    leaf(ctx, s * 0.20, -s * 0.26, s * 0.56, -0.35, true);
    sparkle(ctx, s * 0.30, -s * 0.40, s * 0.11, 0.4);
    ctx.restore();
  }

  function rocketIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(0.7);
    // flame
    ctx.beginPath();
    ctx.moveTo(-s * 0.13, s * 0.30);
    ctx.quadraticCurveTo(0, s * 0.62, s * 0.13, s * 0.30);
    ctx.quadraticCurveTo(0, s * 0.40, -s * 0.13, s * 0.30); ctx.closePath();
    var fg = ctx.createLinearGradient(0, s * 0.3, 0, s * 0.62);
    fg.addColorStop(0, '#ffe95e'); fg.addColorStop(0.6, '#ff8a1c'); fg.addColorStop(1, '#e83a2e');
    ctx.fillStyle = fg; ctx.fill();
    // fins
    [-1, 1].forEach(function (dir) {
      ctx.beginPath();
      ctx.moveTo(dir * s * 0.14, s * 0.08);
      ctx.quadraticCurveTo(dir * s * 0.36, s * 0.28, dir * s * 0.34, s * 0.42);
      ctx.lineTo(dir * s * 0.13, s * 0.34); ctx.closePath();
      ctx.fillStyle = '#e83a2e'; ctx.fill();
      ctx.strokeStyle = 'rgba(140,24,12,.8)'; ctx.lineWidth = Math.max(1.8, s * 0.03); ctx.stroke();
    });
    // body
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.50);
    ctx.quadraticCurveTo(s * 0.24, -s * 0.22, s * 0.20, s * 0.34);
    ctx.lineTo(-s * 0.20, s * 0.34);
    ctx.quadraticCurveTo(-s * 0.24, -s * 0.22, 0, -s * 0.50);
    ctx.closePath();
    var g = ctx.createLinearGradient(-s * 0.22, 0, s * 0.22, 0);
    g.addColorStop(0, '#c9d6e2'); g.addColorStop(0.45, '#ffffff'); g.addColorStop(1, '#aebfd0');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#5a6a7a'; ctx.lineWidth = Math.max(2, s * 0.035); ctx.lineJoin = 'round'; ctx.stroke();
    circ(ctx, 0, -s * 0.10, s * 0.115);
    var wg = ctx.createRadialGradient(-s * 0.04, -s * 0.14, s * 0.02, 0, -s * 0.10, s * 0.115);
    wg.addColorStop(0, '#d8f4ff'); wg.addColorStop(1, '#3a8ac0');
    ctx.fillStyle = wg; ctx.fill();
    ctx.strokeStyle = '#5a6a7a'; ctx.lineWidth = Math.max(1.8, s * 0.03); ctx.stroke();
    ctx.restore();
  }

  var ICONS = {
    pause: pauseIcon, gear: gearIcon, play: playIcon, restart: restartIcon,
    film: filmIcon, gift: giftIcon, check: checkIcon, magnet: magnetIcon,
    home: homeIcon, info: infoIcon, star: starIcon, heart: heartIcon,
    sprout: sproutIcon, rocket: rocketIcon,
    banana: function (ctx, cx, cy, s) { banana(ctx, cx, cy, s, 0.3); }
  };
  function icon(ctx, name, cx, cy, s) {
    var fn = ICONS[name];
    if (fn) fn(ctx, cx, cy, s);
  }
  // Wooden square button with a named icon centred.
  function iconButton(ctx, x, y, w, h, name, opts) {
    opts = opts || {};
    woodButton(ctx, x, y, w, h, null, {
      seed: opts.seed || 23, state: opts.state, nails: opts.nails,
      icon: function (c, cx, cy, s) { icon(c, name, cx, cy, s * (opts.iconScale || 0.92)); }
    });
  }

  var api = {
    FONT: FONT, rng: rng, hash: hash, clamp: clamp, lerp: lerp,
    rr: rr, ell: ell, circ: circ, text: text, textW: textW,
    carvedText: carvedText, wrapText: wrapText,
    setTextures: setTextures, loadTextures: loadTextures,
    banana: banana, leaf: leaf, grassStrip: grassStrip, sparkle: sparkle,
    plankPath: plankPath, woodSurface: woodSurface, nail: nail,
    woodButton: woodButton, iconButton: iconButton,
    parchmentPanel: parchmentPanel, parchment: parchmentPanel, panelInner: panelInner,
    logo: logo, logoWord: logoWord,
    bankPill: bankPill, buyButton: buyButton, levelPips: levelPips,
    progressBar: progressBar, card: card, sectionHeader: sectionHeader,
    shopBackdrop: shopBackdrop, newStamp: newStamp, missionRow: missionRow,
    slider: slider, toggle: toggle,
    hudPause: hudPause, hudStats: hudStats, magnetTimer: magnetTimer,
    toast: toast, hintText: hintText, finger: finger, dim: dim,
    icon: icon, icons: ICONS,
    pauseIcon: pauseIcon, gearIcon: gearIcon, playIcon: playIcon,
    restartIcon: restartIcon, filmIcon: filmIcon, giftIcon: giftIcon,
    checkIcon: checkIcon, magnetIcon: magnetIcon, homeIcon: homeIcon,
    infoIcon: infoIcon, starIcon: starIcon, heartIcon: heartIcon,
    sproutIcon: sproutIcon, rocketIcon: rocketIcon
  };
  window.MS.UIArt = api;
  return api;
})();
