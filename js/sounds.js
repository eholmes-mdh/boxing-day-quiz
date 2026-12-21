// Buzzer sounds, made in the browser (no audio files). Each player can claim one.
(function () {
  let shared = null;
  function ctx() {
    try {
      if (!shared) shared = new (window.AudioContext || window.webkitAudioContext)();
      if (shared.state === 'suspended') shared.resume();
    } catch (e) { shared = null; }
    return shared;
  }

  // One oscillator with an envelope, optional pitch path, vibrato and filter
  function osc(c, o) {
    const t = c.currentTime + (o.at || 0), d = o.dur;
    const n = c.createOscillator(), g = c.createGain();
    n.type = o.type || 'sine';
    const path = o.path || [[0, o.f]];
    n.frequency.setValueAtTime(path[0][1], t);
    path.slice(1).forEach(([p, f]) => n.frequency.linearRampToValueAtTime(f, t + p * d));
    if (o.vib) {
      const l = c.createOscillator(), lg = c.createGain();
      l.frequency.value = o.vib[0]; lg.gain.setValueAtTime(o.vib[1], t);
      if (o.vib[2]) lg.gain.linearRampToValueAtTime(0, t + d);
      l.connect(lg); lg.connect(n.frequency); l.start(t); l.stop(t + d + 0.05);
    }
    const v = o.vol == null ? 0.2 : o.vol, a = o.attack || 0.012;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    if (o.hold) g.gain.setValueAtTime(v, t + d * o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    let tail = g;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = o.filter[0]; f.frequency.value = o.filter[1]; if (o.filter[2]) f.Q.value = o.filter[2];
      if (o.sweep) { f.frequency.setValueAtTime(o.sweep[0], t); o.sweep.slice(1).forEach((x, i, arr) => f.frequency.linearRampToValueAtTime(x, t + d * (i + 1) / arr.length)); }
      g.connect(f); tail = f;
    }
    n.connect(g); tail.connect(c.destination);
    n.start(t); n.stop(t + d + 0.05);
  }
  function noise(c, o) {
    const t = c.currentTime + (o.at || 0), d = o.dur;
    const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * d)), c.sampleRate), data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = o.filter[0]; f.frequency.value = o.filter[1]; f.Q.value = o.filter[2] || 1;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol || 0.1, t + (o.attack || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); s.stop(t + d);
  }

  const SOUNDS = [
    { id: 'buzzer', name: 'Game show buzzer', play: (c) => [[110, 'sawtooth'], [164, 'square'], [220, 'sawtooth']].forEach(([f, type]) => osc(c, { f, type, dur: 0.8, vol: 0.13, hold: 0.68, filter: ['lowpass', 2200] })) },
    { id: 'ahooga', name: 'Old car horn', play: (c) => [1, 1.012].forEach((k) => osc(c, { type: 'sawtooth', dur: 0.9, vol: 0.14, hold: 0.8, path: [[0, 170 * k], [0.4, 330 * k], [0.55, 330 * k], [1, 285 * k]], vib: [7, 6], filter: ['lowpass', 1400], sweep: [500, 1600, 1400, 700] })) },
    { id: 'clown', name: 'Clown horn', play: (c) => [0, 0.24].forEach((at) => [440, 554].forEach((f) => osc(c, { at, type: 'square', dur: 0.2, vol: 0.1, hold: 0.5, path: [[0, f * 1.06], [1, f * 0.94]], filter: ['bandpass', 1100, 1.5] }))) },
    { id: 'duck', name: 'Duck quack', play: (c) => [0, 0.26].forEach((at) => osc(c, { at, type: 'sawtooth', dur: 0.2, vol: 0.22, path: [[0, 720], [1, 480]], filter: ['bandpass', 1300, 4], sweep: [900, 1500, 1000] })) },
    { id: 'bike', name: 'Bicycle bell', play: (c) => [0, 0.17].forEach((at) => [[2350, .14], [3310, .08], [4700, .04]].forEach(([f, v]) => osc(c, { at, f, dur: 0.7, vol: v, attack: 0.003, vib: [32, 18] }))) },
    { id: 'slide', name: 'Slide whistle', play: (c) => osc(c, { dur: 0.85, vol: 0.2, hold: 0.85, path: [[0, 480], [0.5, 1650], [1, 700]], vib: [6, 25] }) },
    { id: 'moo', name: 'Cow moo', play: (c) => [1, 1.5].forEach((k) => osc(c, { type: 'sawtooth', dur: 1.3, vol: k === 1 ? 0.22 : 0.06, attack: 0.15, hold: 0.7, path: [[0, 150 * k], [0.3, 140 * k], [1, 108 * k]], vib: [4.5, 3], filter: ['lowpass', 600], sweep: [250, 900, 700, 300] })) },
    { id: 'train', name: 'Steam train', play: (c) => [0, 0.55].forEach((at) => { [523, 659, 784].forEach((f) => osc(c, { at, f, type: 'triangle', dur: 0.5, vol: 0.09, attack: 0.05, hold: 0.75, path: [[0, f], [0.8, f], [1, f * 0.94]] })); noise(c, { at, dur: 0.5, vol: 0.05, filter: ['bandpass', 1800, 2] }); }) },
    { id: 'doorbell', name: 'Ding-dong doorbell', play: (c) => [[0, 659.25], [0.45, 523.25]].forEach(([at, f]) => { osc(c, { at, f, dur: 1.1, vol: 0.22, attack: 0.004 }); osc(c, { at, f: f * 2.76, dur: 0.4, vol: 0.04, attack: 0.004 }); }) },
    { id: 'boing', name: 'Cartoon boing', play: (c) => osc(c, { type: 'triangle', dur: 0.75, vol: 0.28, path: [[0, 140], [0.35, 520], [1, 420]], vib: [18, 90, 1] }) },
    { id: 'airhorn', name: 'Air horn', play: (c) => [[0, 0.16], [0.21, 0.16], [0.42, 0.6]].forEach(([at, dur]) => [466, 587, 698].forEach((f) => osc(c, { at, dur, f, type: 'sawtooth', vol: 0.07, attack: 0.01, hold: 0.85, filter: ['lowpass', 3200] }))) },
    { id: 'sleigh', name: 'Sleigh bells', play: (c) => [0, .09, .18, .27, .36, .45, .54, .63].forEach((at, i) => { noise(c, { at, dur: 0.12, vol: 0.12, filter: ['highpass', 6500] }); osc(c, { at, f: 3000 + (i % 3) * 600, dur: 0.25, vol: 0.05, attack: 0.002 }); }) },
    { id: 'cuckoo', name: 'Cuckoo clock', play: (c) => [[0, 784], [0.28, 659], [0.7, 784], [0.98, 659]].forEach(([at, f]) => osc(c, { at, f, dur: 0.26, vol: 0.22, attack: 0.03, hold: 0.5 })) },
    { id: 'siren', name: 'Nee-naw siren', play: (c) => [0, 1, 2, 3, 4, 5].forEach((i) => osc(c, { at: i * 0.2, f: i % 2 ? 770 : 960, type: 'square', dur: 0.2, vol: 0.06, attack: 0.01, hold: 0.85, filter: ['lowpass', 2500] })) }
  ];
  const byId = Object.fromEntries(SOUNDS.map((s) => [s.id, s]));

  function play(id) {
    const c = ctx();
    if (!c) return;
    (byId[id] || byId.buzzer).play(c);
  }

  window.SOUNDS = { list: SOUNDS, byId, play, ctx, name: (id) => (byId[id] ? byId[id].name : 'Game show buzzer') };
})();
