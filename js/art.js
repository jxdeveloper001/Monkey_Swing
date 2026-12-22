'use strict';
/* MONKEY SWING v3 art: AI painterly assets (embedded) + rigged character + UI kit. Keeps v2 A.* API. */
window.MS = window.MS || {};
window.MS.Art = (function () {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const FONT = '"Baloo 2","Comic Sans MS",system-ui,sans-serif';
  function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), rot || 0, 0, TAU); }
  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, TAU); }
  function text(ctx, str, x, y, size, fill, align, outline) {
    if (window.UIArt) return UIArt.text(ctx, str, x, y, size, fill, align, outline);
    ctx.save(); ctx.font = '800 ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = Math.max(3, size * .17); ctx.strokeText(str, x, y); }
    ctx.fillStyle = fill || '#fff'; ctx.fillText(str, x, y); ctx.restore();
  }
  function textW(ctx, str, size) { ctx.save(); ctx.font = '800 ' + size + 'px ' + FONT; const w = ctx.measureText(str).width; ctx.restore(); return w; }

  const images = {}; let loaded = 0, total = 0, loadDone = false, progress = 0;
  function loadAssets(onProgress) {
    const src = window.MS.Assets || {}; const names = Object.keys(src); total = names.length;
    if (!total) { loadDone = true; progress = 1; onProgress && onProgress(1); return; }
    names.forEach(n => {
      const im = new Image();
      im.onload = im.onerror = () => {
        loaded++; progress = loaded / total; onProgress && onProgress(progress);
        if (loaded >= total) { loadDone = true; if (window.UIArt && images['plank-sign']) UIArt.setTextures({ plank: images['plank-sign'], panel: images['parchment-panel'] }); }
      };
      im.src = src[n]; images[n] = im;
    });
  }
  const img = n => { const i = images[n]; return (i && i.complete && i.naturalWidth) ? i : null; };
  const spriteCache = new Map();
  function scaledSprite(n, w, h) {
    const i = img(n); if (!i) return null;
    const cw = Math.max(8, Math.round(w / 24) * 24), ch = Math.max(8, Math.round(h / 24) * 24);
    const key = n + '|' + cw + 'x' + ch;
    let c = spriteCache.get(key);
    if (!c) {
      if (spriteCache.size > 140) spriteCache.clear();
      c = document.createElement('canvas'); c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(i, 0, 0, cw, ch);
      spriteCache.set(key, c);
    }
    return c;
  }
  function drawImg(ctx, n, x, y, w, h, flip, alpha) {
    const i = scaledSprite(n, w, h); if (!i) return false;
    ctx.save(); if (alpha != null) ctx.globalAlpha = alpha;
    if (flip) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(i, 0, 0, w, h); }
    else ctx.drawImage(i, x, y, w, h);
    ctx.restore(); return true;
  }
  function tileX(ctx, n, offset, y, w, h, overlap, alpha, flipAlt, viewW) {
    if (!img(n)) return;
    const step = w * (1 - (overlap || 0));
    let start = -(((offset % step) + step) % step) - step;
    let k = Math.floor(offset / step);
    for (let x = start; x < (viewW || 1600) + w; x += step, k++) drawImg(ctx, n, x, y, w, h, flipAlt && (k % 2 === 0), alpha);
  }
  let _blank = null; function blank() { if (!_blank) { _blank = document.createElement('canvas'); _blank.width = _blank.height = 4; } return _blank; }
  const puffNames = ['canopy-1', 'canopy-2', 'canopy-3', 'bush-dark'];
  const puffSprite = i => img(puffNames[Math.abs(i) % 4]) || blank();
  const grassSprite = i => img(['grass-1', 'grass-2', 'grass-3'][Math.abs(i) % 3]) || blank();
  const rockSprite = i => img(i % 2 ? 'rock-2' : 'rock-1') || blank();
  const cloudSprite = i => img(i % 2 ? 'cloud-2' : 'cloud-1') || blank();

  function trunk(ctx, x, top, bottom, w, seed) {
    const name = (Math.abs(seed | 0) % 2) ? 'trunk-2' : 'trunk-1';
    const h = bottom - top, dw = Math.max(w * 2.1, h * 0.185);
    if (!drawImg(ctx, name, x - dw / 2, top, dw, h, hash(seed) < .5)) { ctx.fillStyle = '#6b4423'; ctx.fillRect(x - w / 2, top, w, h); }
  }
  function vine(ctx, x1, y1, x2, y2, sway, time) {
    const mx = (x1 + x2) / 2 + (sway || 0), my = (y1 + y2) / 2 + Math.abs(x2 - x1) * 0.05, N = 22;
    const px = t => (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
    const py = t => (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
    ctx.save(); ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N;
      ctx.strokeStyle = pass === 0 ? '#7d5f14' : (i % 2 ? '#c5a324' : '#dcbc3e');
      ctx.lineWidth = (pass === 0 ? 13 : 9) * (1 - t0 * 0.42);
      ctx.beginPath(); ctx.moveTo(px(t0), py(t0)); ctx.lineTo(px(t1), py(t1)); ctx.stroke();
    }
    for (let i = 3; i < N; i += 5) {
      const t = i / N;
      ctx.save(); ctx.translate(px(t), py(t)); ctx.rotate(Math.sin((time || 0) * 2 + i) * .3 + (i % 2 ? .8 : -.8));
      ctx.fillStyle = '#57b02e'; ell(ctx, 9, 0, 11, 5, .4); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  function pegAnchor(ctx, x, y, s, leaf, time) {
    // canopy cluster behind anchor so it is embedded, never floating
    const cw = s * 4.9;
    drawImg(ctx, puffNames[Math.abs(Math.round(x)) % 3], x - cw / 2, y - cw * 0.58, cw, cw * 0.72, hash(x) < .5, 0.94);
    if (leaf) { const w = s * 3.4; drawImg(ctx, 'leafball-anchor', x - w / 2, y - w * 0.45, w, w); }
    else { const w = s * 4.0; drawImg(ctx, 'branch-peg', x - w / 2, y - w * 0.35, w, w * 0.45); }
    sparkle(ctx, x + s * .9, y - s * .4, 10, (time || 0) * 1.6, 'rgba(255,246,180,.95)');
  }
  function drawBanana(ctx, x, y, size, rot, glow) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    if (glow) { const g = ctx.createRadialGradient(0, 0, 4, 0, 0, size * .95); g.addColorStop(0, 'rgba(255,240,150,.85)'); g.addColorStop(1, 'rgba(255,220,80,0)'); ctx.fillStyle = g; circ(ctx, 0, 0, size * .95); ctx.fill(); }
    const i = img('banana');
    if (i) ctx.drawImage(i, -size / 2, -size / 2, size, size * 0.83);
    else if (window.UIArt) UIArt.banana(ctx, 0, 0, size, 0);
    ctx.restore();
  }
  function bananaBunch(ctx, x, y, size, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    const i = img('banana-bunch'); if (i) ctx.drawImage(i, -size / 2, -size / 2, size, size * .83);
    ctx.restore();
  }
  function spikyPlant(ctx, x, y, s, time) {
    const w = s * 2.2; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin((time || 0) * 1.8 + x * .01) * .03);
    drawImg(ctx, 'spiky-plant', -w / 2, -w * .82, w, w * .82); ctx.restore();
  }
  function rainbow(ctx, x, y, r, alpha) { drawImg(ctx, 'rainbow', x - r, y - r * 1.08, r * 2, r * 1.08, false, alpha); }
  function sparkle(ctx, x, y, r, t, color) { if (window.UIArt) UIArt.sparkle(ctx, x, y, r, t, color); }
  function star(ctx, x, y, r, rot, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = color || '#ffd93b';
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, rad = i % 2 ? r * .45 : r; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function monkey(ctx, x, y, s, pose, opts) {
    opts = opts || {}; if (!window.MonkeyChar) return;
    const height = s * 2.85;
    let p = opts.pose || 'idle';
    if (!opts.pose) {
      if (opts.dive) p = 'dive'; else if (opts.grip) p = 'swing';
      else if (opts.armUp) p = 'hang'; else if (opts.holdBananas) p = 'collect';
      else if (opts.air) p = 'fly'; else if (pose === 'side') p = 'run';
    }
    const o = { x, y: y + height * 0.05, scale: height, pose: p, angle: opts.rot || 0,
      ropeAngle: opts.ropeAngle, swingPhase: opts.phase || 0,
      velocity: opts.velocity || { x: 0, y: 0 }, time: opts.time != null ? opts.time : performance.now() / 1000,
      outfit: opts.outfit || 'none', flip: !!opts.flip,
      expression: opts.expression || (opts.grin != null && opts.grin < .3 ? 'focus' : undefined) };
    if (opts.girl && MonkeyChar.drawGirl) MonkeyChar.drawGirl(ctx, o); else MonkeyChar.draw(ctx, o);
  }
  function heroImage(ctx, name, cx, bottomY, height, flip) {
    const i = img(name); if (!i) return false;
    const w = height * i.naturalWidth / i.naturalHeight;
    drawImg(ctx, name, cx - w / 2, bottomY - height, w, height, flip); return true;
  }
  const U = () => window.UIArt;
  function woodButton(ctx, x, y, w, h, label, opts) {
    opts = opts || {}; if (!U()) return;
    if (opts.icon) { U().woodButton(ctx, x, y, w, h, null, opts); opts.icon(ctx, x + w / 2, y + h / 2, Math.min(w, h) * .72); return; }
    U().woodButton(ctx, x, y, w, h, label, opts);
  }
  const iconFn = n => (ctx, x, y, s) => { if (U() && U()[n]) U()[n](ctx, x, y, s); };
  return {
    clamp, lerp, hash, rng, rr, ell, circ, text, textW, FONT,
    loadAssets, img, drawImg, tileX,
    get loaded() { return loadDone; }, get progress() { return progress; },
    puffSprite, grassSprite, rockSprite, cloudSprite,
    trunk, vine, pegAnchor, drawBanana, bananaBunch, spikyPlant, rainbow,
    sparkle, star, monkey, heroImage, woodButton,
    parchment: (ctx, x, y, w, h, seed) => { if (U()) U().parchmentPanel(ctx, x, y, w, h, { seed: seed || 21 }); },
    logo: (ctx, x, y, scale) => { if (U()) U().logo(ctx, x, y, scale); },
    bankPill: (ctx, x, y, w, h, amount, plus) => { if (U()) U().bankPill(ctx, x, y, w, h, amount, plus); },
    checkIcon: iconFn('checkIcon'), magnetIcon: iconFn('magnetIcon'),
    restartIcon: iconFn('restartIcon'), filmIcon: iconFn('filmIcon'),
    giftIcon: iconFn('giftIcon'), gearIcon: iconFn('gearIcon'),
    finger: (ctx, x, y, s, pressed) => { if (U()) U().finger(ctx, x, y, s, pressed); },
    playTri: (ctx, x, y, s) => { if (U()) U().playIcon(ctx, x, y, s); }
  };
})();
