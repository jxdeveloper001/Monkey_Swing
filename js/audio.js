/* ============================================================
   MONKEY SWING — audio.js
   100% original, generated Web Audio music + SFX.
   No external files, no samples, no copied melodies: every
   note and sound below is synthesized live with oscillators,
   filtered noise and envelopes.

   Music: a 16-bar tropical loop in C major at 112 BPM
   (C–G–Am–F family), A/B sections — marimba melody + ukulele-
   style chord chops in A, kalimba melody + steel-drum arpeggio
   in B, warm bouncing bass, soft kick / woodblock / shaker /
   congas / guiro, a soft pad under everything, stereo placement
   per instrument, and a very occasional quiet bird chirp. A
   lookahead scheduler (25 ms timer, 0.12 s ahead) keeps timing
   sample-accurate and the loop seamless (34.3 s per loop).

   v3 additions: intensity layers (setIntensity 0..1 — title
   ~0.3, gameplay ~0.75; congas/16th-shaker/harmony fade in by
   layer, never abruptly), music ducking under big SFX,
   independent music/SFX mute, more SFX (buy/deny/equip/popup/
   worldIntro/magnet/dive/bounce/rockWarn/revive/...), auto-
   suspend when the tab hides, and an analyser tap for QA.

   Everything is guarded: if Web Audio is unavailable or init()
   has not run yet, every call is a safe no-op. Mute / volume
   state is owned and persisted by the game via the setters.

   API (window.MS.Audio):
     init() / resume()        create/resume ctx (call on a gesture)
     armGestureStart(el?)     one-shot pointer/key listener -> init+music
     startMusic() stopMusic() isPlaying()
     setIntensity(0..1) getIntensity()
     setMuted(b) isMuted()                master
     setMusicMuted(b) isMusicMuted()      music only
     setSfxMuted(b) isSfxMuted()          SFX only
     setVolume(v) setMusicVolume(v) setSfxVolume(v)   0..1 each
     getVolumes() -> {volume, musicVolume, sfxVolume, muted,
                      musicMuted, sfxMuted, intensity}
     sfx(name, opts?)  opts: volume/gain, combo (banana), speed/
                       intensity (whoosh/release/launch)
     sfxNames() -> [..]       duck(amount?, seconds?)
     analyser() -> AnalyserNode|null (QA level checks)
   ============================================================ */

window.MS = window.MS || {};

