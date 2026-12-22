/* ============================================================
   MONKEY SWING v3 — AGENT 03: rigged articulated character
   window.MonkeyChar = { draw(ctx,opts), drawGirl(ctx,opts) }
   opts: { x, y, scale, pose, angle, ropeAngle, swingPhase,
           velocity:{x,y}|number, time, expression, outfit, flip }
   - (x,y) = centre of the body (hip). scale = standing height px.
   - Faces RIGHT by default (side-scroller). flip:true faces left.
   - Poses: idle run reach grab hang swing release fly fall dive
            collect land dead
   - Outfits: none sunglasses mohawk ninja hawaiian
   - Expressions: grin scared dizzy focus (auto per pose if omitted)
   Painted canvas parts: every limb is a tapered, gradient-shaded
   segment with outline + rim highlight; head has layered swept
   golden hair, big ears, glossy eyes, teeth grin, leaf sprout;
   teal scarf flutters, tail curls/waves procedurally.
   ============================================================ */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dir = a => [Math.sin(a), Math.cos(a)]; // 0=down, PI/2=forward, PI=up

  const PAL = {
    fur: '#a8662c', furD: '#7c4517', furL: '#cf8a42',
    skin: '#f7cf9b', skinL: '#ffe3ba', skinD: '#e0a866',
    earIn: '#f2a08c', earInD: '#d97a63',
    hair: '#f7b733', hairL: '#ffd94d', hairD: '#e07f13', hairDD: '#b85c08',
    suit: '#f2b01e', suitL: '#ffd23e', suitD: '#d17f0a',
    scarf: '#0e9aa7', scarfL: '#2fd3c6', scarfD: '#07707e',
    belt: '#7a4a21', outline: 'rgba(74,38,8,0.55)',
    dress: '#fb7185', dressL: '#fda4af', dressD: '#e11d48',
  };

  /* ---------- painting helpers ---------- */
  function grad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(s => g.addColorStop(s[0], s[1]));
    return g;
  }
  function ellipse(ctx, x, y, rx, ry, rot, fill, stroke, lw) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.4; ctx.stroke(); }
  }
  /* tapered limb segment from (x,y) along angle a; returns joint end */
  function limb(ctx, x, y, a, len, w0, w1, cL, cM, cD, u) {
    const [dx, dy] = dir(a), px = dy, py = -dx; // perpendicular
    const ex = x + dx * len, ey = y + dy * len;
    ctx.beginPath();
    ctx.moveTo(x + px * w0, y + py * w0);
    ctx.quadraticCurveTo(x + dx * len * .55 + px * (w0 + w1) / 2, y + dy * len * .55 + py * (w0 + w1) / 2, ex + px * w1, ey + py * w1);
    ctx.arc(ex, ey, w1, Math.atan2(py, px), Math.atan2(-py, -px), false);
    ctx.quadraticCurveTo(x + dx * len * .55 - px * (w0 + w1) / 2, y + dy * len * .55 - py * (w0 + w1) / 2, x - px * w0, y - py * w0);
    ctx.arc(x, y, w0, Math.atan2(-py, -px), Math.atan2(py, px), false);
    ctx.closePath();
    ctx.fillStyle = grad(ctx, x + px * w0, y + py * w0, x - px * w0, y - py * w0,
      [[0, cL], [.45, cM], [1, cD]]);
    ctx.fill();
    ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.stroke();
    // rim highlight along the lit edge
    ctx.beginPath();
    ctx.moveTo(x + px * w0 * .72 + dx * len * .08, y + py * w0 * .72 + dy * len * .08);
    ctx.quadraticCurveTo(x + dx * len * .5 + px * w0 * .66, y + dy * len * .5 + py * w0 * .66,
      ex + px * w1 * .6, ey + py * w1 * .6);
    ctx.strokeStyle = 'rgba(255,240,200,0.5)'; ctx.lineWidth = Math.max(1, 2.2 * u);
    ctx.lineCap = 'round'; ctx.stroke();
    return [ex, ey];
  }
  function hand(ctx, x, y, a, u, grip) {
    const [dx, dy] = dir(a);
    ellipse(ctx, x + dx * 3 * u, y + dy * 3 * u, 5.2 * u, 4.6 * u, a,
      grad(ctx, x - 4 * u, y - 4 * u, x + 5 * u, y + 6 * u, [[0, PAL.skinL], [1, PAL.skinD]]),
      PAL.outline, 1.4 * u);
    // fingers
    ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, 1.3 * u); ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const fa = a + i * .5, [fx, fy] = dir(fa);
      const curl = grip ? .45 : 1;
      ctx.beginPath();
      ctx.moveTo(x + dx * 5 * u + fx * 2 * u, y + dy * 5 * u + fy * 2 * u);
      ctx.quadraticCurveTo(x + dx * 5 * u + fx * 6 * u * curl, y + dy * 5 * u + fy * 6 * u * curl,
        x + dx * 5 * u + fx * 8.5 * u * curl - dx * (grip ? 3.5 * u : 0),
        y + dy * 5 * u + fy * 8.5 * u * curl - dy * (grip ? 3.5 * u : 0));
      ctx.strokeStyle = PAL.skinD; ctx.lineWidth = Math.max(1.4, 3 * u); ctx.stroke();
      ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(.8, 1 * u);
    }
    // thumb
    const [tx, ty] = dir(a + 1.15);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + tx * 6.5 * u, y + ty * 6.5 * u);
    ctx.strokeStyle = PAL.skinD; ctx.lineWidth = Math.max(1.4, 3.2 * u); ctx.stroke();
  }
  function foot(ctx, x, y, a, u) {
    const [dx, dy] = dir(a);
    ctx.save(); ctx.translate(x, y); ctx.rotate(-a + Math.PI / 2);
    ellipse(ctx, 4 * u, 1.5 * u, 8 * u, 4.4 * u, 0,
      grad(ctx, -4 * u, -4 * u, 10 * u, 6 * u, [[0, PAL.skinL], [.6, PAL.skin], [1, PAL.skinD]]),
      PAL.outline, 1.4 * u);
    // toes
    for (let i = 0; i < 3; i++)
      ellipse(ctx, (9.5 - i * .4) * u, (-2.6 + i * 2.7) * u, 2.5 * u, 2.1 * u, 0, PAL.skin, PAL.outline, 1 * u);
    ctx.restore();
  }

  /* ---------- pose table ----------
     angles: 0 down · + forward · PI up · negative backward.
     arm/leg = [shoulderOrHip, elbowOrKneeBend] (bend adds to angle) */
  function poseDef(pose, t, ph, vel, rope) {
    const s = Math.sin, c = Math.cos;
    const spd = clamp(Math.hypot(vel.x, vel.y) / 900, 0, 1.4);
    const trail = clamp(-vel.x / 1400, -.7, .7); // limbs lag behind motion
    const P = {
      tilt: 0, head: 0, bob: 0, squash: 1, stretch: 1,
      armN: [.25, .35], armF: [-.25, .35],
      legN: [.18, -.25], legF: [-.18, -.25],
      tailCurl: 1.6, tailWave: .35, scarf: .4 + spd, expr: 'grin', gripN: false, gripF: false,
    };
    switch (pose) {
      case 'idle':
        P.bob = s(t * 2.2) * 1.6; P.armN = [.3 + s(t * 2.2) * .12, .5];
        P.armF = [-.3 - s(t * 2.2) * .12, .5]; P.head = s(t * 1.1) * .06;
        P.tailWave = .8; break;
      case 'run': {
        const r = ph * 2.4;
        P.tilt = .32; P.bob = Math.abs(s(r)) * -3; P.squash = 1 - Math.abs(c(r)) * .06;
        P.armN = [s(r) * 1.15 + .2, .9 + c(r) * .4];
        P.armF = [s(r + Math.PI) * 1.15 + .2, .9 - c(r) * .4];
        P.legN = [s(r + Math.PI) * 1.25, -(.5 + Math.max(0, -c(r)) * 1.3)];
        P.legF = [s(r) * 1.25, -(.5 + Math.max(0, c(r)) * 1.3)];
        P.tailCurl = .7; P.tailWave = 1; P.scarf = 1.1; P.expr = 'focus'; break;
      }
      case 'reach':
        P.tilt = .45; P.stretch = 1.07;
        P.armN = [2.75, .12]; P.armF = [2.35, .3];
        P.legN = [-.75 + trail, -.5]; P.legF = [-1.05 + trail, -.85];
        P.tailCurl = .5; P.scarf = 1.3; P.expr = 'focus'; break;
      case 'grab':
        P.tilt = .18; P.armN = [rope != null ? rope : 3.05, .05]; P.gripN = true;
        P.armF = [-.9, .7]; P.legN = [.55, -.9]; P.legF = [-.35, -1.15];
        P.tailCurl = 1.1; P.scarf = 1; break;
      case 'hang': {
        const sway = s(t * 1.7) * .16;
        P.tilt = sway; P.armN = [3.1, .06]; P.gripN = true;
        P.armF = [2.9, .18]; P.gripF = true;
        P.legN = [.35 + s(t * 1.7 + .6) * .3, -.75];
        P.legF = [-.3 + s(t * 1.7) * .3, -1.05];
        P.head = -sway * .7; P.tailWave = .9; P.scarf = .55; break;
      }
      case 'swing': {
        const k = s(ph); // pendulum phase
        P.tilt = clamp((rope != null ? rope - Math.PI : 0) * .55, -.8, .8) + .12;
        P.armN = [rope != null ? rope : 3.05, .04]; P.gripN = true;
        P.armF = [-.7 - k * .5, .8];
        P.legN = [.95 + k * .55 + trail, -.55 - Math.max(0, k) * .5];
        P.legF = [.45 + k * .55 + trail, -1.0 - Math.max(0, -k) * .4];
        P.tailCurl = .8; P.scarf = 1.5; P.head = -.12; break;
      }
      case 'release':
        P.tilt = -.28; P.stretch = 1.06;
        P.armN = [2.9, .25]; P.armF = [1.9, .5];
        P.legN = [.8, -.35]; P.legF = [-.15, -.9];
        P.tailCurl = .6; P.scarf = 1.6; break;
      case 'fly':
        P.tilt = .85 + clamp(vel.y / 2600, -.35, .45);
        P.armN = [2.55, .15]; P.armF = [-1.15, .35];
        P.legN = [-1.35 + trail, -.12]; P.legF = [-1.55 + trail, -.3];
        P.tailCurl = .35; P.tailWave = .5; P.scarf = 2; P.head = -.35; break;
      case 'fall':
        P.tilt = -.15 + s(t * 9) * .07;
        P.armN = [2.6 + s(t * 13) * .8, .5]; P.armF = [2.6 + s(t * 13 + Math.PI) * .8, .5];
        P.legN = [.7 + s(t * 11) * .55, -.8]; P.legF = [-.6 + s(t * 11 + 2) * .55, -1];
        P.tailCurl = 2.2; P.scarf = 1.2; P.expr = 'scared'; break;
      case 'dive':
        P.tilt = 2.35; P.stretch = 1.08;
        P.armN = [-2.75, .1]; P.armF = [-2.45, .25];
        P.legN = [-.12, -.06]; P.legF = [.14, -.1];
        P.tailCurl = .3; P.scarf = 2.1; P.head = .25; P.expr = 'focus'; break;
      case 'collect':
        P.tilt = .3; P.bob = -Math.abs(s(t * 7)) * 2.5;
        P.armN = [1.65 + s(t * 7) * .18, .15]; P.gripN = true;
        P.armF = [2.7, .4];
        P.legN = [.75, -.95]; P.legF = [-.55, -1.2];
        P.tailCurl = 1.9; P.scarf = 1.2; break;
      case 'land':
        P.squash = .8; P.tilt = .22;
        P.armN = [1.35, .3]; P.armF = [-1.35, .3];
        P.legN = [.85, -1.55]; P.legF = [-.75, -1.5];
        P.tailCurl = 2; P.scarf = .5; P.expr = 'focus'; break;
      case 'dead':
        P.tilt = .12; P.squash = .94;
        P.armN = [.55, .25]; P.armF = [-.6, .3];
        P.legN = [.45, -.35]; P.legF = [-.5, -.2];
        P.tailCurl = .25; P.tailWave = .08; P.scarf = .25; P.expr = 'dizzy'; P.head = .3; break;
    }
    return P;
  }

  /* ---------- body parts ---------- */
  function drawTail(ctx, x, y, u, P, t, girl) {
    const segs = 14, pts = [];
    let px = x, py = y, a = -1.25; // starts pointing back-down
    for (let i = 0; i < segs; i++) {
      const k = i / segs;
      a += (P.tailCurl * .34) + Math.sin(t * 3.2 - i * .55) * .085 * P.tailWave;
      const L = 4.6 * u * (1 - k * .25);
      px += Math.sin(a) * L; py += Math.cos(a) * L;
      pts.push([px, py, (4.4 - k * 2.6) * u]);
    }
    for (let i = segs - 1; i >= 0; i--) {
      const [tx, ty, r] = pts[i];
      ellipse(ctx, tx, ty, r, r, 0,
        grad(ctx, tx - r, ty - r, tx + r, ty + r, [[0, PAL.furL], [.55, PAL.fur], [1, PAL.furD]]));
    }
    // lit spine line
    ctx.beginPath(); ctx.moveTo(x, y);
    pts.forEach(p => ctx.lineTo(p[0] - p[2] * .35, p[1] - p[2] * .45));
    ctx.strokeStyle = 'rgba(255,214,150,0.55)'; ctx.lineWidth = Math.max(1, 2 * u);
    ctx.lineCap = 'round'; ctx.stroke();
    if (girl) { // pink bow near tip
      const [bx, by] = pts[segs - 3];
      ctx.fillStyle = '#f472b6';
      [[-1, -.5], [1, -.5]].forEach(d => {
        ctx.beginPath(); ctx.ellipse(bx + d[0] * 4.4 * u, by + d[1] * 3 * u, 4.6 * u, 3 * u, d[0] * .6, 0, TAU); ctx.fill();
      });
      ellipse(ctx, bx, by - 1.5 * u, 2.2 * u, 2.2 * u, 0, '#ec4899');
    }
  }

  function drawScarf(ctx, x, y, u, P, t, vel) {
    // two fluttering ribbons streaming behind (-x, lifted by speed)
    const flow = P.scarf, lift = clamp(-vel.y / 1600, -.5, .8);
    for (let rI = 0; rI < 2; rI++) {
      const len = (30 - rI * 8) * u * (0.75 + flow * .28);
      const baseY = y + rI * 4.5 * u;
      const ptsTop = [], ptsBot = [];
      for (let i = 0; i <= 8; i++) {
        const k = i / 8;
        const wx = x - k * len;
        const wy = baseY - Math.sin(k * 2.4 - t * (6 + flow * 3) + rI * 1.7) * (2 + k * 7) * u
          - k * k * (6 + flow * 7) * u + k * lift * 14 * u + k * 7 * u;
        const w = (5.2 - k * 2.6 - rI) * u;
        ptsTop.push([wx, wy - w]); ptsBot.push([wx, wy + w]);
      }
      ctx.beginPath();
      ctx.moveTo(ptsTop[0][0], ptsTop[0][1]);
      ptsTop.forEach(p => ctx.lineTo(p[0], p[1]));
      // forked tip
      const tip = ptsTop[8], tipB = ptsBot[8];
      ctx.lineTo(tip[0] - 5 * u, (tip[1] + tipB[1]) / 2);
      ptsBot.reverse().forEach(p => ctx.lineTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = grad(ctx, x, baseY - 6 * u, x - len, baseY + 8 * u,
        [[0, PAL.scarfL], [.5, PAL.scarf], [1, PAL.scarfD]]);
      ctx.fill(); ctx.strokeStyle = 'rgba(3,70,80,0.5)';
      ctx.lineWidth = Math.max(1, 1.3 * u); ctx.stroke();
    }
  }

  function drawTorso(ctx, u, girl, outfit) {
    // torso local: hip at (0,0), shoulders at y=-26u
    ctx.beginPath();
    ctx.moveTo(-11 * u, -24 * u);
    ctx.bezierCurveTo(-14.5 * u, -14 * u, -13.5 * u, -3 * u, -10.5 * u, 3.5 * u);
    ctx.quadraticCurveTo(0, 7 * u, 10.5 * u, 3.5 * u);
    ctx.bezierCurveTo(14 * u, -4 * u, 14.5 * u, -15 * u, 11 * u, -24 * u);
    ctx.quadraticCurveTo(0, -29 * u, -11 * u, -24 * u);
    ctx.closePath();
    const ninja = outfit === 'ninja', haw = outfit === 'hawaiian';
    const cols = girl ? [PAL.dressL, PAL.dress, PAL.dressD]
      : ninja ? ['#4b5563', '#1f2937', '#030712']
      : haw ? ['#5eead4', '#14b8a6', '#0f766e']
      : [PAL.suitL, PAL.suit, PAL.suitD];
    ctx.fillStyle = grad(ctx, -13 * u, -27 * u, 13 * u, 6 * u,
      [[0, cols[0]], [.5, cols[1]], [1, cols[2]]]);
    ctx.fill(); ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, 1.6 * u); ctx.stroke();
    ctx.save(); ctx.clip();
    // belly light
    ellipse(ctx, 3.5 * u, -9 * u, 8.5 * u, 12 * u, -.15, 'rgba(255,246,214,0.4)');
    if (haw) { // hibiscus print
      [[-6, -18], [5, -13], [-3, -4], [8, -21]].forEach(p => {
        ctx.fillStyle = '#fda4af';
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * TAU;
          ellipse(ctx, (p[0] + Math.cos(a) * 2.6) * u, (p[1] + Math.sin(a) * 2.6) * u, 2.4 * u, 1.7 * u, a, '#fb7185');
        }
        ellipse(ctx, p[0] * u, p[1] * u, 1.4 * u, 1.4 * u, 0, '#fde68a');
      });
    }
    if (!girl && !ninja && !haw) {
      // zipper + chest pocket
      ctx.strokeStyle = 'rgba(120,64,4,0.65)'; ctx.lineWidth = Math.max(1, 1.6 * u);
      ctx.beginPath(); ctx.moveTo(1.5 * u, -25 * u); ctx.lineTo(1.5 * u, 1 * u); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(4.5 * u, -19 * u, 7 * u, 6.5 * u);
      ctx.strokeRect(4.5 * u, -19 * u, 7 * u, 6.5 * u);
    }
    if (girl) { // white collar
      ctx.beginPath(); ctx.moveTo(-8 * u, -26 * u); ctx.quadraticCurveTo(0, -19 * u, 8 * u, -26 * u);
      ctx.quadraticCurveTo(0, -22.5 * u, -8 * u, -26 * u); ctx.closePath();
      ctx.fillStyle = '#fff7ed'; ctx.fill();
    }
    ctx.restore();
    if (girl) { // flared skirt
      ctx.beginPath();
      ctx.moveTo(-11 * u, -2 * u);
      ctx.bezierCurveTo(-19 * u, 6 * u, -20 * u, 13 * u, -16 * u, 15.5 * u);
      for (let i = 0; i < 5; i++) {
        const x0 = -16 + i * 8;
        ctx.quadraticCurveTo((x0 + 4) * u, 19.5 * u, (x0 + 8) * u, 15.5 * u);
      }
      ctx.bezierCurveTo(20 * u, 13 * u, 19 * u, 6 * u, 11 * u, -2 * u);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, -18 * u, -2 * u, 18 * u, 18 * u,
        [[0, PAL.dressL], [.55, PAL.dress], [1, PAL.dressD]]);
      ctx.fill(); ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.stroke();
      // teal waist bow
      ctx.fillStyle = PAL.scarf;
      [[-1], [1]].forEach(d => {
        ctx.beginPath(); ctx.ellipse(d[0] * 4.6 * u, -1 * u, 4.8 * u, 3 * u, d[0] * .55, 0, TAU); ctx.fill();
      });
      ellipse(ctx, 0, -1 * u, 2.3 * u, 2.3 * u, 0, PAL.scarfD);
    } else {
      // belt + buckle
      ctx.fillStyle = ninja ? '#dc2626' : PAL.belt;
      ctx.fillRect(-11.5 * u, -1.5 * u, 23 * u, 5 * u);
      ctx.strokeStyle = PAL.outline; ctx.lineWidth = Math.max(1, 1.2 * u);
      ctx.strokeRect(-11.5 * u, -1.5 * u, 23 * u, 5 * u);
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(1 * u, -.8 * u, 6 * u, 3.6 * u);
      ctx.fillStyle = PAL.belt; ctx.fillRect(2.4 * u, .1 * u, 3.2 * u, 1.8 * u);
    }
  }

  function drawEar(ctx, x, y, u, flipSide, girl) {
    ellipse(ctx, x, y, 10.5 * u, 11.5 * u, flipSide * .25,
      grad(ctx, x - 9 * u, y - 10 * u, x + 9 * u, y + 11 * u, [[0, PAL.furL], [.6, PAL.fur], [1, PAL.furD]]),
      PAL.outline, 1.6 * u);
    ellipse(ctx, x + flipSide * 1.2 * u, y + .5 * u, 6.8 * u, 7.8 * u, flipSide * .25,
      grad(ctx, x - 6 * u, y - 7 * u, x + 6 * u, y + 8 * u, [[0, '#ffc4b2'], [.6, PAL.earIn], [1, PAL.earInD]]));
    ellipse(ctx, x + flipSide * 1.6 * u, y + 1 * u, 3.6 * u, 4.6 * u, flipSide * .3, 'rgba(190,90,70,0.45)');
    if (girl) { // gold hoop
      ctx.beginPath(); ctx.arc(x + flipSide * 2 * u, y + 12.5 * u, 4.4 * u, 0, TAU);
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = Math.max(1.2, 2 * u); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + flipSide * 2 * u, y + 12.5 * u, 4.4 * u, Math.PI * 1.05, Math.PI * 1.6);
      ctx.strokeStyle = '#fde68a'; ctx.stroke();
    }
  }

  function drawHair(ctx, u, girl, outfit, t, sway) {
    ctx.save(); ctx.rotate(sway);
    if (outfit === 'mohawk' && !girl) {
      for (let i = 0; i < 7; i++) {
        const k = i / 6, bx = lerp(13, -15, k) * u, by = (-13 - Math.sin(k * Math.PI) * 9) * u;
        const hgt = (17 + Math.sin(k * Math.PI) * 13) * u;
        ctx.beginPath();
        ctx.moveTo(bx - 4.5 * u, by);
        ctx.quadraticCurveTo(bx - 2 * u, by - hgt, bx + (4 - k * 9) * u, by - hgt - 3 * u);
        ctx.quadraticCurveTo(bx + 4.5 * u, by - hgt * .45, bx + 4.5 * u, by);
        ctx.closePath();
        ctx.fillStyle = grad(ctx, bx, by - hgt, bx, by, [[0, '#f9a8d4'], [.5, '#ec4899'], [1, '#9d174d']]);
        ctx.fill(); ctx.strokeStyle = 'rgba(80,10,40,0.5)'; ctx.lineWidth = Math.max(1, 1.3 * u); ctx.stroke();
      }
    } else if (girl) {
      // tall voluminous swept-up hair with curls
      const blob = (x, y, rx, ry, rot) => ellipse(ctx, x * u, y * u, rx * u, ry * u, rot,
        grad(ctx, (x - rx) * u, (y - ry) * u, (x + rx) * u, (y + ry) * u,
          [[0, PAL.hairL], [.5, PAL.hair], [1, PAL.hairD]]), 'rgba(140,70,5,0.45)', 1.4 * u);
      blob(-6, -24, 17, 15, -.4); blob(6, -30, 16, 14, .3); blob(14, -18, 12, 13, .5);
      blob(-15, -13, 11, 12, -.5); blob(2, -17, 17, 12, -.12);
      // strand sweeps
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo((-14 + i * 2) * u, (-14 - i * 2.4) * u);
        ctx.bezierCurveTo((-4 + i * 2) * u, (-30 - i) * u, (10 + i) * u, (-32 + i * 2) * u, (17 - i) * u, (-20 + i * 2.6) * u);
        ctx.strokeStyle = i % 2 ? 'rgba(255,236,160,0.75)' : 'rgba(190,100,10,0.5)';
        ctx.lineWidth = Math.max(1, (2.6 - i * .25) * u); ctx.stroke();
      }
      // side curls
      [[19, -4], [-19, -6]].forEach(p => {
        ctx.beginPath(); ctx.arc(p[0] * u, p[1] * u, 4.6 * u, .4, TAU * .92);
        ctx.strokeStyle = PAL.hairD; ctx.lineWidth = Math.max(1.6, 3.6 * u); ctx.stroke();
        ctx.beginPath(); ctx.arc(p[0] * u, p[1] * u, 4.6 * u, .4, 2.4);
        ctx.strokeStyle = PAL.hairL; ctx.lineWidth = Math.max(1, 1.8 * u); ctx.stroke();
      });
      // hibiscus flower
      const fx = 15 * u, fy = -26 * u;
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU - .5;
        ellipse(ctx, fx + Math.cos(a) * 5 * u, fy + Math.sin(a) * 5 * u, 5.4 * u, 3.8 * u, a,
          grad(ctx, fx, fy, fx + Math.cos(a) * 9 * u, fy + Math.sin(a) * 9 * u, [[0, '#fda4af'], [1, '#f43f5e']]),
          'rgba(140,20,50,0.4)', 1 * u);
      }
      ellipse(ctx, fx, fy, 2 * u, 2 * u, 0, '#fde68a');
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = Math.max(1, 1.6 * u);
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + 5 * u, fy - 3 * u, fx + 7.5 * u, fy - 5.5 * u); ctx.stroke();
      ellipse(ctx, fx + 7.5 * u, fy - 5.5 * u, 1.7 * u, 1.7 * u, 0, '#fbbf24');
    } else {
      // hero: huge swept-back golden quiff (layered flame sweeps)
      const sweeps = [
        // [tipX,tipY, ctrlX,ctrlY, baseX,baseY, width]
        [-34, -34, -16, -40, 6, -14, 13],
        [-30, -22, -14, -30, 10, -12, 12],
        [-24, -40, -6, -42, 14, -16, 11],
        [16, -26, 20, -18, 17, -6, 10],
      ];
      sweeps.forEach((sw, i) => {
        ctx.beginPath();
        ctx.moveTo(sw[4] * u, sw[5] * u);
        ctx.bezierCurveTo(sw[2] * u, sw[3] * u, sw[0] * u, sw[1] * u, sw[0] * u, sw[1] * u);
        ctx.bezierCurveTo((sw[0] + 9) * u, (sw[1] + sw[6]) * u, (sw[4] - 4) * u, (sw[5] + 7) * u, (sw[4] - 6) * u, (sw[5] + 9) * u);
        ctx.closePath();
        ctx.fillStyle = grad(ctx, sw[0] * u, sw[1] * u, sw[4] * u, (sw[5] + 10) * u,
          [[0, PAL.hairL], [.45, PAL.hair], [1, i % 2 ? PAL.hairDD : PAL.hairD]]);
        ctx.fill(); ctx.strokeStyle = 'rgba(140,70,5,0.5)';
        ctx.lineWidth = Math.max(1, 1.4 * u); ctx.stroke();
      });
      // strand lines following the sweep
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        ctx.beginPath();
        ctx.moveTo(lerp(12, -2, k) * u, lerp(-12, -6, k) * u);
        ctx.bezierCurveTo(lerp(2, -12, k) * u, lerp(-30, -22, k) * u,
          lerp(-18, -26, k) * u, lerp(-38, -24, k) * u, lerp(-30, -28, k) * u, lerp(-34, -20, k) * u);
        ctx.strokeStyle = i % 2 ? 'rgba(255,240,170,0.45)' : 'rgba(185,95,8,0.32)';
        ctx.lineWidth = Math.max(1.2, (3.6 - k * 1.6) * u); ctx.stroke();
      }
      // fringe over forehead
      ctx.beginPath();
      ctx.moveTo(-15 * u, -13 * u);
      ctx.bezierCurveTo(-6 * u, -21 * u, 10 * u, -21 * u, 17 * u, -12 * u);
      ctx.bezierCurveTo(10 * u, -15.5 * u, 2 * u, -13 * u, -3 * u, -15 * u);
      ctx.bezierCurveTo(-8 * u, -12.5 * u, -12 * u, -11 * u, -15 * u, -13 * u);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, -14 * u, -21 * u, 16 * u, -11 * u, [[0, PAL.hairL], [1, PAL.hairD]]);
      ctx.fill();
    }
    if (!girl) { // signature leaf sprout
      const sx = 2 * u, sy = (outfit === 'mohawk' ? -34 : -30) * u;
      const wob = Math.sin(t * 3.4) * .14;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(wob);
      ctx.strokeStyle = '#3f7d1e'; ctx.lineWidth = Math.max(1.2, 2.2 * u); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 4 * u); ctx.quadraticCurveTo(1 * u, -2 * u, 0, -6 * u); ctx.stroke();
      [[-1, -.7], [1, -.95]].forEach(d => {
        ctx.save(); ctx.translate(0, -6 * u); ctx.rotate(d[0] * .85);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(5 * u, -6.5 * u, 11 * u, -6 * u, 13.5 * u, -1 * u);
        ctx.bezierCurveTo(8 * u, 2.5 * u, 3 * u, 2 * u, 0, 0);
        ctx.closePath();
        ctx.fillStyle = grad(ctx, 0, -6 * u, 13 * u, 2 * u, [[0, '#a3e635'], [.55, '#4caf2e'], [1, '#2e7d1e']]);
        ctx.fill(); ctx.strokeStyle = 'rgba(30,90,20,0.6)'; ctx.lineWidth = Math.max(.8, 1.1 * u); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(1 * u, -.5 * u); ctx.quadraticCurveTo(7 * u, -3.4 * u, 12.5 * u, -1.2 * u);
        ctx.strokeStyle = 'rgba(220,255,190,0.8)'; ctx.stroke();
        ctx.restore();
      });
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFace(ctx, u, expr, girl, outfit, t, look) {
    const blink = expr !== 'dizzy' && ((t % 3.7) < .11 || (t % 3.7) > 3.62);
    // cheeks
    ellipse(ctx, -11.5 * u, 5.5 * u, 5 * u, 3.6 * u, 0, 'rgba(251,113,133,0.5)');
    ellipse(ctx, 13.5 * u, 5.5 * u, 5 * u, 3.6 * u, 0, 'rgba(251,113,133,0.5)');
    // muzzle
    ellipse(ctx, 4.5 * u, 7.5 * u, 11.5 * u, 8 * u, 0,
      grad(ctx, -5 * u, 0, 15 * u, 15 * u, [[0, '#fff0d2'], [1, '#f3c98d']]));
    // nose
    ellipse(ctx, 6.5 * u, 1.8 * u, 3.4 * u, 2.4 * u, .1,
      grad(ctx, 4 * u, 0, 9 * u, 4 * u, [[0, '#e8955a'], [1, '#b85c28']]));
    ellipse(ctx, 5.4 * u, 1.2 * u, .8 * u, .6 * u, 0, 'rgba(90,40,10,0.7)');
    ellipse(ctx, 7.8 * u, 1.2 * u, .8 * u, .6 * u, 0, 'rgba(90,40,10,0.7)');

    const eyes = [[-4.5, -4.5], [9.5, -4.5]];
    if (outfit === 'sunglasses' && !girl) {
      ctx.fillStyle = '#111827';
      eyes.forEach(e => {
        ctx.beginPath();
        ctx.roundRect((e[0] - 6.4) * u, (e[1] - 5) * u, 12.8 * u, 10 * u, 4 * u);
        ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = 'rgba(125,211,252,0.55)';
        ctx.beginPath();
        ctx.moveTo((e[0] - 6) * u, (e[1] + 5) * u); ctx.lineTo((e[0] - 1) * u, (e[1] - 5) * u);
        ctx.lineTo((e[0] + 2.5) * u, (e[1] - 5) * u); ctx.lineTo((e[0] - 2.5) * u, (e[1] + 5) * u);
        ctx.closePath(); ctx.fill(); ctx.restore();
      });
      ctx.strokeStyle = '#111827'; ctx.lineWidth = Math.max(1.6, 2.6 * u);
      ctx.beginPath(); ctx.moveTo(1.8 * u, -6 * u); ctx.lineTo(3.2 * u, -6 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10.9 * u, -7 * u); ctx.lineTo(-17 * u, -9 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15.9 * u, -7 * u); ctx.lineTo(19 * u, -9 * u); ctx.stroke();
    } else if (expr === 'dizzy') {
      ctx.strokeStyle = '#4a2a08'; ctx.lineWidth = Math.max(1.6, 2.6 * u); ctx.lineCap = 'round';
      eyes.forEach(e => {
        [[-1, -1], [1, -1]].forEach(d => {
          ctx.beginPath();
          ctx.moveTo((e[0] + d[0] * 3.6) * u, (e[1] + d[1] * 3.6) * u);
          ctx.lineTo((e[0] - d[0] * 3.6) * u, (e[1] - d[1] * 3.6) * u);
          ctx.stroke();
        });
      });
    } else {
      const wide = expr === 'scared' ? 1.22 : 1;
      eyes.forEach((e, i) => {
        const rx = 5.3 * u * wide, ry = (blink ? .7 : 6.6 * wide) * u;
        ellipse(ctx, e[0] * u, e[1] * u, rx + 1.1 * u, ry + 1.1 * u, 0, '#fffdf5');
        if (!blink) {
          const lx = look.x * 1.7 * u, ly = look.y * 1.7 * u;
          ellipse(ctx, e[0] * u + lx, e[1] * u + ly + .6 * u, 3.5 * u, 4.4 * u, 0,
            grad(ctx, e[0] * u, (e[1] - 4) * u, e[0] * u, (e[1] + 5) * u,
              [[0, '#8a4b16'], [.55, '#5b2d0c'], [1, '#2b1503']]));
          ellipse(ctx, e[0] * u + lx, e[1] * u + ly + .8 * u, 1.9 * u, 2.5 * u, 0, '#160a02');
          ellipse(ctx, e[0] * u + lx + 1.4 * u, e[1] * u + ly - 1.6 * u, 1.35 * u, 1.35 * u, 0, '#ffffff');
          ellipse(ctx, e[0] * u + lx - 1.5 * u, e[1] * u + ly + 2.6 * u, .8 * u, .8 * u, 0, 'rgba(255,220,170,0.9)');
        }
        // upper lid line + lashes
        ctx.beginPath();
        ctx.ellipse(e[0] * u, e[1] * u, rx + 1.1 * u, ry + 1.1 * u, 0, Math.PI * 1.08, Math.PI * 1.92);
        ctx.strokeStyle = '#4a2a08'; ctx.lineWidth = Math.max(1.2, 2 * u); ctx.lineCap = 'round'; ctx.stroke();
        if (girl) for (let l = 0; l < 3; l++) {
          const a = Math.PI * (1.15 + l * .3) + (i ? .25 : -.1);
          ctx.beginPath();
          ctx.moveTo(e[0] * u + Math.cos(a) * (rx + 1) , e[1] * u + Math.sin(a) * (ry + 1));
          ctx.lineTo(e[0] * u + Math.cos(a) * (rx + 3.6 * u), e[1] * u + Math.sin(a) * (ry + 3.6 * u) - 1.4 * u);
          ctx.lineWidth = Math.max(1, 1.7 * u); ctx.stroke();
        }
      });
    }
    // brows
    ctx.strokeStyle = '#7c4517'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.4, 2.7 * u);
    const browY = expr === 'scared' ? -13.5 : expr === 'focus' ? -11 : -12.6;
    [[-4.5, expr === 'focus' ? .5 : -.18], [9.5, expr === 'focus' ? -.5 : .18]].forEach(b => {
      ctx.beginPath();
      ctx.moveTo((b[0] - 4.6) * u, (browY - b[1] * 4) * u);
      ctx.quadraticCurveTo(b[0] * u, (browY - 2.6) * u, (b[0] + 4.6) * u, (browY + b[1] * 4) * u);
      ctx.stroke();
    });
    // mouth
    if (expr === 'scared') {
      ellipse(ctx, 5.5 * u, 10.5 * u, 4.6 * u, 5.6 * u, 0, '#6b2110', PAL.outline, 1.3 * u);
      ellipse(ctx, 5.5 * u, 13.2 * u, 3.2 * u, 2.4 * u, 0, '#e0655a');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(1.6 * u, 5.4 * u, 7.8 * u, 2.6 * u);
    } else if (expr === 'dizzy') {
      ctx.beginPath();
      ctx.moveTo(-2 * u, 9 * u);
      ctx.quadraticCurveTo(3 * u, 6.5 * u, 7 * u, 9.5 * u);
      ctx.quadraticCurveTo(11 * u, 12 * u, 14 * u, 9 * u);
      ctx.strokeStyle = '#6b3410'; ctx.lineWidth = Math.max(1.4, 2.4 * u); ctx.stroke();
      // tongue lolling out
      ctx.beginPath();
      ctx.moveTo(8 * u, 10.5 * u);
      ctx.bezierCurveTo(9 * u, 16 * u, 13.5 * u, 17.5 * u, 14.5 * u, 14 * u);
      ctx.bezierCurveTo(15 * u, 11.5 * u, 11 * u, 10 * u, 8 * u, 10.5 * u);
      ctx.closePath(); ctx.fillStyle = '#f2789f'; ctx.fill();
      ctx.strokeStyle = 'rgba(150,40,80,0.6)'; ctx.lineWidth = Math.max(1, 1.2 * u); ctx.stroke();
    } else {
      const open = expr === 'focus' ? .45 : 1; // grin size
      const mw = (girl ? 10.5 : 13.5) * u, mh = (girl ? 6.8 : 10) * u * open;
      const mx = 4.5 * u, my = 6.2 * u;
      ctx.beginPath();
      ctx.moveTo(mx - mw, my - 1.5 * u);
      ctx.bezierCurveTo(mx - mw * .55, my + mh, mx + mw * .6, my + mh * 1.05, mx + mw, my - 2.6 * u);
      ctx.bezierCurveTo(mx + mw * .45, my + mh * .28, mx - mw * .5, my + mh * .3, mx - mw, my - 1.5 * u);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, mx, my, mx, my + mh, [[0, '#7c2d12'], [1, '#571c08']]);
      ctx.fill(); ctx.strokeStyle = 'rgba(90,40,8,0.65)';
      ctx.lineWidth = Math.max(1, 1.4 * u); ctx.stroke();
      ctx.save(); ctx.clip();
      // teeth
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(mx - mw, my - 2 * u);
      ctx.bezierCurveTo(mx - mw * .4, my + mh * .42, mx + mw * .55, my + mh * .4, mx + mw, my - 3 * u);
      ctx.lineTo(mx + mw, my - 5 * u); ctx.lineTo(mx - mw, my - 5 * u);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(180,160,140,0.7)'; ctx.lineWidth = Math.max(.7, 1 * u);
      [-.45, -.05, .38].forEach(k => {
        ctx.beginPath(); ctx.moveTo(mx + mw * k, my - 3 * u);
        ctx.lineTo(mx + mw * k, my + mh * .38); ctx.stroke();
      });
      // tongue
      ellipse(ctx, mx + 1.5 * u, my + mh * .92, mw * .48, mh * .42, 0, '#e0655a');
      ellipse(ctx, mx + 1.5 * u, my + mh * .8, mw * .34, mh * .26, 0, '#f08a7d');
      ctx.restore();
      // smile creases
      ctx.strokeStyle = 'rgba(150,85,35,0.65)'; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(mx - mw - 1 * u, my - 2.5 * u, 2.6 * u, -.6, 1.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(mx + mw + 1 * u, my - 3.5 * u, 2.6 * u, Math.PI - 1.4, Math.PI + .6); ctx.stroke();
    }
    if (outfit === 'ninja' && !girl) {
      // headband across forehead with knot tails
      ctx.save();
      ctx.beginPath(); ctx.ellipse(1 * u, -2 * u, 19.5 * u, 17.5 * u, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = grad(ctx, -18 * u, -16 * u, 18 * u, -8 * u, [[0, '#ef4444'], [1, '#991b1b']]);
      ctx.fillRect(-20 * u, -16.5 * u, 40 * u, 7.5 * u);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-20 * u, -16.5 * u, 40 * u, 2 * u);
      ctx.restore();
      ellipse(ctx, -17.5 * u, -12.5 * u, 3 * u, 3 * u, 0, '#b91c1c', PAL.outline, 1.1 * u);
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = Math.max(1.6, 3.4 * u); ctx.lineCap = 'round';
      [[-26, -4], [-24, 3]].forEach((p, i) => {
        ctx.beginPath(); ctx.moveTo(-17.5 * u, -12.5 * u);
        ctx.quadraticCurveTo((-23 - i * 2) * u, (-9 + i * 5 + Math.sin(t * 7 + i) * 2) * u, p[0] * u, (p[1] + Math.sin(t * 7 + i * 2) * 2.4) * u);
        ctx.stroke();
      });
      // metal plate
      ctx.fillStyle = '#d1d5db';
      ctx.beginPath(); ctx.roundRect(-2.5 * u, -15.8 * u, 11 * u, 6 * u, 2 * u); ctx.fill();
      ctx.strokeStyle = '#6b7280'; ctx.lineWidth = Math.max(1, 1.2 * u); ctx.stroke();
      ellipse(ctx, 3 * u, -12.8 * u, 1.9 * u, 1.9 * u, 0, '#f59e0b');
    }
  }

  function drawHead(ctx, u, P, expr, girl, outfit, t, vel) {
    // head local origin = head centre; face shifted +x (3/4 view)
    drawEar(ctx, -16.5 * u, -1 * u, u, -1, girl);
    // skull / fur
    ellipse(ctx, 0, 0, 19.5 * u, 17.5 * u, 0,
      grad(ctx, -16 * u, -16 * u, 16 * u, 17 * u, [[0, PAL.furL], [.55, PAL.fur], [1, PAL.furD]]),
      PAL.outline, 1.7 * u);
    // fur cheek tufts
    ctx.fillStyle = PAL.fur;
    [[-17, 8, .7], [-15, 13, .4], [17.5, 9, -.7]].forEach(p => {
      ctx.beginPath();
      ctx.moveTo(p[0] * u, (p[1] - 4) * u);
      ctx.lineTo((p[0] + Math.sign(p[0]) * 5) * u, (p[1] + 2) * u);
      ctx.lineTo(p[0] * u, (p[1] + 5) * u);
      ctx.closePath(); ctx.fill();
    });
    // cream face mask (heart shape)
    ctx.beginPath();
    ctx.moveTo(2 * u, -13.5 * u);
    ctx.bezierCurveTo(13 * u, -14.5 * u, 19 * u, -6 * u, 18 * u, 3 * u);
    ctx.bezierCurveTo(17 * u, 12 * u, 9 * u, 16.5 * u, 2.5 * u, 16.5 * u);
    ctx.bezierCurveTo(-7 * u, 16.5 * u, -13.5 * u, 10 * u, -13 * u, 1 * u);
    ctx.bezierCurveTo(-12.5 * u, -8 * u, -6 * u, -13 * u, 2 * u, -13.5 * u);
    ctx.closePath();
    ctx.fillStyle = grad(ctx, -10 * u, -14 * u, 16 * u, 16 * u,
      [[0, PAL.skinL], [.55, PAL.skin], [1, PAL.skinD]]);
    ctx.fill();
    drawEar(ctx, 18.5 * u, 0, u, 1, girl);
    const look = { x: clamp(vel.x / 900, -1, 1) * .8 + .35, y: clamp(vel.y / 900, -1, 1) };
    drawFace(ctx, u, expr, girl, outfit, t, look);
    const hairSway = clamp(-vel.x / 5200, -.16, .16) + Math.sin(t * 2.6) * .02;
    drawHair(ctx, u, girl, outfit, t, hairSway);
    if (expr === 'dizzy') { // circling stars
      for (let i = 0; i < 3; i++) {
        const a = t * 3.2 + i * TAU / 3;
        const sx = Math.cos(a) * 17 * u, sy = -24 * u + Math.sin(a) * 4.5 * u;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = (k % 2 ? 1.9 : 4.4) * u, aa = k / 10 * TAU;
          ctx[k ? 'lineTo' : 'moveTo'](Math.cos(aa) * r, Math.sin(aa) * r);
        }
        ctx.closePath(); ctx.fillStyle = '#fbbf24'; ctx.fill();
        ctx.strokeStyle = '#b45309'; ctx.lineWidth = Math.max(.8, 1 * u); ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* ---------- main draw ---------- */
  function drawChar(ctx, o, girl) {
    o = o || {};
    const scale = o.scale || 120, u = scale / 100;
    const t = o.time != null ? o.time : performance.now() / 1000;
    const pose = o.pose || 'idle';
    const ph = o.swingPhase != null
      ? (Math.abs(o.swingPhase) <= 1.0001 ? o.swingPhase * TAU : o.swingPhase)
      : t * 2.2;
    let vel = o.velocity || { x: 0, y: 0 };
    if (typeof vel === 'number') vel = { x: vel, y: 0 };
    let rope = null;
    if (o.ropeAngle != null) {
      // ropeAngle: direction from monkey TO anchor, standard canvas
      // angle (atan2). Convert to limb angle (0=down): a = PI/2 - atan2
      rope = Math.PI / 2 - o.ropeAngle;
      if (o.flip) rope = -rope;
    }
    const P = poseDef(pose, t, ph, vel, rope);
    const expr = o.expression || P.expr;
    const outfit = girl ? 'none' : (o.outfit || 'none');

    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    if (o.flip) ctx.scale(-1, 1);
    ctx.rotate((o.angle || 0) + P.tilt);
    ctx.scale(2 - P.squash > 1.12 ? 1.12 : 1 + (1 - P.squash) * .55, P.squash * P.stretch);
    ctx.translate(0, P.bob * u);
    ctx.lineJoin = 'round';

    const hipY = 0, shY = -21 * u;
    // tail (behind everything)
    drawTail(ctx, -8 * u, 2 * u, u, P, t, girl);
    // scarf ribbons (behind torso, above tail)
    if (!girl) drawScarf(ctx, -4 * u, shY - 1 * u, u, P, t, vel);

    const dark = c => c; // far limbs use darker palette below
    // far leg
    let j = limb(ctx, -4 * u, hipY + 2 * u, P.legF[0], 17 * u, 6.4 * u, 4.6 * u, PAL.fur, PAL.furD, '#5f340e', u);
    j = limb(ctx, j[0], j[1], P.legF[0] + P.legF[1], 16 * u, 4.4 * u, 3.4 * u, PAL.fur, PAL.furD, '#5f340e', u);
    foot(ctx, j[0], j[1], P.legF[0] + P.legF[1], u);
    // far arm (sleeve + forearm)
    const sleeve = girl ? [PAL.dressL, PAL.dress, PAL.dressD]
      : outfit === 'ninja' ? ['#374151', '#111827', '#000']
      : outfit === 'hawaiian' ? ['#2dd4bf', '#0d9488', '#115e59']
      : [PAL.suit, PAL.suitD, '#a85f06'];
    j = limb(ctx, -8 * u, shY + 2 * u, P.armF[0], 15 * u, 6.2 * u, 4.8 * u, sleeve[0], sleeve[1], sleeve[2], u);
    j = limb(ctx, j[0], j[1], P.armF[0] + P.armF[1], 14 * u, 4.2 * u, 3.3 * u, PAL.fur, PAL.furD, '#5f340e', u);
    hand(ctx, j[0], j[1], P.armF[0] + P.armF[1], u, P.gripF);

    // torso
    drawTorso(ctx, u, girl, outfit);
    if (outfit === 'hawaiian' && !girl) { // flower lei
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (.12 + i * .095);
        const lx = Math.cos(a) * 10.5 * u, ly = shY + 3 * u + Math.sin(a) * 12 * u;
        ellipse(ctx, lx, ly, 3.1 * u, 3.1 * u, 0, i % 2 ? '#fb7185' : '#fde68a', 'rgba(140,60,10,0.4)', 1 * u);
        ellipse(ctx, lx, ly, 1.2 * u, 1.2 * u, 0, '#fff7ed');
      }
    }

    // near leg: trouser thigh + fur shin (girl: fur both)
    const thigh = girl ? [PAL.furL, PAL.fur, PAL.furD]
      : outfit === 'ninja' ? ['#374151', '#111827', '#000']
      : outfit === 'hawaiian' ? ['#fda4af', '#fb7185', '#be123c']
      : [PAL.suitL, PAL.suit, PAL.suitD];
    j = limb(ctx, 5 * u, hipY + 2 * u, P.legN[0], 17 * u, 7 * u, 5.2 * u, thigh[0], thigh[1], thigh[2], u);
    if (!girl) ellipse(ctx, j[0], j[1], 5.6 * u, 4.2 * u, P.legN[0], thigh[0], PAL.outline, 1.2 * u); // rolled cuff
    j = limb(ctx, j[0], j[1], P.legN[0] + P.legN[1], 16 * u, 4.8 * u, 3.7 * u, PAL.furL, PAL.fur, PAL.furD, u);
    foot(ctx, j[0], j[1], P.legN[0] + P.legN[1], u);

    // head
    ctx.save();
    ctx.translate(3 * u, shY - 15 * u);
    ctx.rotate(P.head);
    drawHead(ctx, u, P, expr, girl, outfit, t, vel);
    ctx.restore();

    // scarf neck wrap (over torso, under chin)
    if (!girl) {
      ctx.beginPath();
      ctx.moveTo(-11 * u, shY - 4.5 * u);
      ctx.bezierCurveTo(-6 * u, shY + 4.5 * u, 8 * u, shY + 5.5 * u, 13 * u, shY - 3.5 * u);
      ctx.bezierCurveTo(8 * u, shY - 8.5 * u, -6 * u, shY - 9 * u, -11 * u, shY - 4.5 * u);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, -11 * u, shY - 9 * u, 13 * u, shY + 6 * u,
        [[0, PAL.scarfL], [.5, PAL.scarf], [1, PAL.scarfD]]);
      ctx.fill(); ctx.strokeStyle = 'rgba(3,70,80,0.55)';
      ctx.lineWidth = Math.max(1, 1.4 * u); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-8 * u, shY - 2 * u);
      ctx.bezierCurveTo(-2 * u, shY + 2.5 * u, 6 * u, shY + 2.5 * u, 10.5 * u, shY - 2.5 * u);
      ctx.strokeStyle = 'rgba(190,255,248,0.65)'; ctx.lineWidth = Math.max(1, 2 * u);
      ctx.lineCap = 'round'; ctx.stroke();
      // knot
      ellipse(ctx, -9.5 * u, shY - 3 * u, 4.2 * u, 3.6 * u, .5, PAL.scarfD, 'rgba(3,70,80,0.55)', 1.2 * u);
    }

    // near arm (in front)
    j = limb(ctx, 9 * u, shY + 2 * u, P.armN[0], 15 * u, 6.8 * u, 5.2 * u,
      girl ? PAL.dressL : sleeve[0] === PAL.suit ? PAL.suitL : sleeve[0],
      girl ? PAL.dress : sleeve[1], girl ? PAL.dressD : sleeve[2], u);
    if (!girl) ellipse(ctx, j[0], j[1], 5.8 * u, 4.4 * u, P.armN[0], PAL.suitL, PAL.outline, 1.2 * u); // cuff
    j = limb(ctx, j[0], j[1], P.armN[0] + P.armN[1], 14 * u, 4.6 * u, 3.6 * u, PAL.furL, PAL.fur, PAL.furD, u);
    hand(ctx, j[0], j[1], P.armN[0] + P.armN[1], u, P.gripN);
    if (pose === 'collect') { // banana in hand + sparkles
      ctx.save(); ctx.translate(j[0] + 6 * u, j[1] + 2 * u); ctx.rotate(-.7 + Math.sin(t * 7) * .15);
      ctx.beginPath();
      ctx.moveTo(0, -11 * u);
      ctx.bezierCurveTo(8 * u, -6 * u, 9 * u, 5 * u, 2 * u, 12 * u);
      ctx.bezierCurveTo(6.5 * u, 4 * u, 5 * u, -5 * u, -2.5 * u, -9.5 * u);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, -3 * u, -11 * u, 9 * u, 12 * u, [[0, '#fef08a'], [.55, '#facc15'], [1, '#ca8a04']]);
      ctx.fill(); ctx.strokeStyle = 'rgba(140,90,5,0.6)'; ctx.lineWidth = Math.max(1, 1.3 * u); ctx.stroke();
      ellipse(ctx, -1 * u, -11 * u, 2 * u, 2.6 * u, .4, '#65a30d');
      ctx.restore();
      for (let i = 0; i < 4; i++) {
        const a = t * 5 + i * TAU / 4;
        const sx = j[0] + Math.cos(a) * 15 * u, sy = j[1] + Math.sin(a) * 13 * u;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.5 * u); ctx.quadraticCurveTo(sx, sy, sx + 4.5 * u, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy + 4.5 * u); ctx.quadraticCurveTo(sx, sy, sx - 4.5 * u, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy - 4.5 * u);
        ctx.fillStyle = 'rgba(253,224,71,0.95)'; ctx.fill();
      }
    }
    ctx.restore();
  }

  window.MonkeyChar = {
    draw(ctx, opts) { drawChar(ctx, opts, false); },
    drawGirl(ctx, opts) { drawChar(ctx, opts, true); },
    poses: ['idle', 'run', 'reach', 'grab', 'hang', 'swing', 'release', 'fly', 'fall', 'dive', 'collect', 'land', 'dead'],
    outfits: ['none', 'sunglasses', 'mohawk', 'ninja', 'hawaiian'],
    expressions: ['grin', 'scared', 'dizzy', 'focus'],
  };
})();
