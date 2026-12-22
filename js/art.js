'use strict';
/* MONKEY SWING v2 — all art drawn in code (original). Sprites pre-rendered offscreen. */
window.MS = window.MS || {};
window.MS.Art = (function () {
  const TAU = Math.PI * 2;
  function rng(seed) { let s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function hash(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rr(ctx, x, y, w, h, r) { w = Math.max(0, w); h = Math.max(0, h); r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  const FONT = '"Baloo 2","Comic Sans MS",system-ui,sans-serif';
  function text(ctx, str, x, y, size, fill, align, outline, weight) {
    ctx.save(); ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (outline) { ctx.lineJoin = 'round'; ctx.strokeStyle = outline; ctx.lineWidth = Math.max(3, size * 0.16); ctx.strokeText(str, x, y); }
    ctx.fillStyle = fill || '#fff'; ctx.fillText(str, x, y); ctx.restore();
  }
  function textW(ctx, str, size, weight) { ctx.save(); ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; const w = ctx.measureText(str).width; ctx.restore(); return w; }
  const sprites = {};
  function makeSprite(key, w, h, draw) {
    if (sprites[key]) return sprites[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h); sprites[key] = c; return c;
  }
  function puffSprite(variant, dark) {
    return makeSprite('puff' + variant + (dark ? 'd' : ''), 360, 300, (ctx, w, h) => {
      const R = rng(1000 + variant * 77 + (dark ? 5 : 0));
      const blobs = [];
      for (let i = 0; i < 26; i++) { const a = R() * TAU, d = Math.pow(R(), 0.6); blobs.push({ x: w / 2 + Math.cos(a) * d * w * 0.36, y: h / 2 + Math.sin(a) * d * h * 0.34, r: 34 + R() * 52 }); }
      blobs.sort((a, b) => a.y - b.y);
      for (const b of blobs) {
        const t = clamp((b.y - 20) / (h - 40), 0, 1);
        const base = dark ? [38 + 30 * (1 - t), 92 + 40 * (1 - t), 34] : [86 + 90 * (1 - t), 168 + 62 * (1 - t), 40 + 26 * (1 - t)];
        ctx.fillStyle = 'rgb(' + (base[0] | 0) + ',' + (base[1] | 0) + ',' + (base[2] | 0) + ')';
        ctx.beginPath();
        const spikes = 14;
        for (let i = 0; i <= spikes; i++) { const a = i / spikes * TAU, rad = b.r * (i % 2 ? 0.82 : 1.05) * (0.92 + hash(variant * 99 + i * 7 + b.x) * 0.16); const px = b.x + Math.cos(a) * rad, py = b.y + Math.sin(a) * rad * 0.86; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
        ctx.closePath(); ctx.fill();
        for (let i = 0; i < 16; i++) {
          const a = R() * TAU, d = R() * b.r * 0.85, lx = b.x + Math.cos(a) * d, ly = b.y + Math.sin(a) * d * 0.85;
          const lt = clamp(ly / h, 0, 1);
          ctx.fillStyle = dark ? 'rgba(' + (70 + 60 * (1 - lt) | 0) + ',' + (140 + 60 * (1 - lt) | 0) + ',60,.55)' : 'rgba(' + (190 + 50 * (1 - lt) | 0) + ',' + (240 - 30 * lt | 0) + ',90,.5)';
          ctx.save(); ctx.translate(lx, ly); ctx.rotate(R() * TAU); ell(ctx, 0, 0, 7 + R() * 8, 3.5 + R() * 3); ctx.fill(); ctx.restore();
        }
      }
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,190,.28)'); g.addColorStop(0.45, 'rgba(255,255,190,0)'); g.addColorStop(1, 'rgba(0,40,10,.30)');
      ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over';
    });
  }
  function cloudSprite(variant) {
    return makeSprite('cloud' + variant, 480, 260, (ctx, w, h) => {
      const R = rng(500 + variant * 31);
      for (let i = 0; i < 22; i++) {
        const x = 60 + R() * (w - 120), y = h * 0.62 - Math.sin((x / w) * Math.PI) * h * 0.30 + (R() - 0.5) * 40, r = 38 + R() * 62;
        const g = ctx.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
        g.addColorStop(0, 'rgba(255,252,240,.98)'); g.addColorStop(0.55, 'rgba(255,238,196,.92)'); g.addColorStop(1, 'rgba(250,214,150,0)');
        ctx.fillStyle = g; circ(ctx, x, y, r); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-atop';
      const g2 = ctx.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, 'rgba(255,255,255,.25)'); g2.addColorStop(1, 'rgba(238,190,120,.35)');
      ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over';
    });
  }
  function rockSprite(variant) {
    return makeSprite('rock' + variant, 340, 240, (ctx, w, h) => {
      const R = rng(900 + variant * 13);
      const pts = []; const n = 9;
      for (let i = 0; i < n; i++) { const a = i / n * TAU; pts.push([w / 2 + Math.cos(a) * w * 0.46 * (0.85 + R() * 0.25), h * 0.55 + Math.sin(a) * h * 0.42 * (0.8 + R() * 0.3)]); }
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, w * 0.4, h); g.addColorStop(0, '#e8eef2'); g.addColorStop(0.4, '#aebac2'); g.addColorStop(0.75, '#6d7a84'); g.addColorStop(1, '#47525c');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(40,50,60,.55)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.save(); ctx.clip();
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.20)' : 'rgba(30,45,60,.18)';
        ctx.beginPath(); const x = R() * w, y = R() * h; ctx.moveTo(x, y); ctx.lineTo(x + 60 + R() * 110, y + 10 + R() * 30); ctx.lineTo(x + 30 + R() * 60, y + 60 + R() * 70); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(50,65,78,.5)'; ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); let x = R() * w, y = R() * h * 0.5; ctx.moveTo(x, y); for (let j = 0; j < 3; j++) { x += (R() - 0.5) * 70; y += 26 + R() * 30; ctx.lineTo(x, y); } ctx.stroke(); }
      const g2 = ctx.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, 'rgba(255,255,255,.35)'); g2.addColorStop(0.5, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(10,25,35,.35)');
      ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h); ctx.restore();
    });
  }
  function grassSprite(variant) {
    return makeSprite('grass' + variant, 300, 170, (ctx, w, h) => {
      const R = rng(300 + variant * 41);
      for (let i = 0; i < 90; i++) {
        const x = R() * w, bh = 40 + R() * 115, bend = (R() - 0.5) * 46, wd = 4 + R() * 6;
        const t = R(); ctx.fillStyle = 'rgb(' + (26 + t * 60 | 0) + ',' + (110 + t * 95 | 0) + ',' + (34 + t * 30 | 0) + ')';
        ctx.beginPath(); ctx.moveTo(x - wd / 2, h); ctx.quadraticCurveTo(x - wd / 2 + bend * 0.4, h - bh * 0.6, x + bend, h - bh); ctx.quadraticCurveTo(x + wd / 2 + bend * 0.4, h - bh * 0.6, x + wd / 2, h); ctx.closePath(); ctx.fill();
      }
      for (let i = 0; i < 8; i++) {
        const x = R() * w, y = h - 12 - R() * 26, s = 26 + R() * 34, a = -Math.PI / 2 + (R() - 0.5) * 1.5;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        const g = ctx.createLinearGradient(0, 0, s, 0); g.addColorStop(0, '#2e7d32'); g.addColorStop(1, '#7ed957');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.5, -s * 0.34, s, 0); ctx.quadraticCurveTo(s * 0.5, s * 0.34, 0, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(220,255,190,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(s - 3, 0); ctx.stroke(); ctx.restore();
      }
    });
  }
  function bananaSprite() {
    return makeSprite('banana', 72, 72, (ctx) => {
      ctx.translate(36, 36); ctx.rotate(-0.5);
      const g = ctx.createLinearGradient(-20, -24, 22, 26); g.addColorStop(0, '#fff3a0'); g.addColorStop(0.45, '#ffd93b'); g.addColorStop(1, '#f0a81c');
      ctx.fillStyle = g; ctx.strokeStyle = '#8a5a10'; ctx.lineWidth = 3.4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-6, -26); ctx.quadraticCurveTo(-16, 6, 8, 24); ctx.quadraticCurveTo(20, 30, 26, 24); ctx.quadraticCurveTo(2, 12, 4, -22); ctx.quadraticCurveTo(4, -30, -6, -26); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(190,120,20,.75)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-4, -18); ctx.quadraticCurveTo(-8, 4, 12, 20); ctx.stroke();
      ctx.fillStyle = '#6d8f2a'; ctx.beginPath(); ctx.moveTo(-8, -26); ctx.quadraticCurveTo(-4, -34, 4, -32); ctx.quadraticCurveTo(4, -26, 0, -23); ctx.closePath(); ctx.fill();
    });
  }
  function drawBanana(ctx, x, y, s, rot, glow) {
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    if (glow) { const g = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 1.7); g.addColorStop(0, 'rgba(255,240,150,.85)'); g.addColorStop(1, 'rgba(255,220,80,0)'); ctx.fillStyle = g; circ(ctx, 0, 0, s * 1.7); ctx.fill(); }
    ctx.drawImage(bananaSprite(), -s / 2, -s / 2, s, s); ctx.restore();
  }
  function star(ctx, x, y, r, rot, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = color || '#ffe95e';
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, rad = i % 2 ? r * 0.45 : r; const px = Math.cos(a) * rad, py = Math.sin(a) * rad; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function sparkle(ctx, x, y, r, rot, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = color || 'rgba(255,255,230,.95)';
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0); ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r); ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0); ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r); ctx.fill(); ctx.restore();
  }
  function jaggedPath(ctx, x, y, w, h, seed, amp) {
    const R = rng(seed || 7); amp = amp || 5; const pts = [];
    const step = 38, inset = Math.min(10, w * 0.04);
    pts.push([x + inset, y + (R() - 0.5) * amp]);
    for (let px = x + step; px < x + w - inset; px += step) pts.push([px, y + (R() - 0.5) * amp * 2]);
    pts.push([x + w - inset, y + (R() - 0.5) * amp]);
    for (let py = y + step; py < y + h - inset; py += step) pts.push([x + w + (R() - 0.5) * amp * 2, py]);
    pts.push([x + w - inset, y + h + (R() - 0.5) * amp]);
    for (let px = x + w - step; px > x + inset; px -= step) pts.push([px, y + h + (R() - 0.5) * amp * 2]);
    pts.push([x + inset, y + h + (R() - 0.5) * amp]);
    for (let py = y + h - step; py > y + inset; py -= step) pts.push([x + (R() - 0.5) * amp * 2, py]);
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
  }
  function woodFill(ctx, x, y, w, h, seed) {
    const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#8a5a2e'); g.addColorStop(0.5, '#6f421c'); g.addColorStop(1, '#54300f');
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    const R = rng(seed || 3);
    ctx.strokeStyle = 'rgba(46,24,6,.55)'; ctx.lineWidth = 3;
    const planks = Math.max(2, Math.round(h / 44));
    for (let i = 1; i < planks; i++) { const py = y + h * i / planks; ctx.beginPath(); ctx.moveTo(x - 6, py); for (let px = x; px <= x + w; px += 60) ctx.lineTo(px, py + Math.sin(px * 0.02 + i) * 3); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,205,140,.20)'; ctx.lineWidth = 2;
    for (let i = 0; i < Math.round(w * h / 9000); i++) { const gx = x + R() * w, gy = y + R() * h, gl = 26 + R() * 70; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + gl / 2, gy + (R() - 0.5) * 8, gx + gl, gy + (R() - 0.5) * 6); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(40,20,4,.35)';
    for (let i = 0; i < Math.round(w / 130); i++) { const kx = x + R() * w, ky = y + R() * h; ell(ctx, kx, ky, 7 + R() * 6, 4 + R() * 3); ctx.stroke(); }
    const hl = ctx.createLinearGradient(x, y, x, y + h); hl.addColorStop(0, 'rgba(255,230,180,.22)'); hl.addColorStop(0.25, 'rgba(255,230,180,0)'); hl.addColorStop(1, 'rgba(0,0,0,.28)');
    ctx.fillStyle = hl; ctx.fillRect(x - 10, y - 10, w + 20, h + 20);
    ctx.restore();
  }
  function woodButton(ctx, x, y, w, h, label, opts) {
    opts = opts || {}; const seed = opts.seed || 11;
    ctx.save();
    if (opts.press) ctx.translate(0, 3);
    ctx.shadowColor = 'rgba(20,30,10,.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
    jaggedPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
    woodFill(ctx, x, y, w, h, seed + 1);
    ctx.shadowColor = 'transparent';
    jaggedPath(ctx, x, y, w, h, seed, Math.min(5, h * 0.055));
    ctx.strokeStyle = 'rgba(255,246,220,.9)'; ctx.lineWidth = 3; ctx.stroke();
    jaggedPath(ctx, x + 4, y + 4, w - 8, h - 8, seed + 2, 5);
    ctx.strokeStyle = 'rgba(40,20,4,.6)'; ctx.lineWidth = 3; ctx.stroke();
    if (opts.leaf) {
      ctx.save(); ctx.translate(x + w * 0.30, y + h * 0.52); ctx.rotate(-0.5);
      const g = ctx.createLinearGradient(-h * 0.3, 0, h * 0.3, 0); g.addColorStop(0, '#2f9e44'); g.addColorStop(1, '#8ce84f');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-h * 0.32, 0); ctx.quadraticCurveTo(0, -h * 0.34, h * 0.34, 0); ctx.quadraticCurveTo(0, h * 0.34, -h * 0.32, 0); ctx.fill(); ctx.restore();
    }
    if (label) {
      const lines = label.split('\n');
      const size = opts.size || Math.min(h * (lines.length > 1 ? 0.34 : 0.46), w / (Math.max.apply(null, lines.map(l => l.length)) * 0.62));
      lines.forEach((ln, i) => text(ctx, ln, x + w / 2 + (opts.textDx || 0), y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.04, size, opts.color || '#fff8e8', 'center', 'rgba(60,32,8,.85)'));
    }
    if (opts.icon) opts.icon(ctx, x + w / 2, y + h / 2, Math.min(w, h));
    ctx.restore();
  }
  function parchment(ctx, x, y, w, h, seed, grassTop) {
    seed = seed || 21;
    ctx.save();
    ctx.shadowColor = 'rgba(10,25,15,.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    jaggedPath(ctx, x, y, w, h, seed, 12); woodFill(ctx, x, y, w, h, seed + 3);
    ctx.shadowColor = 'transparent';
    jaggedPath(ctx, x, y, w, h, seed, 12); ctx.strokeStyle = 'rgba(255,246,220,.85)'; ctx.lineWidth = 3; ctx.stroke();
    const R = rng(seed + 9); ctx.fillStyle = 'rgba(60,34,12,.5)';
    for (let i = 0; i < Math.round((w + h) / 46); i++) {
      const side = i % 4; let bx, by;
      if (side === 0) { bx = x + R() * w; by = y + R() * 26; } else if (side === 1) { bx = x + R() * w; by = y + h - R() * 26; }
      else if (side === 2) { bx = x + R() * 26; by = y + R() * h; } else { bx = x + w - R() * 26; by = y + R() * h; }
      ell(ctx, bx, by, 12 + R() * 16, 7 + R() * 8, R() * TAU); ctx.fill();
    }
    const inset = Math.max(26, Math.min(46, h * 0.075));
    jaggedPath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, seed + 5, 9);
    const g = ctx.createRadialGradient(x + w / 2, y + h * 0.42, 60, x + w / 2, y + h / 2, w * 0.72);
    g.addColorStop(0, '#f7e3bc'); g.addColorStop(0.7, '#f0d5a4'); g.addColorStop(1, '#e2bd82');
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    const R2 = rng(seed + 13); ctx.fillStyle = 'rgba(180,135,70,.16)';
    for (let i = 0; i < 260; i++) { circ(ctx, x + R2() * w, y + R2() * h, 1 + R2() * 2.4); ctx.fill(); }
    ctx.restore();
    jaggedPath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, seed + 5, 9);
    ctx.strokeStyle = 'rgba(120,78,34,.55)'; ctx.lineWidth = 3; ctx.stroke();
    if (grassTop !== false) {
      const gs = grassSprite(seed % 3);
      for (let gx = x + 6; gx < x + w - 60; gx += 118) ctx.drawImage(gs, gx, y - 44, 150, 85);
      for (const cx of [x + 34, x + w - 34]) for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.translate(cx, y + 16); ctx.rotate((cx < x + w / 2 ? -1 : 1) * (0.5 + i * 0.34));
        const lg = ctx.createLinearGradient(0, 0, 74, 0); lg.addColorStop(0, '#1e6b2e'); lg.addColorStop(1, '#69c93f');
        ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(38, -15, 76, 0); ctx.quadraticCurveTo(38, 15, 0, 0); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
    return inset;
  }
  function bankPill(ctx, x, y, w, h, amount, plus) {
    ctx.save();
    ctx.shadowColor = 'rgba(20,30,10,.4)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    rr(ctx, x, y, w, h, h / 2);
    const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#e9d3a8'); g.addColorStop(1, '#c8a468');
    ctx.fillStyle = g; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#7a5526'; ctx.lineWidth = 3.5; ctx.stroke();
    circ(ctx, x + h * 0.52, y + h / 2, h * 0.46);
    const g2 = ctx.createRadialGradient(x + h * 0.4, y + h * 0.32, 4, x + h * 0.52, y + h / 2, h * 0.5);
    g2.addColorStop(0, '#a9743a'); g2.addColorStop(1, '#6f421c'); ctx.fillStyle = g2; ctx.fill(); ctx.strokeStyle = '#54300f'; ctx.lineWidth = 3; ctx.stroke();
    drawBanana(ctx, x + h * 0.52, y + h / 2, h * 0.86, 0.35);
    text(ctx, String(amount), x + w / 2 + h * 0.18, y + h / 2 + 1, h * 0.52, '#fff8e8', 'center', 'rgba(90,55,15,.8)');
    if (plus) {
      const px = x + w - h * 0.08, py = y + h / 2;
      rr(ctx, px - h * 0.34, py - h * 0.34, h * 0.68, h * 0.68, 9);
      const pg = ctx.createLinearGradient(px, py - h * 0.34, px, py + h * 0.34); pg.addColorStop(0, '#7ee83f'); pg.addColorStop(1, '#2fae3f');
      ctx.fillStyle = pg; ctx.fill(); ctx.strokeStyle = '#eaffea'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = h * 0.13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px - h * 0.18, py); ctx.lineTo(px + h * 0.18, py); ctx.moveTo(px, py - h * 0.18); ctx.lineTo(px, py + h * 0.18); ctx.stroke();
    }
    ctx.restore();
  }
  function gearIcon(ctx, cx, cy, s, color) {
    ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = color || '#f3e2bc';
    for (const pair of [[-s * 0.17, -s * 0.13, s * 0.21, 8], [s * 0.16, s * 0.14, s * 0.25, 9]]) {
      const dx = pair[0], dy = pair[1], r = pair[2], teeth = pair[3];
      ctx.save(); ctx.translate(dx, dy);
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) { const a = i / (teeth * 2) * TAU, rad = i % 2 ? r * 0.82 : r * 1.12; const px = Math.cos(a) * rad, py = Math.sin(a) * rad; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.closePath(); ctx.fill();
      circ(ctx, 0, 0, r * 0.42); ctx.fillStyle = '#54300f'; ctx.fill(); ctx.fillStyle = color || '#f3e2bc';
      ctx.restore();
    }
    ctx.restore();
  }
  function playTri(ctx, cx, cy, s, color) {
    ctx.save(); ctx.translate(cx, cy);
    const g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.4); g.addColorStop(0, color || '#8df04a'); g.addColorStop(1, '#25a83e');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(15,80,30,.8)'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.26, -s * 0.38); ctx.quadraticCurveTo(s * 0.34, -s * 0.1, s * 0.40, 0); ctx.quadraticCurveTo(s * 0.34, s * 0.1, -s * 0.26, s * 0.38); ctx.quadraticCurveTo(-s * 0.36, 0, -s * 0.26, -s * 0.38); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ell(ctx, -s * 0.05, -s * 0.17, s * 0.2, s * 0.09, -0.4); ctx.fill();
    ctx.restore();
  }
  function restartIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = '#e83a2e'; ctx.lineWidth = s * 0.14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.30, -Math.PI * 0.15, Math.PI * 1.45); ctx.stroke();
    ctx.fillStyle = '#e83a2e';
    ctx.beginPath(); ctx.moveTo(s * 0.30, -s * 0.42); ctx.lineTo(s * 0.52, -s * 0.08); ctx.lineTo(s * 0.14, -s * 0.10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = s * 0.05;
    ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.30, Math.PI * 0.25, Math.PI * 1.05); ctx.stroke();
    ctx.restore();
  }
  function filmIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.14);
    ell(ctx, 0, 0, s * 0.52, s * 0.42); const g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.4); g.addColorStop(0, '#5b8fd6'); g.addColorStop(1, '#2c4f8f');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#1d3560'; ctx.lineWidth = 3; ctx.stroke();
    ctx.rotate(0.1); rr(ctx, -s * 0.42, -s * 0.30, s * 0.84, s * 0.60, 6); ctx.fillStyle = '#f4f6f8'; ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#222';
    for (let i = 0; i < 5; i++) { const fx = -s * 0.36 + i * s * 0.18; rr(ctx, fx, -s * 0.27, s * 0.09, s * 0.11, 2); ctx.fill(); rr(ctx, fx, s * 0.16, s * 0.09, s * 0.11, 2); ctx.fill(); }
    circ(ctx, 0, 0, s * 0.17); ctx.fillStyle = '#39424e'; ctx.fill(); circ(ctx, 0, 0, s * 0.07); ctx.fillStyle = '#dfe7ee'; ctx.fill();
    ctx.restore();
  }
  function giftIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    rr(ctx, -s * 0.34, -s * 0.08, s * 0.68, s * 0.48, 5); ctx.fillStyle = '#fdf6e3'; ctx.fill(); ctx.strokeStyle = '#b8a888'; ctx.lineWidth = 3; ctx.stroke();
    rr(ctx, -s * 0.40, -s * 0.24, s * 0.80, s * 0.20, 5); ctx.fillStyle = '#fffdf4'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e83a2e'; ctx.fillRect(-s * 0.07, -s * 0.24, s * 0.14, s * 0.64);
    for (const dir of [-1, 1]) { ctx.save(); ctx.translate(dir * s * 0.14, -s * 0.34); ctx.rotate(dir * 0.7); ell(ctx, 0, 0, s * 0.17, s * 0.09); ctx.fillStyle = '#f04a3a'; ctx.fill(); ctx.strokeStyle = '#b81f14'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
    ctx.restore();
  }
  function magnetIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy);
    circ(ctx, 0, 0, s * 0.5); ctx.fillStyle = '#f2f6fa'; ctx.fill(); ctx.strokeStyle = '#b9c6d2'; ctx.lineWidth = 3; ctx.stroke();
    ctx.lineWidth = s * 0.26; ctx.lineCap = 'butt';
    ctx.strokeStyle = '#e83a2e'; ctx.beginPath(); ctx.arc(0, s * 0.02, s * 0.27, Math.PI, TAU); ctx.stroke();
    ctx.strokeStyle = '#2c6fd6'; ctx.beginPath(); ctx.moveTo(-s * 0.27, s * 0.02); ctx.lineTo(-s * 0.27, s * 0.30); ctx.moveTo(s * 0.27, s * 0.02); ctx.lineTo(s * 0.27, s * 0.30); ctx.stroke();
    ctx.fillStyle = '#e8eef4'; ctx.fillRect(-s * 0.40, s * 0.26, s * 0.26, s * 0.13); ctx.fillRect(s * 0.14, s * 0.26, s * 0.26, s * 0.13);
    ctx.restore();
  }
  function checkIcon(ctx, cx, cy, s) {
    ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = '#37b93f'; ctx.lineWidth = s * 0.22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.42, s * 0.02); ctx.lineTo(-s * 0.12, s * 0.34); ctx.lineTo(s * 0.46, -s * 0.36); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = s * 0.07;
    ctx.beginPath(); ctx.moveTo(-s * 0.42, -s * 0.04); ctx.lineTo(-s * 0.12, s * 0.27); ctx.lineTo(s * 0.46, -s * 0.42); ctx.stroke();
    ctx.restore();
  }
  function finger(ctx, x, y, s, press) {
    ctx.save(); ctx.translate(x, y + (press ? s * 0.06 : 0));
    if (press) { ctx.strokeStyle = 'rgba(232,58,46,.9)'; ctx.lineWidth = 5; circ(ctx, 0, -s * 0.52, s * 0.30 + Math.sin(Date.now() / 160) * 3); ctx.stroke(); }
    const g = ctx.createLinearGradient(-s * 0.3, 0, s * 0.3, 0); g.addColorStop(0, '#e8a878'); g.addColorStop(0.5, '#f7c491'); g.addColorStop(1, '#e09a68');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(150,90,50,.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-s * 0.27, s * 0.9); ctx.lineTo(-s * 0.27, -s * 0.28); ctx.quadraticCurveTo(-s * 0.27, -s * 0.62, 0, -s * 0.62); ctx.quadraticCurveTo(s * 0.27, -s * 0.62, s * 0.27, -s * 0.28); ctx.lineTo(s * 0.27, s * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ell(ctx, 0, -s * 0.34, s * 0.165, s * 0.21); ctx.fillStyle = '#fdeadd'; ctx.fill(); ctx.strokeStyle = 'rgba(200,150,120,.8)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
  function logo(ctx, cx, cy, scale) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale);
    const lines = [{ word: 'MONKEY', y: -58, size: 92, arc: 0.30 }, { word: 'SWING', y: 34, size: 104, arc: 0.34 }];
    for (const L of lines) {
      const widths = []; let total = 0;
      ctx.font = '800 ' + L.size + 'px ' + FONT;
      for (const ch of L.word) { const w = ctx.measureText(ch).width * 0.92; widths.push(w); total += w; }
      let x = -total / 2;
      for (let i = 0; i < L.word.length; i++) {
        const t = L.word.length === 1 ? 0 : (i / (L.word.length - 1) - 0.5);
        const ly = L.y + Math.abs(t) * Math.abs(t) * 64 * L.arc * 2.2 - 8;
        ctx.save(); ctx.translate(x + widths[i] / 2, ly); ctx.rotate(t * L.arc * 1.55);
        ctx.font = '800 ' + L.size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        for (let d = 9; d >= 1; d--) { ctx.fillStyle = d > 5 ? '#4a2405' : '#6d3608'; ctx.fillText(L.word[i], 0, d * 1.15); }
        ctx.strokeStyle = '#4a2405'; ctx.lineWidth = L.size * 0.17; ctx.strokeText(L.word[i], 0, 0);
        const g = ctx.createLinearGradient(0, -L.size * 0.55, 0, L.size * 0.55);
        g.addColorStop(0, '#fff7ae'); g.addColorStop(0.35, '#ffd93b'); g.addColorStop(0.72, '#ff9d1c'); g.addColorStop(1, '#f06414');
        ctx.fillStyle = g; ctx.fillText(L.word[i], 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.save(); ctx.beginPath(); ctx.rect(-widths[i], -L.size * 0.58, widths[i] * 2, L.size * 0.34); ctx.clip(); ctx.fillText(L.word[i], 0, -2); ctx.restore();
        ctx.restore();
        x += widths[i];
      }
    }
    ctx.save(); ctx.translate(118, -122); ctx.rotate(0.5);
    const lg = ctx.createLinearGradient(0, 0, 52, 0); lg.addColorStop(0, '#2f9e44'); lg.addColorStop(1, '#a5e84f');
    ctx.fillStyle = lg; ctx.strokeStyle = '#1e5c2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(26, -20, 54, -4); ctx.quadraticCurveTo(28, 14, 0, 0); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.restore();
  }
  function hairPath(ctx, s, girl) {
    const g = ctx.createLinearGradient(-s, -s, s, s * 0.4);
    g.addColorStop(0, girl ? '#ffb61c' : '#ff9d1c'); g.addColorStop(0.55, '#ffc21c'); g.addColorStop(1, '#f07814');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(140,70,5,.55)'; ctx.lineWidth = s * 0.045; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.62, s * 0.55);
    ctx.quadraticCurveTo(-s * 0.95, -s * 0.25, -s * 0.55, -s * 0.78);
    ctx.quadraticCurveTo(-s * 0.48, -s * 1.34, -s * 0.08, -s * 1.12);
    ctx.quadraticCurveTo(s * 0.14, -s * 1.52, s * 0.44, -s * 1.06);
    ctx.quadraticCurveTo(s * 1.00, -s * 1.22, s * 1.34, -s * 0.70);
    ctx.quadraticCurveTo(s * 0.82, -s * 0.62, s * 0.70, -s * 0.40);
    ctx.quadraticCurveTo(s * 1.02, -s * 0.30, s * 0.92, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.60, -s * 0.12, s * 0.52, s * 0.18);
    ctx.quadraticCurveTo(s * 0.30, s * 0.62, -s * 0.10, s * 0.72);
    ctx.quadraticCurveTo(-s * 0.48, s * 0.80, -s * 0.62, s * 0.55);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,170,.75)'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.35, -s * 0.72); ctx.quadraticCurveTo(s * 0.25, -s * 0.95, s * 0.95, -s * 0.78); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.38); ctx.quadraticCurveTo(s * 0.1, -s * 0.62, s * 0.62, -s * 0.48); ctx.stroke();
  }
  function ear(ctx, x, y, s, flip) {
    ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
    ell(ctx, 0, 0, s * 0.34, s * 0.40); ctx.fillStyle = '#f2c79b'; ctx.fill(); ctx.strokeStyle = 'rgba(140,85,40,.6)'; ctx.lineWidth = s * 0.04; ctx.stroke();
    ell(ctx, s * 0.03, 0, s * 0.20, s * 0.26); ctx.fillStyle = '#f6b8a0'; ctx.fill();
    ell(ctx, s * 0.05, s * 0.02, s * 0.11, s * 0.16); ctx.fillStyle = '#e8907c'; ctx.fill();
    ctx.restore();
  }
  function monkey(ctx, x, y, s, pose, opts) {
    opts = opts || {}; const girl = !!opts.girl; const outfit = opts.outfit || 'none';
    ctx.save(); ctx.translate(x, y); if (opts.rot) ctx.rotate(opts.rot); if (opts.flip) ctx.scale(-1, 1);
    const skin = '#f7d9b0', skinD = '#eebd8d';
    const suit = outfit === 'ninja' ? '#2b3040' : outfit === 'hawaiian' ? '#ff7a59' : '#ffc21c';
    const suitD = outfit === 'ninja' ? '#171b26' : outfit === 'hawaiian' ? '#e04f38' : '#f09a14';
    if (pose === 'front' || pose === 'sit') {
      ctx.strokeStyle = '#f09a14'; ctx.lineWidth = s * 0.13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.3, s * 1.15); ctx.quadraticCurveTo(-s * 1.05, s * 1.25, -s * 0.95, s * 0.72); ctx.stroke();
      const bg = ctx.createLinearGradient(0, s * 0.55, 0, s * 1.55);
      if (girl) { bg.addColorStop(0, '#ffb3c8'); bg.addColorStop(1, '#f77fa5'); } else { bg.addColorStop(0, suit); bg.addColorStop(1, suitD); }
      ctx.fillStyle = bg; ctx.strokeStyle = 'rgba(120,60,10,.5)'; ctx.lineWidth = s * 0.04;
      ctx.beginPath(); ctx.moveTo(-s * 0.42, s * 0.62); ctx.quadraticCurveTo(-s * 0.58, s * 1.25, -s * 0.40, s * 1.52);
      ctx.lineTo(s * 0.40, s * 1.52); ctx.quadraticCurveTo(s * 0.58, s * 1.25, s * 0.42, s * 0.62);
      ctx.quadraticCurveTo(0, s * 0.45, -s * 0.42, s * 0.62); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (outfit === 'hawaiian' && !girl) { ctx.fillStyle = 'rgba(255,255,255,.85)'; for (const fp of [[-0.2, 0.95], [0.18, 1.15], [-0.05, 1.35]]) { for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; ell(ctx, s * fp[0] + Math.cos(a) * s * 0.07, s * fp[1] + Math.sin(a) * s * 0.07, s * 0.055, s * 0.055); ctx.fill(); } } }
      ctx.fillStyle = skinD;
      ell(ctx, -s * 0.30, s * 1.58, s * 0.20, s * 0.11); ctx.fill(); ell(ctx, s * 0.30, s * 1.58, s * 0.20, s * 0.11); ctx.fill();
      ctx.strokeStyle = girl ? '#f5a623' : suitD; ctx.lineWidth = s * 0.21; ctx.lineCap = 'round';
      if (opts.armUp) {
        ctx.beginPath(); ctx.moveTo(s * 0.40, s * 0.78); ctx.quadraticCurveTo(s * 0.98, s * 0.30, s * 1.04, -s * 0.52); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.40, s * 0.78); ctx.quadraticCurveTo(-s * 0.72, s * 1.15, -s * 0.55, s * 1.45); ctx.stroke();
      } else if (opts.holdBananas) {
        ctx.beginPath(); ctx.moveTo(-s * 0.40, s * 0.78); ctx.quadraticCurveTo(-s * 0.55, s * 1.25, -s * 0.12, s * 1.32); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * 0.40, s * 0.78); ctx.quadraticCurveTo(s * 0.55, s * 1.25, s * 0.14, s * 1.32); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(-s * 0.40, s * 0.78); ctx.quadraticCurveTo(-s * 0.74, s * 1.12, -s * 0.62, s * 1.42); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * 0.40, s * 0.78); ctx.quadraticCurveTo(s * 0.74, s * 1.12, s * 0.62, s * 1.42); ctx.stroke();
      }
      ctx.fillStyle = skin;
      if (opts.armUp) { circ(ctx, s * 1.04, -s * 0.58, s * 0.18); ctx.fill(); circ(ctx, -s * 0.55, s * 1.48, s * 0.14); ctx.fill(); }
      else if (opts.holdBananas) { circ(ctx, -s * 0.10, s * 1.34, s * 0.14); ctx.fill(); circ(ctx, s * 0.14, s * 1.34, s * 0.14); ctx.fill(); }
      else { circ(ctx, -s * 0.62, s * 1.46, s * 0.14); ctx.fill(); circ(ctx, s * 0.62, s * 1.46, s * 0.14); ctx.fill(); }
    } else {
      const ph = opts.phase || 0, air = opts.air;
      ctx.strokeStyle = '#f09a14'; ctx.lineWidth = s * 0.14; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.25, s * 0.62); ctx.quadraticCurveTo(-s * 0.95, s * 0.75 + Math.sin(ph) * s * 0.12, -s * 0.88, s * 0.18 + Math.sin(ph) * s * 0.1); ctx.stroke();
      ctx.strokeStyle = suitD; ctx.lineWidth = s * 0.20;
      const kick = air ? Math.sin(ph * 1.6) * 0.5 : Math.sin(ph) * 0.35;
      ctx.beginPath(); ctx.moveTo(-s * 0.08, s * 0.78); ctx.quadraticCurveTo(-s * 0.30, s * 1.08, -s * 0.18 + kick * s * 0.3, s * 1.30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.16, s * 0.78); ctx.quadraticCurveTo(s * 0.34, s * 1.05, s * 0.42 - kick * s * 0.3, s * 1.28); ctx.stroke();
      ctx.fillStyle = skinD; circ(ctx, -s * 0.18 + kick * s * 0.3, s * 1.32, s * 0.11); ctx.fill(); circ(ctx, s * 0.42 - kick * s * 0.3, s * 1.30, s * 0.11); ctx.fill();
      const bg = ctx.createLinearGradient(0, s * 0.1, 0, s * 1.0); bg.addColorStop(0, suit); bg.addColorStop(1, suitD);
      ctx.fillStyle = bg; ctx.strokeStyle = 'rgba(120,60,10,.5)'; ctx.lineWidth = s * 0.04;
      ell(ctx, 0, s * 0.55, s * 0.40, s * 0.50, -0.15); ctx.fill(); ctx.stroke();
      ell(ctx, s * 0.10, s * 0.66, s * 0.26, s * 0.34, -0.15); ctx.fillStyle = 'rgba(255,244,214,.9)'; ctx.fill();
      if (outfit === 'hawaiian') { ctx.fillStyle = 'rgba(255,255,255,.9)'; for (const fp of [[-0.12, 0.42], [0.16, 0.72]]) { for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; ell(ctx, s * fp[0] + Math.cos(a) * s * 0.06, s * fp[1] + Math.sin(a) * s * 0.06, s * 0.05, s * 0.05); ctx.fill(); } } }
      ctx.strokeStyle = suitD; ctx.lineWidth = s * 0.19;
      if (opts.grip) {
        ctx.beginPath(); ctx.moveTo(s * 0.22, s * 0.30); ctx.quadraticCurveTo(s * 0.34, -s * 0.35, s * 0.10, -s * 0.95); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.15, s * 0.35); ctx.quadraticCurveTo(-s * 0.55, s * 0.55, -s * 0.62, s * 0.95); ctx.stroke();
        ctx.fillStyle = skin; circ(ctx, s * 0.10, -s * 0.98, s * 0.13); ctx.fill(); circ(ctx, -s * 0.62, s * 0.98, s * 0.11); ctx.fill();
      } else if (opts.dive) {
        ctx.beginPath(); ctx.moveTo(s * 0.2, s * 0.3); ctx.quadraticCurveTo(-s * 0.3, s * 0.15, -s * 0.75, -s * 0.05); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.4); ctx.quadraticCurveTo(-s * 0.5, s * 0.35, -s * 0.85, s * 0.25); ctx.stroke();
        ctx.fillStyle = skin; circ(ctx, -s * 0.78, -s * 0.05, s * 0.11); ctx.fill();
      } else {
        const wv = Math.sin(ph * 2.2) * s * 0.14;
        ctx.beginPath(); ctx.moveTo(s * 0.22, s * 0.30); ctx.quadraticCurveTo(s * 0.72, s * 0.18 + wv, s * 0.95, s * 0.42 + wv); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.15, s * 0.35); ctx.quadraticCurveTo(-s * 0.62, s * 0.30 - wv, -s * 0.85, s * 0.58 - wv); ctx.stroke();
        ctx.fillStyle = skin; circ(ctx, s * 0.97, s * 0.44 + wv, s * 0.11); ctx.fill(); circ(ctx, -s * 0.87, s * 0.60 - wv, s * 0.11); ctx.fill();
      }
      if (opts.wingsuit) {
        ctx.fillStyle = 'rgba(232,58,46,.88)'; ctx.strokeStyle = 'rgba(140,20,10,.7)'; ctx.lineWidth = s * 0.035;
        ctx.beginPath(); ctx.moveTo(s * 0.2, s * 0.32); ctx.quadraticCurveTo(s * 0.95, s * 0.30, s * 0.98, s * 0.55); ctx.quadraticCurveTo(s * 0.45, s * 0.85, s * 0.1, s * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    hairPath(ctx, s, girl);
    if (pose !== 'front' && pose !== 'sit') ear(ctx, -s * 0.42, -s * 0.02, s * 0.92);
    else { ear(ctx, -s * 0.66, s * 0.02, s); ear(ctx, s * 0.66, s * 0.02, s, true); }
    const fg = ctx.createRadialGradient(s * 0.12, -s * 0.25, s * 0.1, 0, 0, s * 0.85);
    fg.addColorStop(0, '#fff0d8'); fg.addColorStop(0.7, skin); fg.addColorStop(1, skinD);
    ctx.fillStyle = fg; ctx.strokeStyle = 'rgba(140,85,40,.45)'; ctx.lineWidth = s * 0.035;
    ell(ctx, s * 0.06, -s * 0.02, s * 0.56, s * 0.62); ctx.fill(); ctx.stroke();
    ell(ctx, s * 0.16, s * 0.30, s * 0.42, s * 0.32); ctx.fillStyle = '#fbe3c2'; ctx.fill(); ctx.strokeStyle = 'rgba(140,85,40,.35)'; ctx.stroke();
    ctx.strokeStyle = '#b87a4a'; ctx.lineWidth = s * 0.045; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s * 0.10, s * 0.13); ctx.quadraticCurveTo(s * 0.20, s * 0.20, s * 0.30, s * 0.13); ctx.stroke();
    const grin = opts.grin == null ? 0.85 : opts.grin;
    if (grin > 0.05) {
      ctx.save(); ctx.beginPath();
      ctx.moveTo(-s * 0.16, s * 0.34); ctx.quadraticCurveTo(s * 0.20, s * (0.34 + 0.34 * grin), s * 0.52, s * 0.30);
      ctx.quadraticCurveTo(s * 0.22, s * (0.30 + 0.10 * grin), -s * 0.16, s * 0.34); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = 'rgba(120,60,30,.65)'; ctx.lineWidth = s * 0.035; ctx.stroke(); ctx.clip();
      ctx.strokeStyle = 'rgba(180,160,140,.8)'; ctx.lineWidth = s * 0.025;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(s * (-0.02 + i * 0.15), s * 0.30); ctx.lineTo(s * (0.0 + i * 0.15), s * 0.62); ctx.stroke(); }
      ctx.restore();
    } else { ctx.strokeStyle = '#a86a3a'; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.arc(s * 0.18, s * 0.34, s * 0.16, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
    const blink = opts.blink;
    ctx.fillStyle = '#2b1a10';
    const eyePos = (pose === 'front' || pose === 'sit') ? [[-s * 0.20, -s * 0.16], [s * 0.30, -s * 0.16]] : [[s * 0.28, -s * 0.18]];
    for (const ep of eyePos) {
      const ex = ep[0], ey = ep[1];
      if (blink) { ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.moveTo(ex - s * 0.09, ey); ctx.quadraticCurveTo(ex, ey + s * 0.06, ex + s * 0.09, ey); ctx.stroke(); }
      else {
        ell(ctx, ex, ey, s * 0.085, s * (girl ? 0.15 : 0.13)); ctx.fill();
        circ(ctx, ex + s * 0.03, ey - s * 0.05, s * 0.032); ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = '#2b1a10';
        if (girl) { ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = s * 0.035; for (let l = -1; l <= 1; l++) { ctx.beginPath(); ctx.moveTo(ex + l * s * 0.07, ey - s * 0.13); ctx.lineTo(ex + l * s * 0.10, ey - s * 0.20); ctx.stroke(); } }
      }
    }
    ctx.strokeStyle = '#8a4d14'; ctx.lineWidth = s * 0.055;
    for (const ep of eyePos) { const ex = ep[0], ey = ep[1]; ctx.beginPath(); ctx.moveTo(ex - s * 0.11, ey - s * 0.26); ctx.quadraticCurveTo(ex, ey - s * 0.33, ex + s * 0.11, ey - s * 0.26); ctx.stroke(); }
    ell(ctx, -s * 0.34, s * 0.22, s * 0.13, s * 0.08); ctx.fillStyle = 'rgba(255,140,120,.35)'; ctx.fill();
    if (girl) {
      ctx.save(); ctx.translate(s * 0.42, -s * 0.62);
      ctx.fillStyle = '#ff9ec4'; ctx.strokeStyle = '#e56a9a'; ctx.lineWidth = s * 0.03;
      for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; ell(ctx, Math.cos(a) * s * 0.11, Math.sin(a) * s * 0.11, s * 0.10, s * 0.10); ctx.fill(); ctx.stroke(); }
      circ(ctx, 0, 0, s * 0.07); ctx.fillStyle = '#ffd93b'; ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#f2b81c'; ctx.lineWidth = s * 0.05;
      circ(ctx, s * 0.68, s * 0.34, s * 0.17); ctx.stroke();
      if (pose === 'front' || pose === 'sit') { circ(ctx, -s * 0.68, s * 0.34, s * 0.15); ctx.stroke(); }
    } else {
      const wave = Math.sin((opts.phase || 0) * 3 + (opts.scarfWave || 0)) * s * 0.10;
      ctx.fillStyle = '#12a5a0'; ctx.strokeStyle = '#0a6e6a'; ctx.lineWidth = s * 0.035;
      ctx.beginPath(); ctx.moveTo(-s * 0.38, s * 0.52); ctx.quadraticCurveTo(0, s * 0.72, s * 0.40, s * 0.52);
      ctx.quadraticCurveTo(s * 0.30, s * 0.82, 0, s * 0.88); ctx.quadraticCurveTo(-s * 0.30, s * 0.82, -s * 0.38, s * 0.52); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-s * 0.30, s * 0.72); ctx.quadraticCurveTo(-s * 0.66, s * 0.76 + wave, -s * 0.86, s * 0.58 + wave);
      ctx.quadraticCurveTo(-s * 0.72, s * 1.02 + wave, -s * 0.22, s * 0.92); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = s * 0.04;
      ctx.beginPath(); ctx.moveTo(-s * 0.30, s * 0.64); ctx.quadraticCurveTo(0, s * 0.80, s * 0.32, s * 0.64); ctx.stroke();
      ctx.save(); ctx.translate(-s * 0.08, -s * 1.12); ctx.rotate(-0.35 + Math.sin((opts.phase || 0) * 2) * 0.08);
      ctx.strokeStyle = '#2f9e44'; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.moveTo(0, s * 0.12); ctx.quadraticCurveTo(0, 0, s * 0.02, -s * 0.10); ctx.stroke();
      for (const dir of [-1, 1]) { ctx.save(); ctx.translate(s * 0.02, -s * 0.10); ctx.rotate(dir * 0.75); const lg = ctx.createLinearGradient(0, 0, s * 0.34, 0); lg.addColorStop(0, '#2f9e44'); lg.addColorStop(1, '#a5e84f'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.17, -s * 0.11, s * 0.36, 0); ctx.quadraticCurveTo(s * 0.17, s * 0.11, 0, 0); ctx.fill(); ctx.restore(); }
      ctx.restore();
    }
    if (outfit === 'sunglasses' && !girl) {
      ctx.fillStyle = '#1c2430'; ctx.strokeStyle = '#0c1118'; ctx.lineWidth = s * 0.04;
      const shades = (pose === 'front' || pose === 'sit') ? [-s * 0.20, s * 0.30] : [s * 0.28];
      for (const ex of shades) { rr(ctx, ex - s * 0.17, -s * 0.32, s * 0.34, s * 0.26, s * 0.08); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ell(ctx, ex - s * 0.05, -s * 0.24, s * 0.09, s * 0.045, -0.5); ctx.fill(); ctx.fillStyle = '#1c2430'; }
      ctx.strokeStyle = '#0c1118'; ctx.lineWidth = s * 0.06; ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.26); ctx.lineTo(s * 0.55, -s * 0.26); ctx.stroke();
    }
    if (outfit === 'mohawk' && !girl) {
      ctx.fillStyle = '#e83a6e'; ctx.strokeStyle = '#a81c48'; ctx.lineWidth = s * 0.035; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.72);
      for (let i = 0; i < 6; i++) { const px = -s * 0.45 + i * s * 0.19; ctx.lineTo(px + s * 0.09, -s * (1.42 - Math.abs(i - 2.5) * 0.10)); ctx.lineTo(px + s * 0.19, -s * 0.78); }
      ctx.quadraticCurveTo(0, -s * 0.55, -s * 0.45, -s * 0.72); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (outfit === 'ninja' && !girl) {
      ctx.fillStyle = '#2b3040'; ctx.beginPath(); ctx.ellipse(s * 0.06, -s * 0.42, s * 0.58, s * 0.42, 0, Math.PI, TAU); ctx.fill();
      ctx.fillStyle = '#e83a2e'; ctx.fillRect(-s * 0.52, -s * 0.50, s * 1.16, s * 0.17);
      ctx.strokeStyle = '#b81f14'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
      const wv = Math.sin((opts.phase || 0) * 4) * s * 0.08;
      ctx.beginPath(); ctx.moveTo(-s * 0.52, -s * 0.42); ctx.quadraticCurveTo(-s * 0.95, -s * 0.30 + wv, -s * 1.05, -s * 0.02 + wv); ctx.stroke();
      circ(ctx, s * 0.06, -s * 0.415, s * 0.075); ctx.fillStyle = '#fff'; ctx.fill();
    }
    ctx.restore();
  }
  function trunk(ctx, x, topY, bottomY, wdt, seed, spiral) {
    const hgt = bottomY - topY; if (hgt <= 0) return;
    ctx.save();
    const g = ctx.createLinearGradient(x - wdt / 2, 0, x + wdt / 2, 0);
    g.addColorStop(0, '#4a2c12'); g.addColorStop(0.35, '#7a4a22'); g.addColorStop(0.62, '#96602e'); g.addColorStop(1, '#3d240e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - wdt * 0.42, topY);
    ctx.quadraticCurveTo(x - wdt * 0.55, topY + hgt * 0.5, x - wdt * 0.72, bottomY);
    ctx.lineTo(x + wdt * 0.72, bottomY);
    ctx.quadraticCurveTo(x + wdt * 0.55, topY + hgt * 0.5, x + wdt * 0.42, topY);
    ctx.closePath(); ctx.fill();
    ctx.save(); ctx.clip();
    const R = rng(seed || 5);
    ctx.strokeStyle = 'rgba(40,20,6,.5)'; ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) { const lx = x - wdt * 0.4 + R() * wdt * 0.8; ctx.beginPath(); ctx.moveTo(lx, topY); ctx.bezierCurveTo(lx + (R() - 0.5) * 22, topY + hgt * 0.33, lx + (R() - 0.5) * 22, topY + hgt * 0.66, lx + (R() - 0.5) * 16, bottomY); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,205,140,.22)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 5; i++) { const lx = x - wdt * 0.3 + R() * wdt * 0.6; ctx.beginPath(); ctx.moveTo(lx, topY + R() * hgt * 0.4); ctx.lineTo(lx + (R() - 0.5) * 14, topY + hgt * (0.5 + R() * 0.5)); ctx.stroke(); }
    if (spiral) {
      ctx.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? '#57c93a' : '#2e7d32'; ctx.lineWidth = pass ? wdt * 0.13 : wdt * 0.19;
        ctx.beginPath();
        const turns = hgt / (wdt * 2.6);
        for (let t = 0; t <= 1.001; t += 0.02) {
          const yy = topY + t * hgt, xx = x + Math.sin(t * turns * TAU + (seed || 0)) * wdt * 0.46;
          t === 0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }
      for (let i = 0; i < Math.round(hgt / 130); i++) {
        const t = hash(seed * 3 + i * 17), yy = topY + t * hgt, xx = x + Math.sin(t * (hgt / (wdt * 2.6)) * TAU + (seed || 0)) * wdt * 0.46;
        ctx.save(); ctx.translate(xx, yy); ctx.rotate(hash(i * 7 + seed) * TAU);
        ctx.fillStyle = '#69c93f'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(13, -8, 27, 0); ctx.quadraticCurveTo(13, 8, 0, 0); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore(); ctx.restore();
  }
  function pegAnchor(ctx, x, y, s, leafBalls, t) {
    ctx.save(); ctx.translate(x, y);
    if (leafBalls) {
      ctx.drawImage(puffSprite(1), -s * 1.55, -s * 0.72, s * 1.5, s * 1.25);
      ctx.drawImage(puffSprite(2), s * 0.08, -s * 0.72, s * 1.5, s * 1.25);
    }
    ctx.rotate(-0.04);
    const g = ctx.createLinearGradient(0, -s * 0.22, 0, s * 0.22); g.addColorStop(0, '#8a5a2e'); g.addColorStop(0.5, '#6f421c'); g.addColorStop(1, '#4a2c12');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(40,20,6,.7)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.95, -s * 0.10); ctx.lineTo(-s * 0.78, -s * 0.24); ctx.lineTo(-s * 0.55, -s * 0.13);
    ctx.lineTo(s * 0.55, -s * 0.16); ctx.lineTo(s * 0.85, -s * 0.30); ctx.lineTo(s * 0.98, -s * 0.06);
    ctx.lineTo(s * 0.80, s * 0.10); ctx.lineTo(s * 0.55, s * 0.16); ctx.lineTo(-s * 0.55, s * 0.18);
    ctx.lineTo(-s * 0.85, s * 0.26); ctx.lineTo(-s * 0.98, s * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,205,140,.35)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-s * 0.8, -s * 0.02); ctx.quadraticCurveTo(0, s * 0.06, s * 0.8, -s * 0.04); ctx.stroke();
    ctx.strokeStyle = '#c9e88a'; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * s * 0.13, -s * 0.20); ctx.lineTo(i * s * 0.13 + s * 0.04, s * 0.20); ctx.stroke(); }
    ctx.strokeStyle = '#8fbf4a'; ctx.lineWidth = s * 0.045;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * s * 0.13 + s * 0.03, -s * 0.20); ctx.lineTo(i * s * 0.13 + s * 0.07, s * 0.20); ctx.stroke(); }
    ctx.save(); ctx.translate(s * 0.78, s * 0.02);
    ctx.fillStyle = '#3f9d43';
    for (const a of [-0.7, 0.15, 0.9]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.2, -s * 0.1, s * 0.38, 0); ctx.quadraticCurveTo(s * 0.2, s * 0.1, 0, 0); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#7ec8f7'; ctx.strokeStyle = '#3a7fc4'; ctx.lineWidth = 2;
    for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; ell(ctx, Math.cos(a) * s * 0.13, Math.sin(a) * s * 0.13, s * 0.11, s * 0.11); ctx.fill(); ctx.stroke(); }
    circ(ctx, 0, 0, s * 0.08); ctx.fillStyle = '#fff3a0'; ctx.fill();
    ctx.restore();
    const tw = 0.6 + 0.4 * Math.sin((t || 0) * 4 + x * 0.01);
    sparkle(ctx, -s * 1.05, -s * 0.28, s * 0.30 * tw, (t || 0) * 1.5, 'rgba(255,190,90,.95)');
    ctx.restore();
  }
  function vine(ctx, ax, ay, ex, ey, sag, t) {
    const mx = (ax + ex) / 2 + (sag || 0), my = (ay + ey) / 2 + Math.abs(ex - ax) * 0.04;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a9a1e'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    const g = ctx.createLinearGradient(ax, ay, ex, ey); g.addColorStop(0, '#a8e83a'); g.addColorStop(0.35, '#e8c81c'); g.addColorStop(1, '#f09a14');
    ctx.strokeStyle = g; ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,220,.65)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(ax - 1.5, ay); ctx.quadraticCurveTo(mx - 1.5, my, ex - 1.5, ey); ctx.stroke();
    const len = Math.hypot(ex - ax, ey - ay), n = Math.floor(len / 95);
    for (let i = 1; i <= n; i++) {
      const u = i / (n + 1), ix = (1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * ex, iy = (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * ey;
      ctx.save(); ctx.translate(ix, iy); ctx.rotate((i % 2 ? 0.8 : -0.8) + Math.sin((t || 0) * 2 + i) * 0.15);
      ctx.fillStyle = '#69c93f'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(10, -6, 21, 0); ctx.quadraticCurveTo(10, 6, 0, 0); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  function spikyPlant(ctx, x, y, s, t) {
    ctx.save(); ctx.translate(x, y);
    const R = rng(42);
    for (let layer = 0; layer < 3; layer++) {
      const n = 13 - layer * 3, rad = s * (1 - layer * 0.26);
      for (let i = 0; i < n; i++) {
        const a = Math.PI + (i / (n - 1)) * Math.PI + (R() - 0.5) * 0.14;
        const sway = Math.sin((t || 0) * 2 + i) * 0.03;
        ctx.save(); ctx.rotate(a + Math.PI / 2 + sway);
        const g = ctx.createLinearGradient(0, 0, 0, -rad); g.addColorStop(0, '#1e5c2a'); g.addColorStop(0.7, '#3f9d43'); g.addColorStop(1, '#a5e84f');
        ctx.fillStyle = g; ctx.strokeStyle = 'rgba(15,60,25,.6)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-s * 0.13, 0); ctx.quadraticCurveTo(-s * 0.05, -rad * 0.6, 0, -rad); ctx.quadraticCurveTo(s * 0.05, -rad * 0.6, s * 0.13, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    ell(ctx, 0, -s * 0.10, s * 0.42, s * 0.30); ctx.fillStyle = '#2e7d32'; ctx.fill();
    for (let i = 0; i < 9; i++) { const a = R() * TAU, d = R() * s * 0.3; circ(ctx, Math.cos(a) * d, -s * 0.12 + Math.sin(a) * d * 0.6, s * 0.055); ctx.fillStyle = '#d8f7b0'; ctx.fill(); }
    ctx.restore();
  }
  function rainbow(ctx, cx, cy, r, alpha) {
    ctx.save(); ctx.globalAlpha = alpha == null ? 0.9 : alpha; ctx.lineCap = 'butt';
    const cols = ['#f43a2e', '#ff8a1c', '#ffd93b', '#57c93a', '#2ca8e8', '#5b5bd6', '#a83ad6'];
    cols.forEach((c, i) => { ctx.strokeStyle = c; ctx.lineWidth = r * 0.045; ctx.beginPath(); ctx.arc(cx, cy, r - i * r * 0.047, Math.PI, TAU); ctx.stroke(); });
    ctx.restore();
  }
  return {
    rng, hash, lerp, clamp, rr, ell, circ, text, textW, FONT,
    puffSprite, cloudSprite, rockSprite, grassSprite, drawBanana, star, sparkle,
    woodButton, parchment, bankPill, gearIcon, playTri, restartIcon, filmIcon, giftIcon, magnetIcon, checkIcon, finger,
    logo, monkey, trunk, pegAnchor, vine, spikyPlant, rainbow, jaggedPath, woodFill
  };
})();