window.MS.Audio = (function () {
  'use strict';

  /* ---------------- state ---------------- */

  var ctx = null;            // AudioContext
  var master = null;         // master gain -> compressor -> destination
  var musicGain = null;      // user music volume
  var musicFade = null;      // start/stop fade (separate from user volume)
  var musicDuck = null;      // ducking under big SFX
  var sfxGain = null;        // user SFX volume
  var musicEcho = null;      // dotted-eighth feedback delay send (music)
  var sfxEcho = null;        // shorter, quieter delay send (musical SFX)
  var noiseBuffer = null;    // shared 2 s white-noise buffer

  var muted = false;
  var musicMuted = false;
  var sfxMuted = false;
  var volume = 1;            // 0..1 master
  var musicVolume = 0.8;     // 0..1
  var sfxVolume = 1;         // 0..1
  var intensity = 0.65;      // 0..1 arrangement layers (title low, play high)
  var analyserNode = null;   // QA tap on master
  var duckTimer = null;

  var musicPlaying = false;
  var schedulerTimer = null;
  var currentStep = 0;       // 16th-note step within the 16-bar loop
  var nextNoteTime = 0;

  var BPM = 112;
  var SECONDS_PER_16TH = 60 / BPM / 4;
  var STEPS_PER_BAR = 16;
  var BARS = 16;
  var TOTAL_STEPS = STEPS_PER_BAR * BARS;
  var LOOKAHEAD_MS = 25;
  var SCHEDULE_AHEAD = 0.12;

  var lastSfxAt = {};        // name -> ctx time of last play (throttling)

  /* ---------------- small helpers ---------------- */

  function clamp(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) return lo;
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function mtof(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // Smooth gain change (no clicks / zipper noise).
  function rampGain(param, value, timeConstant) {
    if (!ctx || !param) return;
    try {
      param.setTargetAtTime(value, ctx.currentTime, timeConstant || 0.03);
    } catch (e) { /* ignore */ }
  }

  function applyVolumes() {
    if (!ctx) return;
    rampGain(master.gain, muted ? 0 : volume * 0.9);
    rampGain(musicGain.gain, musicMuted ? 0 : musicVolume * 0.9);
    rampGain(sfxGain.gain, sfxMuted ? 0 : sfxVolume);
  }

  // Briefly dip the music under a big SFX so both stay clear.
  function duck(amount, seconds) {
    if (!ctx || !musicDuck) return;
    amount = amount == null ? 0.45 : clamp(amount, 0, 0.9);
    var now = ctx.currentTime;
    try {
      musicDuck.gain.cancelScheduledValues(now);
      musicDuck.gain.setTargetAtTime(1 - amount, now, 0.03);
      musicDuck.gain.setTargetAtTime(1, now + (seconds || 0.7), 0.22);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- context setup ---------------- */

  // A clean feedback-delay "jungle echo": delay -> lowpass -> feedback,
  // with a modest return into the owning bus. Returns the send node.
  function makeEcho(returnTo, delayTime, feedback, returnGain) {
    var send = ctx.createGain();
    var delay = ctx.createDelay(1);
    var damp = ctx.createBiquadFilter();
    var fb = ctx.createGain();
    var ret = ctx.createGain();

    delay.delayTime.value = delayTime;
    damp.type = 'lowpass';
    damp.frequency.value = 2800;
    damp.Q.value = 0.4;
    fb.gain.value = feedback;
    ret.gain.value = returnGain;

    send.connect(delay);
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);       // feedback loop, darkened each repeat
    delay.connect(ret);
    ret.connect(returnTo);
    return send;
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended' && ctx.resume) {
        try { ctx.resume(); } catch (e) { /* ignore */ }
      }
      return;
    }

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;         // no Web Audio: stay silent, never throw

    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
      return;
    }

    // Gentle glue compression so music + a burst of SFX never clips.
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 20;
    comp.ratio.value = 3;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);

    master = ctx.createGain();
    master.connect(comp);

    musicDuck = ctx.createGain();
    musicDuck.connect(master);

    musicFade = ctx.createGain();
    musicFade.gain.value = 0;            // startMusic() fades it in
    musicFade.connect(musicDuck);

    // QA tap: lets tests prove the loop is actually audible.
    try {
      analyserNode = ctx.createAnalyser();
      analyserNode.fftSize = 2048;
      master.connect(analyserNode);
    } catch (e) { analyserNode = null; }

    musicGain = ctx.createGain();
    musicGain.connect(musicFade);

    sfxGain = ctx.createGain();
    sfxGain.connect(master);

    // Dotted eighth at 112 BPM = 0.402 s; SFX get a shorter tail so
    // rapid banana pickups stay crisp.
    musicEcho = makeEcho(musicGain, (60 / BPM) * 0.75, 0.28, 0.20);
    sfxEcho = makeEcho(sfxGain, 0.27, 0.22, 0.14);

    // One shared noise buffer for shakers, leaves, whooshes, splashes.
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var data = noiseBuffer.getChannelData(0);
    for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    applyVolumes();

    // Hidden tab: suspend so the loop doesn't drain battery / drift;
    // visible again: resume if music was playing.
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (!ctx) return;
        try {
          if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
          else if (musicPlaying && ctx.state === 'suspended') ctx.resume();
        } catch (e) { /* ignore */ }
      });
    }

    if (ctx.state === 'suspended' && ctx.resume) {
      try { ctx.resume(); } catch (e) { /* ignore */ }
    }
  }

  // Opt-in: first pointer/key gesture anywhere starts audio + music.
  // The game already calls init()/startMusic() on input; this is for
  // menus/previews that want it without wiring their own handlers.
  var gestureArmed = false;
  function armGestureStart(el) {
    if (gestureArmed || typeof window === 'undefined') return;
    gestureArmed = true;
    var target = el || window;
    var go = function () {
      target.removeEventListener('pointerdown', go);
      target.removeEventListener('keydown', go);
      init(); startMusic();
    };
    target.addEventListener('pointerdown', go);
    target.addEventListener('keydown', go);
  }

  /* ---------------- synth primitives ---------------- */

  // One enveloped oscillator. Exponential decay (never to true 0).
  function tone(o) {
    var t = o.t;
    var dur = o.dur || 0.3;
    var attack = o.attack == null ? 0.004 : o.attack;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();

    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.freq), t);
    if (o.freqEnd && o.freqEnd !== o.freq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, o.freqEnd), t + (o.glide || dur));
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(o.dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return g;
  }

  // Filtered noise burst / sweep. `attack` can be long for a whoosh swell.
  function noise(o) {
    var t = o.t;
    var dur = o.dur || 0.15;
    var attack = o.attack == null ? 0.005 : o.attack;
    var src = ctx.createBufferSource();
    var filter = ctx.createBiquadFilter();
    var g = ctx.createGain();

    src.buffer = noiseBuffer;
    src.loop = true;

    filter.type = o.filter || 'bandpass';
    filter.Q.value = o.q == null ? 0.9 : o.q;
    filter.frequency.setValueAtTime(clamp(o.freq || 2000, 40, 16000), t);
    if (o.freqEnd && o.freqEnd !== o.freq) {
      filter.frequency.exponentialRampToValueAtTime(
        clamp(o.freqEnd, 40, 16000), t + dur);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(o.dest);
    // Random offset so repeated shakers / leaves never sound looped.
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return g;
  }

  // Route a note's output node to an echo send at `amount`.
  function sendEcho(node, echo, amount) {
    if (!echo || !amount) return;
    var g = ctx.createGain();
    g.gain.value = amount;
    node.connect(g);
    g.connect(echo);
  }

  /* ---------------- instruments ---------------- */

  // Struck / plucked pitched instruments, built from inharmonic partials
  // the way the real ones resonate. Higher partials die away first.
  var PLUCKS = {
    //          partials [ratio, level, wave]              ring  mallet
    marimba: { partials: [[1, 1, 'sine'], [4, 0.28, 'sine'], [9.8, 0.06, 'sine']], ring: 0.78, mallet: 0.14 },
    kalimba: { partials: [[1, 1, 'sine'], [3.9, 0.18, 'sine'], [8.2, 0.05, 'sine']], ring: 1.15, mallet: 0.07 },
    steel:   { partials: [[1, 1, 'sine'], [2, 0.45, 'sine'], [3.01, 0.22, 'sine'], [4.16, 0.10, 'sine']], ring: 1.0, mallet: 0.10 },
    chord:   { partials: [[1, 1, 'triangle'], [2, 0.20, 'sine']], ring: 0.32, mallet: 0 }
  };

  // Stereo placement where supported; plain connection otherwise.
  function panned(dest, pan) {
    if (!pan || !ctx.createStereoPanner) return dest;
    var p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -0.8, 0.8);
    p.connect(dest);
    return p;
  }

  function pluck(midi, t, vel, dest, echo, echoAmount, style, pan) {
    var spec = PLUCKS[style] || PLUCKS.marimba;
    var freq = mtof(midi);
    // High notes ring shorter than low ones, like real bars/tines.
    var ring = clamp(spec.ring - (midi - 72) * 0.014, 0.25, 1.4);

    var out = ctx.createGain();
    out.gain.value = 1;
    out.connect(panned(dest, pan));
    sendEcho(out, echo, echoAmount);

    for (var i = 0; i < spec.partials.length; i++) {
      var p = spec.partials[i];
      tone({
        type: p[2], freq: freq * p[0], t: t,
        dur: ring * (i === 0 ? 1 : (i === 1 ? 0.45 : 0.2)),
        peak: vel * p[1], dest: out, attack: 0.003
      });
    }
    if (spec.mallet) {
      noise({ t: t, dur: 0.03, peak: vel * spec.mallet, filter: 'bandpass',
              freq: 3200, q: 1.2, dest: out, attack: 0.002 });
    }
  }

  // Warm rounded bass: triangle body + sine octave so it still reads
  // on phone speakers, rolled off up top.
  function bassNote(midi, t, vel, dur) {
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    lp.Q.value = 0.5;
    lp.connect(musicGain);

    tone({ type: 'triangle', freq: mtof(midi), t: t, dur: dur || 0.5,
           peak: vel, dest: lp, attack: 0.01 });
    tone({ type: 'sine', freq: mtof(midi + 12), t: t, dur: (dur || 0.5) * 0.7,
           peak: vel * 0.45, dest: lp, attack: 0.01 });
  }

  // Soft hand-drum kick: a sine that drops in pitch, no click transient.
  function kick(t, vel) {
    tone({ type: 'sine', freq: 125, freqEnd: 56, glide: 0.11, t: t,
           dur: 0.24, peak: vel, dest: musicGain, attack: 0.003 });
  }

  // Woodblock: two short resonant pings. Also the UI click voice.
  function woodblock(t, vel, dest, base) {
    base = base || 760;
    tone({ type: 'sine', freq: base, freqEnd: base * 0.92, glide: 0.05, t: t,
           dur: 0.09, peak: vel, dest: dest, attack: 0.002 });
    tone({ type: 'sine', freq: base * 1.68, t: t, dur: 0.045,
           peak: vel * 0.5, dest: dest, attack: 0.002 });
  }

  function shaker(t, vel) {
    noise({ t: t, dur: 0.055, peak: vel, filter: 'highpass', freq: 6500,
            q: 0.7, dest: musicGain, attack: 0.004 });
  }

  // Ukulele-ish chord chop: chord tones strummed 8 ms apart, short ring.
  function chordChop(tones, t, vel) {
    for (var i = 0; i < tones.length; i++) {
      pluck(tones[i], t + i * 0.008, vel, musicGain, musicEcho, 0.15, 'chord');
    }
  }

  // Two tiny chirps, far away in the canopy. Rare and quiet by design.
  function birdChirp(t) {
    var base = 2300 + Math.random() * 700;
    for (var i = 0; i < 2; i++) {
      var at = t + i * 0.16;
      var out = tone({ type: 'sine', freq: base, freqEnd: base * 1.35,
                       glide: 0.06, t: at, dur: 0.11, peak: 0.028,
                       dest: musicGain, attack: 0.015 });
      sendEcho(out, musicEcho, 0.5);
    }
  }

  // Conga pair: pitched hand-drum thump + skin slap. hi = open tone.
  function conga(t, vel, hi, pan) {
    var dest = panned(musicGain, pan);
    tone({ type: 'sine', freq: hi ? 228 : 168, freqEnd: hi ? 172 : 128,
           glide: 0.07, t: t, dur: 0.20, peak: vel, dest: dest, attack: 0.003 });
    noise({ t: t, dur: 0.035, peak: vel * 0.5, filter: 'bandpass',
            freq: hi ? 1900 : 1400, q: 1.1, dest: dest, attack: 0.002 });
  }

  // Guiro scrape: short rasping noise strokes.
  function guiro(t, vel, pan) {
    var dest = panned(musicGain, pan);
    for (var i = 0; i < 3; i++) {
      noise({ t: t + i * 0.045, dur: 0.04, peak: vel * (1 - i * 0.22),
              filter: 'bandpass', freq: 2800 + i * 500, q: 2.2,
              dest: dest, attack: 0.006 });
    }
  }

  // Soft pad: detuned triangles through a lowpass, slow swell per bar.
  function padChord(tones, t, vel, dur) {
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.4;
    lp.connect(musicGain);
    tones.forEach(function (midi, i) {
      [-5, 5].forEach(function (cents) {
        var osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = mtof(midi + 12);
        osc.detune.value = cents;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vel, t + dur * 0.32);
        g.gain.setValueAtTime(vel, t + dur * 0.72);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.02);
        osc.connect(g); g.connect(lp);
        osc.start(t); osc.stop(t + dur * 1.05);
      });
    });
  }

  /* ---------------- the tune (original) ----------------
     C major, 112 BPM, 16 bars. A (bars 0-7): marimba lead over
     C–G–Am–F, then C–G–F–G with the phrase lifted an octave at
     its peak. B (bars 8-15): lower kalimba answer over Am–F–C–G
     twice, steel-drum arpeggio instead of chord chops, ending on
     G with a pickup note that resolves into bar 0 — seamless loop.
     The melody is C-pentatonic with chord tones (B over G, F over
     F) as colour, and it breathes: rests in every phrase.        */

  var PROGRESSION = [
    'C', 'G', 'Am', 'F',   'C', 'G', 'F', 'G',      // A
    'Am', 'F', 'C', 'G',   'Am', 'F', 'C', 'G'       // B
  ];

  var CHORDS = {
    C:  { root: 48, tones: [60, 64, 67], arp: [72, 76, 79, 84] },
    G:  { root: 43, tones: [59, 62, 67], arp: [71, 74, 79, 83] },
    Am: { root: 45, tones: [57, 60, 64], arp: [69, 72, 76, 81] },
    F:  { root: 41, tones: [57, 60, 65], arp: [69, 72, 77, 81] }
  };

  // Per bar: [16th step, MIDI note, velocity?]
  var MELODY = [
    // A — marimba
    [[0, 76], [4, 79], [6, 81], [10, 79], [12, 76]],                 // C
    [[0, 74], [4, 79], [8, 74], [14, 76, 0.17]],                     // G
    [[0, 81], [6, 79], [8, 76], [12, 74]],                           // Am
    [[0, 76], [4, 72], [10, 74], [12, 76]],                          // F
    [[0, 76], [4, 79], [6, 81], [8, 84, 0.27], [12, 81], [14, 79]],  // C  (peak)
    [[0, 83], [6, 81], [8, 79], [12, 74]],                           // G
    [[0, 81], [6, 79], [8, 76], [12, 74], [14, 76, 0.17]],           // F
    [[0, 74], [4, 71], [8, 74]],                                     // G  (rest / fill)
    // B — kalimba answer, then marimba returns
    [[0, 69], [4, 72], [8, 76], [12, 72]],                           // Am
    [[0, 77], [6, 76], [8, 72], [14, 74, 0.16]],                     // F
    [[0, 76], [4, 79], [8, 76], [12, 74]],                           // C
    [[0, 74], [8, 71], [12, 74]],                                    // G
    [[0, 76], [4, 81], [6, 79], [10, 76], [12, 81]],                 // Am
    [[0, 81], [6, 77], [8, 76], [12, 72]],                           // F
    [[0, 74], [4, 76], [8, 79], [12, 81]],                           // C  (climb)
    [[0, 79], [6, 74], [8, 71], [14, 74, 0.16]]                      // G  (pickup -> bar 0)
  ];

  function scheduleStep(step, t) {
    var bar = Math.floor(step / STEPS_PER_BAR);
    var s = step % STEPS_PER_BAR;
    var chord = CHORDS[PROGRESSION[bar]];
    var isB = bar >= 8;

    /* --- percussion: light, bouncy, never driving ---
       Intensity layers: <0.35 title-calm (kick/woodblock/shaker
       only), >=0.35 congas join, >=0.7 full (guiro, 16ths, harmony). */
    var full = intensity >= 0.7, mid = intensity >= 0.35;
    if (s === 0 || s === 8) kick(t, 0.22);
    if (isB && s === 10 && bar % 2 === 1) kick(t, 0.12);       // syncopation
    if (s === 4 || s === 12) woodblock(t, 0.11, musicGain);    // backbeat
    if (s === 14 && (bar === 7 || bar === 15)) {
      woodblock(t, 0.09, musicGain, 980);                      // turnaround tap
    }
    if (full && bar >= 4 && (s === 3 || s === 11)) {
      woodblock(t, 0.045, panned(musicGain, -0.35), 1180);    // clave-ish tick
    }
    if (s % 2 === 0) {
      shaker(t, s % 4 === 2 ? 0.055 : 0.032);                  // offbeat accent
    } else if (bar >= 12 && mid) {
      shaker(t, 0.016);                                        // 16ths only at the lift
    }
    if (mid) {
      // conga conversation: low answers high, rests keep it friendly
      if (s === 3) conga(t, 0.10, false, -0.3);
      if (s === 6) conga(t, 0.085, true, 0.3);
      if (s === 11) conga(t, 0.10, false, -0.3);
      if (s === 14 && bar % 2 === 1) conga(t, 0.09, true, 0.3);
    }
    if (full && isB && (s === 2 || s === 10)) guiro(t, 0.035, 0.45);

    /* --- pad: one soft swell per bar, under everything --- */
    if (s === 0) padChord(chord.tones, t, mid ? 0.016 : 0.020, STEPS_PER_BAR * SECONDS_PER_16TH);

    /* --- bass: root bounce with a fifth, turnaround at phrase ends --- */
    if (s === 0) bassNote(chord.root, t, 0.27, 0.55);
    if (s === 8) bassNote(chord.root, t, 0.23, 0.4);
    if (s === 10 && bar % 2 === 0) bassNote(chord.root + 7, t, 0.16, 0.3);
    if (full && isB && s === 6) bassNote(chord.root + 12, t, 0.11, 0.22);  // octave pop
    if (s === 14) {
      var turnaround = (bar === 7 || bar === 15);
      bassNote(turnaround ? chord.root + 7 : chord.root, t, 0.15, 0.28);
    }

    /* --- harmony: chord chops in A, steel-drum arpeggio in B --- */
    if (!isB) {
      if (s === 4 || s === 12) chordChop(chord.tones, t, 0.052);
      if (s === 14 && bar >= 4 && bar % 2 === 0) chordChop(chord.tones, t, 0.036);
      // A hint of steel drum in A's second half, offbeats only.
      if (bar >= 4 && (s === 6 || s === 14)) {
        pluck(chord.arp[s === 6 ? 2 : 3], t, 0.055, musicGain, musicEcho, 0.35, 'steel', 0.35);
      }
    } else if (s === 2 || s === 6 || s === 10 || s === 14) {
      var pattern = [0, 2, 1, 3];                              // rolling, not a ladder
      pluck(chord.arp[pattern[(s - 2) / 4]], t, 0.075,
            musicGain, musicEcho, 0.35, 'steel', [-0.4, 0.4, -0.2, 0.45][(s - 2) / 4]);
    }

    /* --- melody --- */
    var notes = MELODY[bar];
    for (var i = 0; i < notes.length; i++) {
      if (notes[i][0] === s) {
        var style = (bar >= 8 && bar < 12) ? 'kalimba' : 'marimba';
        pluck(notes[i][1], t, notes[i][2] || 0.24,
              musicGain, musicEcho, 0.3, style, (i % 2 ? 0.14 : -0.14));
        // final-lift harmony a third below, steel voice, very quiet
        if (full && bar >= 12) {
          pluck(notes[i][1] - 4, t + 0.012, 0.075,
                musicGain, musicEcho, 0.4, 'steel', 0.3);
        }
      }
    }

    /* --- canopy life: maybe, sometimes, quietly --- */
    if ((bar === 3 || bar === 11) && s === 14 && Math.random() < 0.4) {
      birdChirp(t);
    }
  }

  function scheduler() {
    if (!ctx || !musicPlaying) return;
    // A hidden tab throttles setInterval; if we fell far behind, resync
    // to now instead of firing a burst of catch-up notes.
    if (nextNoteTime < ctx.currentTime - 0.25) {
      nextNoteTime = ctx.currentTime + 0.06;
    }
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD) {
      scheduleStep(currentStep, nextNoteTime);
      nextNoteTime += SECONDS_PER_16TH;
      currentStep = (currentStep + 1) % TOTAL_STEPS;
    }
  }

  function startMusic() {
    init();                                   // safe before init()
    if (!ctx || musicPlaying) return;
    if (ctx.state === 'suspended' && ctx.resume) {
      try { ctx.resume(); } catch (e) { /* ignore */ }
    }
    musicPlaying = true;
    currentStep = 0;
    nextNoteTime = ctx.currentTime + 0.06;
    rampGain(musicFade.gain, 1, 0.12);        // gentle fade-in
    scheduler();
    schedulerTimer = setInterval(scheduler, LOOKAHEAD_MS);
  }

  function stopMusic() {
    musicPlaying = false;
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    if (ctx && musicFade) rampGain(musicFade.gain, 0, 0.09);
  }

  /* ---------------- SFX ---------------- */

  // Minimum seconds between identical sounds, so a banana trail or a
  // fast swing can never turn into a buzz. Banana: ~12/sec at most.
  var THROTTLE = {
    banana: 1 / 12, whoosh: 0.25, grab: 0.07, release: 0.08,
    jump: 0.08, land: 0.1, click: 0.03, fall: 0.6, hurt: 0.15,
    splash: 0.2, launch: 0.15, bigBanana: 0.1, powerup: 0.15,
    mission: 0.3, best: 0.3, gameover: 0.5,
    buy: 0.12, deny: 0.18, equip: 0.12, popup: 0.15, countTick: 0.05,
    worldIntro: 0.8, magnet: 0.3, dive: 0.3, bounce: 0.15,
    rockWarn: 0.5, revive: 0.4, sliderTick: 0.04, hover: 0.05, unlock: 0.3
  };

  // Sounds big enough to dip the music for a moment.
  var DUCKS = { gameover: 0.5, best: 0.55, mission: 0.45, powerup: 0.35,
                worldIntro: 0.5, revive: 0.45, launch: 0.35 };

  // opts.speed may arrive as 0..1, units/sec, or px/sec — accept all.
  function speedAmount(opts) {
    if (opts.intensity != null) return clamp(opts.intensity, 0, 1);
    var v = Number(opts.speed);
    if (!isFinite(v) || v <= 0) return 0.55;
    if (v <= 1) return v;
    if (v <= 30) return clamp(v / 30, 0, 1);
    return clamp(v / 1200, 0, 1);
  }

  // Air rushing past: band-passed noise that swells and sweeps.
  function whooshSound(t, amount, vel, dur) {
    noise({
      t: t, dur: dur, peak: vel * (0.35 + amount * 0.65),
      filter: 'bandpass', q: 1.1,
      freq: 350 + amount * 500,
      freqEnd: 1400 + amount * 2200,
      dest: sfxGain, attack: dur * 0.35
    });
  }

  // Leaf / foliage rustle.
  function leaves(t, vel, dur) {
    noise({ t: t, dur: dur || 0.14, peak: vel, filter: 'highpass',
            freq: 3800, q: 0.6, dest: sfxGain, attack: 0.008 });
    noise({ t: t + 0.02, dur: (dur || 0.14) * 0.8, peak: vel * 0.7,
            filter: 'bandpass', freq: 2400, q: 0.8, dest: sfxGain, attack: 0.01 });
  }

  // A little run of plucked notes: [[midi, offsetSeconds, velocity?], ...]
  function phrase(notes, t, vel, style) {
    for (var i = 0; i < notes.length; i++) {
      pluck(notes[i][0], t + notes[i][1], (notes[i][2] || 1) * vel,
            sfxGain, sfxEcho, 0.35, style || 'marimba');
    }
  }

  var SFX = {

    // Hands on the vine: a soft thwip, the vine going taut, leaves.
    grab: function (t, v) {
      noise({ t: t, dur: 0.09, peak: 0.16 * v, filter: 'bandpass', q: 1.4,
              freq: 850, freqEnd: 2300, dest: sfxGain, attack: 0.004 });
      tone({ type: 'triangle', freq: 132, freqEnd: 196, glide: 0.09, t: t,
             dur: 0.16, peak: 0.13 * v, dest: sfxGain, attack: 0.005 });
      leaves(t + 0.01, 0.07 * v, 0.13);
    },

    // Letting go: vine springs back, air takes over.
    release: function (t, v, opts) {
      tone({ type: 'triangle', freq: 170, freqEnd: 330, glide: 0.13, t: t,
             dur: 0.18, peak: 0.09 * v, dest: sfxGain, attack: 0.004 });
      whooshSound(t + 0.02, speedAmount(opts), 0.16 * v, 0.32);
    },

    whoosh: function (t, v, opts) {
      var a = speedAmount(opts);
      whooshSound(t, a, 0.20 * v, 0.26 + a * 0.18);
    },

    // Bright two-note coin pluck. A combo climbs a pentatonic ladder,
    // so a long trail sings upward and never sounds out of key.
    banana: function (t, v, opts) {
      var ladder = [0, 2, 4, 7, 9, 12, 14, 16, 19];
      var combo = Math.max(0, Math.floor(Number(opts.combo) || 0));
      var step = ladder[Math.min(Math.max(combo - 1, 0), ladder.length - 1)];
      var base = 79 + step;                                  // from G5
      pluck(base, t, 0.17 * v, sfxGain, sfxEcho, 0.3, 'steel');
      pluck(base + 7, t + 0.055, 0.15 * v, sfxGain, sfxEcho, 0.35, 'steel');
    },

    bigBanana: function (t, v) {
      phrase([[79, 0], [84, 0.06], [88, 0.12], [91, 0.18, 1.1]], t, 0.17 * v, 'steel');
      pluck(72, t, 0.12 * v, sfxGain, sfxEcho, 0.3, 'marimba');
      leaves(t, 0.04 * v, 0.1);
    },

    // A springy little boing off a branch.
    jump: function (t, v) {
      tone({ type: 'triangle', freq: 245, freqEnd: 490, glide: 0.14, t: t,
             dur: 0.2, peak: 0.14 * v, dest: sfxGain, attack: 0.005 });
      tone({ type: 'sine', freq: 490, freqEnd: 980, glide: 0.14, t: t,
             dur: 0.16, peak: 0.05 * v, dest: sfxGain, attack: 0.005 });
      leaves(t, 0.05 * v, 0.1);
    },

    // Descending whistle — quiet and throttled hard; use sparingly.
    fall: function (t, v) {
      tone({ type: 'sine', freq: 1320, freqEnd: 520, glide: 0.55, t: t,
             dur: 0.6, peak: 0.045 * v, dest: sfxGain, attack: 0.03 });
    },

    // Soft thump into foliage / ground.
    land: function (t, v) {
      tone({ type: 'sine', freq: 118, freqEnd: 62, glide: 0.1, t: t,
             dur: 0.22, peak: 0.22 * v, dest: sfxGain, attack: 0.004 });
      leaves(t, 0.09 * v, 0.18);
    },

    click: function (t, v) {
      woodblock(t, 0.16 * v, sfxGain, 820);
    },

    // The tune's own voice, walking gently downhill. Sad, not punishing.
    gameover: function (t, v) {
      phrase([[81, 0], [79, 0.19], [76, 0.38], [74, 0.57], [72, 0.82, 1.1]],
             t, 0.20 * v, 'marimba');
      pluck(48, t + 0.82, 0.16 * v, sfxGain, sfxEcho, 0.25, 'marimba');
      pluck(64, t + 0.82, 0.10 * v, sfxGain, sfxEcho, 0.25, 'kalimba');
    },

    powerup: function (t, v) {
      phrase([[72, 0], [76, 0.07], [79, 0.14], [84, 0.21], [88, 0.30, 1.1]],
             t, 0.16 * v, 'steel');
      noise({ t: t, dur: 0.4, peak: 0.035 * v, filter: 'highpass', freq: 7000,
              q: 0.7, dest: sfxGain, attack: 0.12 });       // sparkle air
    },

    // Low thud with a dull knock — felt, never harsh.
    hurt: function (t, v) {
      tone({ type: 'sine', freq: 104, freqEnd: 54, glide: 0.12, t: t,
             dur: 0.28, peak: 0.28 * v, dest: sfxGain, attack: 0.004 });
      noise({ t: t, dur: 0.1, peak: 0.10 * v, filter: 'lowpass', freq: 700,
              q: 0.7, dest: sfxGain, attack: 0.003 });
      woodblock(t, 0.07 * v, sfxGain, 340);
    },

    mission: function (t, v) {
      phrase([[72, 0], [76, 0.09], [79, 0.18], [81, 0.27], [84, 0.40, 1.15]],
             t, 0.18 * v, 'marimba');
      pluck(60, t + 0.40, 0.11 * v, sfxGain, sfxEcho, 0.3, 'kalimba');
    },

    // River landing: a low wash, then droplets.
    splash: function (t, v) {
      noise({ t: t, dur: 0.5, peak: 0.22 * v, filter: 'lowpass', q: 0.6,
              freq: 2600, freqEnd: 420, dest: sfxGain, attack: 0.012 });
      noise({ t: t, dur: 0.18, peak: 0.08 * v, filter: 'highpass', freq: 3500,
              q: 0.6, dest: sfxGain, attack: 0.006 });
      [0.10, 0.18, 0.27].forEach(function (offset, i) {
        tone({ type: 'sine', freq: 480 + i * 130, freqEnd: 900 + i * 180,
               glide: 0.05, t: t + offset, dur: 0.09, peak: 0.05 * v,
               dest: sfxGain, attack: 0.004 });
      });
    },

    // A big send-off: spring, rising notes, lots of air.
    launch: function (t, v, opts) {
      tone({ type: 'triangle', freq: 150, freqEnd: 440, glide: 0.22, t: t,
             dur: 0.3, peak: 0.13 * v, dest: sfxGain, attack: 0.005 });
      phrase([[67, 0.02, 0.8], [72, 0.09, 0.9], [79, 0.16]], t, 0.13 * v, 'marimba');
      whooshSound(t + 0.04, Math.max(0.7, speedAmount(opts)), 0.22 * v, 0.55);
      leaves(t, 0.08 * v, 0.2);
    },

    // New best: the mission arpeggio with a crown on it.
    best: function (t, v) {
      phrase([[72, 0], [76, 0.09], [79, 0.18], [84, 0.27],
              [88, 0.38], [91, 0.52, 1.15]], t, 0.18 * v, 'steel');
      phrase([[60, 0.52, 0.7], [64, 0.52, 0.7], [67, 0.52, 0.7], [72, 0.52, 0.8]],
             t, 0.15 * v, 'marimba');
      woodblock(t + 0.52, 0.08 * v, sfxGain, 980);
    },

    /* ---- v3 additions ---- */

    // Shop purchase: banana coins tumbling into the bank + a thunk.
    buy: function (t, v) {
      phrase([[84, 0], [88, 0.05], [91, 0.10], [96, 0.16, 1.1]], t, 0.15 * v, 'steel');
      woodblock(t + 0.02, 0.10 * v, sfxGain, 620);
      leaves(t, 0.03 * v, 0.08);
    },

    // Can't afford / locked: two soft low knocks, never a harsh buzz.
    deny: function (t, v) {
      woodblock(t, 0.14 * v, sfxGain, 300);
      woodblock(t + 0.13, 0.12 * v, sfxGain, 260);
      tone({ type: 'triangle', freq: 196, freqEnd: 165, glide: 0.16, t: t,
             dur: 0.22, peak: 0.07 * v, dest: sfxGain, attack: 0.006 });
    },

    // Outfit equip: fabric zip + happy click.
    equip: function (t, v) {
      noise({ t: t, dur: 0.16, peak: 0.07 * v, filter: 'bandpass', q: 2.4,
              freq: 900, freqEnd: 3400, dest: sfxGain, attack: 0.03 });
      phrase([[76, 0.10], [84, 0.16]], t, 0.13 * v, 'kalimba');
    },

    // Panel / popup opens: soft pop with a marimba hello.
    popup: function (t, v) {
      tone({ type: 'sine', freq: 320, freqEnd: 640, glide: 0.09, t: t,
             dur: 0.14, peak: 0.12 * v, dest: sfxGain, attack: 0.004 });
      pluck(79, t + 0.05, 0.10 * v, sfxGain, sfxEcho, 0.3, 'marimba');
    },

    // Bank count-up tick (call per step; throttled to 20/s).
    countTick: function (t, v) {
      pluck(88, t, 0.055 * v, sfxGain, sfxEcho, 0.2, 'steel');
    },

    sliderTick: function (t, v) {
      woodblock(t, 0.05 * v, sfxGain, 1050);
    },

    hover: function (t, v) {
      woodblock(t, 0.035 * v, sfxGain, 940);
    },

    // World intro card: rising rainbow arpeggio + shimmer.
    worldIntro: function (t, v) {
      phrase([[72, 0], [76, 0.11], [79, 0.22], [84, 0.33], [88, 0.44], [91, 0.58, 1.1]],
             t, 0.16 * v, 'steel');
      phrase([[60, 0.58, 0.7], [64, 0.58, 0.7], [67, 0.58, 0.7]], t, 0.13 * v, 'marimba');
      noise({ t: t + 0.1, dur: 0.9, peak: 0.028 * v, filter: 'highpass', freq: 7500,
              q: 0.7, dest: sfxGain, attack: 0.3 });
    },

    // Magnet pickup: wobbly magnetic hum sweep.
    magnet: function (t, v) {
      tone({ type: 'sine', freq: 220, freqEnd: 440, glide: 0.35, t: t,
             dur: 0.45, peak: 0.10 * v, dest: sfxGain, attack: 0.02 });
      tone({ type: 'sine', freq: 331, freqEnd: 662, glide: 0.35, t: t,
             dur: 0.45, peak: 0.06 * v, dest: sfxGain, attack: 0.02 });
      phrase([[84, 0.18], [88, 0.26], [91, 0.34]], t, 0.10 * v, 'steel');
    },

    // Dive: air rushing downward, pitch of the wind falling.
    dive: function (t, v, opts) {
      var a = Math.max(0.55, speedAmount(opts));
      noise({ t: t, dur: 0.5, peak: 0.20 * v, filter: 'bandpass', q: 1.2,
              freq: 1600 + a * 1400, freqEnd: 500, dest: sfxGain, attack: 0.06 });
    },

    // Spiky-plant bounce: springy boing upward.
    bounce: function (t, v) {
      tone({ type: 'triangle', freq: 180, freqEnd: 720, glide: 0.20, t: t,
             dur: 0.32, peak: 0.16 * v, dest: sfxGain, attack: 0.004 });
      tone({ type: 'sine', freq: 360, freqEnd: 1080, glide: 0.20, t: t,
             dur: 0.26, peak: 0.06 * v, dest: sfxGain, attack: 0.004 });
      leaves(t, 0.08 * v, 0.16);
    },

    // Falling-rock telegraph: low rumble + pebble ticks.
    rockWarn: function (t, v) {
      noise({ t: t, dur: 0.55, peak: 0.10 * v, filter: 'lowpass', q: 0.8,
              freq: 320, freqEnd: 140, dest: sfxGain, attack: 0.08 });
      [0.05, 0.22, 0.40].forEach(function (off, i) {
        woodblock(t + off, (0.05 + i * 0.02) * v, sfxGain, 420 - i * 60);
      });
    },

    // Continue / revive: back-from-the-brink jingle.
    revive: function (t, v) {
      phrase([[67, 0], [72, 0.09], [76, 0.18], [79, 0.27], [84, 0.40, 1.15]],
             t, 0.17 * v, 'marimba');
      whooshSound(t, 0.7, 0.14 * v, 0.4);
      leaves(t + 0.05, 0.06 * v, 0.2);
    },

    // New outfit / upgrade unlocked.
    unlock: function (t, v) {
      phrase([[79, 0], [84, 0.08], [88, 0.16], [91, 0.26, 1.1], [96, 0.38, 1.1]],
             t, 0.15 * v, 'steel');
      noise({ t: t, dur: 0.5, peak: 0.03 * v, filter: 'highpass', freq: 8000,
              q: 0.7, dest: sfxGain, attack: 0.1 });
    }
  };

  function sfx(name, opts) {
    if (!ctx || !SFX[name]) return;          // not ready / unknown: silence
    opts = opts || {};

    var now = ctx.currentTime;
    var gap = THROTTLE[name] || 0;
    if (lastSfxAt[name] != null && now - lastSfxAt[name] < gap) return;
    lastSfxAt[name] = now;

    if (ctx.state === 'suspended' && ctx.resume) {
      try { ctx.resume(); } catch (e) { /* ignore */ }
    }

    var v = opts.volume != null ? clamp(opts.volume, 0, 1.5)
          : opts.gain != null ? clamp(opts.gain, 0, 1.5) : 1;
    if (v <= 0) return;

    try {
      if (DUCKS[name]) duck(DUCKS[name], 0.8);
      SFX[name](now + 0.001, v, opts);
    } catch (e) { /* a sound must never break the game */ }
  }

  /* ---------------- public interface ---------------- */

  return {
    init: init,
    resume: init,
    armGestureStart: armGestureStart,

    startMusic: startMusic,
    stopMusic: stopMusic,
    isPlaying: function () { return musicPlaying; },

    setIntensity: function (v) { intensity = clamp(v, 0, 1); },
    getIntensity: function () { return intensity; },
    duck: duck,
    analyser: function () { return analyserNode; },
    sfxNames: function () { return Object.keys(SFX); },

    setMuted: function (m) {
      muted = !!m;
      applyVolumes();
    },

    setVolume: function (v) {
      volume = clamp(v, 0, 1);
      applyVolumes();
    },

    setMusicVolume: function (v) {
      musicVolume = clamp(v, 0, 1);
      applyVolumes();
    },

    setSfxVolume: function (v) {
      sfxVolume = clamp(v, 0, 1);
      applyVolumes();
    },

    setMusicMuted: function (m) { musicMuted = !!m; applyVolumes(); },
    setSfxMuted: function (m) { sfxMuted = !!m; applyVolumes(); },
    isMusicMuted: function () { return musicMuted; },
    isSfxMuted: function () { return sfxMuted; },

    getVolumes: function () {
      return { volume: volume, musicVolume: musicVolume, sfxVolume: sfxVolume,
               muted: muted, musicMuted: musicMuted, sfxMuted: sfxMuted,
               intensity: intensity };
    },

    sfx: sfx,

    isMuted: function () { return muted; }
  };
})();
