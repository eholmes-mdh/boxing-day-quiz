// An original, festive game-show theme and a tick-tock clock, made in the browser (no audio files).
(function () {
  const BPM = 132, STEP = 60 / BPM / 4; // sixteenth notes
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // chords per bar: [bass root, triad]
  const CH = {
    C: [36, [60, 64, 67]], Am: [45, [57, 60, 64]], F: [41, [57, 60, 65]], G: [43, [55, 59, 62]],
    Dm: [38, [57, 62, 65]], G7: [43, [55, 59, 65]], E7: [40, [56, 59, 62]]
  };
  const BARS = ['C', 'Am', 'F', 'G', 'C', 'E7', 'F', 'G7'];
  // melody per bar: [step, midi, length in steps]
  const MEL = [
    [[0, 76, 2], [2, 79, 2], [4, 84, 4], [8, 83, 2], [10, 81, 2], [12, 79, 4]],
    [[0, 81, 2], [2, 84, 2], [4, 88, 4], [8, 86, 2], [10, 84, 2], [12, 81, 4]],
    [[0, 77, 2], [2, 81, 2], [4, 84, 2], [6, 81, 2], [8, 86, 4], [12, 84, 4]],
    [[0, 83, 2], [2, 86, 2], [4, 91, 6], [10, 89, 2], [12, 86, 2], [14, 83, 2]],
    [[0, 84, 3], [3, 84, 1], [4, 88, 2], [6, 91, 2], [8, 88, 4], [12, 84, 4]],
    [[0, 83, 3], [3, 83, 1], [4, 86, 2], [6, 88, 2], [8, 86, 4], [12, 80, 4]],
    [[0, 89, 2], [2, 88, 2], [4, 86, 2], [6, 84, 2], [8, 81, 4], [12, 86, 4]],
    [[0, 79, 2], [2, 83, 2], [4, 86, 2], [6, 89, 2], [8, 91, 4], [13, 79, 1], [14, 83, 1], [15, 86, 1]]
  ];

  let c = null, out = null, timer = null, next = 0, step = 0, noiseBuf = null;

  function voice(f, t, len, type, vol, filt) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    let tail = g;
    if (filt) { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = filt; g.connect(b); tail = b; }
    o.connect(g); tail.connect(out); o.start(t); o.stop(t + len + 0.05);
  }
  function hit(t, len, vol, type, freq, q) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q || 0.8;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + len);
  }
  function kick(t) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
  }

  function play(n, t) {
    const bar = Math.floor(n / 16) % BARS.length, s = n % 16;
    const [root, triad] = CH[BARS[bar]];
    // drums and sleigh bells
    if (s % 4 === 0) kick(t);
    if (s === 4 || s === 12) hit(t, 0.16, 0.22, 'bandpass', 1800, 0.7);
    if (s % 2 === 0) hit(t, 0.04, 0.05, 'highpass', 8000);
    else hit(t, 0.07, 0.035, 'highpass', 6500);
    // bouncy bass
    const b = { 0: 0, 3: 12, 6: 7, 8: 0, 10: 12, 14: 7 }[s];
    if (b != null) voice(hz(root + b), t, STEP * 1.8, 'triangle', 0.32);
    // off-beat chord stabs
    if (s === 2 || s === 6 || s === 10 || s === 14) triad.forEach((m) => voice(hz(m), t, 0.13, 'square', 0.035, 2400));
    // bell melody with a sparkle overtone
    MEL[bar].forEach(([at, m, len]) => {
      if (at !== s) return;
      voice(hz(m), t, STEP * len + 0.25, 'sine', 0.16);
      voice(hz(m) * 2, t, 0.35, 'sine', 0.035);
      voice(hz(m) * 3.01, t, 0.12, 'triangle', 0.02);
    });
  }

  function start(ctx, volume) {
    if (!ctx || timer) return;
    c = ctx;
    if (c.state === 'suspended') c.resume();
    out = c.createGain(); out.gain.setValueAtTime(0, c.currentTime);
    out.gain.linearRampToValueAtTime(volume == null ? 0.5 : volume, c.currentTime + 1.2);
    out.connect(c.destination);
    next = c.currentTime + 0.1; step = 0;
    timer = setInterval(() => {
      while (next < c.currentTime + 0.15) { play(step++, next); next += STEP; }
    }, 25);
  }
  function stop() {
    if (!timer) return;
    clearInterval(timer); timer = null;
    const g = out, t = c.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.8);
    setTimeout(() => g.disconnect(), 1200);
  }

  // clock: alternating tick and tock, sharper in the last five seconds, a horn when time runs out
  function clock(ctx, n, urgent, delay) {
    if (!ctx) return;
    try { if (ctx.state === 'suspended' && !(ctx instanceof (window.OfflineAudioContext || Object))) ctx.resume(); } catch (e) {}
    const t = ctx.currentTime + (delay || 0), tick = n % 2 === 0;
    const wood = (f, vol) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), b = ctx.createBiquadFilter();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.05);
      b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 3;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(b); b.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.1);
    };
    if (urgent) wood(tick ? 1900 : 1500, 0.9); else wood(tick ? 1500 : 1050, 0.6);
  }
  function timeUp(ctx, delay) {
    if (!ctx) return;
    const t = ctx.currentTime + (delay || 0);
    [0, 0.22].forEach((d) => [196, 247, 294].forEach((f) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), b = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f; b.type = 'lowpass'; b.frequency.value = 1400;
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.07, t + d + 0.02); g.gain.setValueAtTime(0.07, t + d + 0.14); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
      o.connect(b); b.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.25);
    }));
  }

  // render the loop into an offline context (used for previews and tests)
  function render(ctx, loops) {
    c = ctx; out = c.createGain(); out.gain.value = 0.5; out.connect(c.destination);
    for (let n = 0; n < 16 * BARS.length * (loops || 1); n++) play(n, 0.05 + n * STEP);
  }

  // whoosh as a player flies in, and a bright 'ta-da' sparkle as they land
  function whoosh(ctx) {
    if (!ctx) return;
    const t = ctx.currentTime, len = 0.55;
    const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3200, t + len * 0.8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(t); s.stop(t + len);
  }
  function sparkle(ctx) {
    if (!ctx) return;
    const t = ctx.currentTime;
    [84, 88, 91, 96].forEach((m, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = t + i * 0.06;
      o.type = 'sine'; o.frequency.value = hz(m);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.12, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.55);
    });
  }

  // a punchy 'boom' for each word slamming in
  function thump(ctx, big) {
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(big ? 160 : 120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    g.gain.setValueAtTime(big ? 0.9 : 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.6 : 0.3));
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.7);
    const n = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const f = ctx.createBiquadFilter(), ng = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 1800; ng.gain.value = big ? 0.35 : 0.22;
    n.buffer = b; n.connect(f); f.connect(ng); ng.connect(ctx.destination); n.start(t);
  }

  // stadium air horn plus a crowd roar for goal alerts
  function goal(ctx) {
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 0.55, 1.1].forEach((d, i) => [233, 293, 349].forEach((f) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), b = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * (i === 2 ? 1.12 : 1), t + d);
      b.type = 'lowpass'; b.frequency.value = 2200;
      const len = i === 2 ? 0.9 : 0.4;
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.08, t + d + 0.03); g.gain.setValueAtTime(0.08, t + d + len - 0.08); g.gain.linearRampToValueAtTime(0, t + d + len);
      o.connect(b); b.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + len + 0.05);
    }));
    const len = 4.5, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), dd = buf.getChannelData(0);
    for (let i = 0; i < dd.length; i++) dd[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.6); g.gain.setValueAtTime(0.35, t + 2.5); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(t); s.stop(t + len);
  }

  window.MUSIC = { start, stop, clock, timeUp, render, whoosh, sparkle, thump, goal, playing: () => !!timer };
})();
