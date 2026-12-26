// TV screen: shows whatever the quizmaster has on. Reads only public data.
(function () {
  const { esc, avatar, shown, HOLLY, garland, confetti, ranked, totals, awards, joinUrl, ordinal, gameByCode, qs, debounce } = UI;
  const stage = document.getElementById('stage');
  const clip = document.getElementById('clip');
  const S = { game: null, players: [], scores: [], buzzes: [], key: '', phase: null, qid: null, play: 0 };
  const STAR = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.2 5.8 20.9l1.6-7L2 9.2l7.1-.6z" fill="#F6C453"/></svg>';
  const SNOW = '';
  const view = document.createElement('div');
  stage.innerHTML = ''; stage.appendChild(view);
  // videos (like a trailer to open a round) play on top of everything, full screen with sound
  const vid = document.createElement('video');
  vid.setAttribute('playsinline', ''); vid.preload = 'auto';
  vid.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:5;display:none';
  stage.appendChild(vid);
  // if the browser blocks sound, show a button that turns it on (one tap is all browsers need)
  const soundBtn = document.createElement('button');
  soundBtn.className = 'btn gold'; soundBtn.textContent = '🔊 Tap for sound';
  soundBtn.style.cssText = 'position:absolute;right:24px;top:70px;z-index:6;display:none;font-size:18px;min-height:52px;padding:0 22px;box-shadow:0 8px 24px rgba(0,0,0,.5)';
  soundBtn.onclick = () => {
    S.ctx = S.ctx || SOUNDS.ctx(); if (S.ctx && S.ctx.state !== 'running') S.ctx.resume();
    if (S.theme && S.theme.paused && ['lobby', 'players'].includes(S.game.phase)) S.theme.play().catch(() => {});
    S.blockedSince = null; soundBtn.style.display = 'none';
    soundtrack(stage.querySelector('.ring'), S.game.current);
  };
  stage.appendChild(soundBtn);
  SNOWFX.start(stage, { area: 5200 });
  // The stage is always 720 tall; its width follows the window so wide screens are filled edge to edge.
  let W = 1280;
  const lightsCache = {};
  const lights = () => lightsCache[W] || (lightsCache[W] = garland(W, 160, 1));

  function fit() {
    const w = Math.max(1280, Math.min(2400, Math.round(720 * innerWidth / innerHeight)));
    const changed = w !== W;
    W = w; stage.style.width = W + 'px';
    const k = Math.min(innerWidth / W, innerHeight / 720);
    stage.style.transform = `scale(${k})`;
    if (changed && S.game) { S.key = ''; render(); }
  }
  addEventListener('resize', fit); fit();

  function msg(t) { view.innerHTML = `${SNOW}${lights()}<div class="scr" style="align-items:center;justify-content:center;text-align:center">${t}</div>`; }

  async function boot() {
    let code = qs('code');
    if (!code) {
      const games = await DB.select('games', {}, { col: 'created_at', asc: false }).catch(() => []);
      if (games.length === 1 || DB.mode === 'demo') code = games[0] && games[0].code;
    }
    S.game = await gameByCode(code);
    if (!S.game) return msg(`<h1 class="q" style="font-size:48px">No quiz found</h1><p class="muted" style="font-size:20px">Open this screen from the quizmaster page (Open TV screen), or add ?code=YOURCODE to the address.</p>`);
    DB.subscribe(S.game.id, ['games', 'players', 'scores', 'buzzes'], debounce(load, 80));
    const go = document.getElementById('go');
    go.classList.remove('hidden');
    go.querySelector('button').onclick = () => {
      go.classList.add('hidden');
      S.ctx = SOUNDS.ctx();
      if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume();
      // unlock the quizmaster's own sound files inside this click, then start the splash tune now
      ['tick'].forEach((k) => { const a = ownAudio(k); if (a) { a.muted = true; a.play().then(() => { a.pause(); a.muted = false; a.currentTime = 0; soundtrack(stage.querySelector('.ring'), S.game.current); }).catch(() => { a.muted = false; }); } });
      soundtrack(stage.querySelector('.ring'), S.game.current);
      clip.play().catch(() => {}); clip.pause();
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      playClip(true); playVideo(true);
    };
    setInterval(tick, 200);
  }

  async function load() {
    const id = S.game.id;
    const [g, players, scores, buzzes] = await Promise.all([DB.select('games', { id }), DB.select('players', { game_id: id }, { col: 'created_at' }), DB.select('scores', { game_id: id }, { col: 'created_at' }), DB.select('buzzes', { game_id: id }, { col: 'created_at' })]);
    if (!g[0]) return msg('<h1 class="q" style="font-size:48px">This quiz was deleted</h1>');
    Object.assign(S, { game: g[0], players, scores, buzzes });
    render();
    goalCheck();
  }

  // ---------- goal alerts from the quizmaster page ----------
  function goalCheck() {
    const gl = (S.game.settings || {}).goal;
    if (S.lastGoal === undefined) { S.lastGoal = gl ? gl.id : null; return; }
    if (!gl || gl.id === S.lastGoal) return;
    S.lastGoal = gl.id;
    if ((S.game.settings || {}).goals !== false) showGoal(gl);
  }
  function showGoal(gl) {
    stage.querySelectorAll('.goalfx').forEach((e) => e.remove());
    const fx = document.createElement('div');
    fx.className = 'goalfx';
    fx.innerHTML = `<div class="gbg"></div><div class="gin">
      <div class="ball">⚽</div>
      <h1 class="toon gword" style="font-size:190px;color:#F6C453"><span class="bk" aria-hidden="true">GOAL!</span><span class="fr">GOAL!</span></h1>
      <h2 class="toon gteam" style="font-size:96px"><span class="bk" aria-hidden="true">${esc(gl.short || gl.team)}!</span><span class="fr">${esc(gl.short || gl.team)}!</span></h2>
      ${gl.line ? `<div class="gline">${esc(gl.line)}</div>` : ''}
      ${gl.scorer ? `<div class="gscorer">${esc(gl.scorer)}${gl.min ? ' · ' + esc(gl.min) : ''}</div>` : ''}</div>`;
    stage.appendChild(fx);
    if (S.ctx) MUSIC.goal(S.ctx);
    confetti(stage, 160); setTimeout(() => confetti(stage, 120), 1500);
    setTimeout(() => { fx.classList.add('out'); setTimeout(() => fx.remove(), 700); }, 9000);
  }

  function render() {
    const g = S.game, c = g.current || {};
    const key = JSON.stringify([g.phase, g.title, g.subtitle, g.code, (g.settings || {}).host_photo, (g.settings || {}).host_label, (g.settings || {}).host_name, (g.settings || {}).cohost_name, (g.settings || {}).intro, c, S.players.map((p) => [p.id, p.name, p.nickname, p.avatar, p.photo_url]), S.scores.length, S.scores.reduce((a, s) => a + s.delta, 0), S.buzzes.filter((b) => b.question_id === c.id).length]);
    if (key === S.key) return;
    S.key = key;
    const was = S.phase, wasQ = S.qid;
    S.phase = g.phase; S.qid = c.id;
    // Meet the players: each player flies in big, then lands in their spot
    const introKey = (g.settings || {}).intro || 0;
    if (g.phase === 'players' && (was !== 'players' || S.introKey !== introKey)) S.intro = { tok: (S.introTok = (S.introTok || 0) + 1), done: new Set(), active: true };
    if (g.phase !== 'players' && S.intro) { S.intro = null; S.introTok = (S.introTok || 0) + 1; stage.querySelectorAll('.bigsnap,.introscrim,.introbanner,.spk').forEach((e) => e.remove()); }
    S.introKey = introKey;
    const screen = { lobby, players: lineup, round, open: question, locked: question, reveal: question, board, stats: statsScreen, end }[g.phase] || lobby;
    view.innerHTML = screen(g, c);
    if (g.phase === 'players' && S.intro && S.intro.active && !S.intro.running) runIntro(S.intro);
    if (g.phase === 'reveal' && (was !== 'reveal' || wasQ !== c.id)) confetti(stage, 90);
    if (g.phase === 'end' && was !== 'end') { confetti(stage, 140); setTimeout(() => confetti(stage, 120), 1800); }
    if (g.phase === 'board' && was !== 'board') { const top = stage.querySelector('.sp'); if (top) confetti(stage, 50); }
    playClip(false); playVideo(false);
    if (c.mode === 'hum' && c.spin && g.phase === 'open' && stage.querySelector('#spin-av')) spin(c);
    // Game-show buzzer on the TV when the first person buzzes in (and again if you clear buzzes)
    const firstB = c.type === 'buzzer' && g.phase === 'open' ? S.buzzes.find((b) => b.question_id === c.id && b.player_id !== c.hummer) : null;
    if (firstB && S.lastBuzz !== undefined && S.lastBuzz !== firstB.id) buzzer(firstB.player_id);
    S.lastBuzz = firstB ? firstB.id : null;
    // Correct chime and wrong-answer sound when you judge a buzzer answer
    if (c.type === 'buzzer' && c.id) {
      const won = S.scores.filter((x) => x.question_id === c.id && x.delta > 0).length;
      const wrongN = (c.wrong || []).length;
      const was = S.judged && S.judged.q === c.id ? S.judged : null;
      if (was && won > was.won) chime();
      if (was && wrongN > was.wrong) wrongSound();
      S.judged = { q: c.id, won, wrong: wrongN };
    }
    tick();
  }

  // Flick through the players, slowing down, and land on the hummer
  function spin(c) {
    if (S.spinning === c.id) return;
    S.spinning = c.id;
    const left = UI.SPIN_MS - (Date.now() - new Date(c.opened_at));
    const target = S.players.find((p) => p.id === c.hummer);
    if (!target || left <= 300 || S.players.length < 2) { S.key = ''; return render(); }
    const others = S.players.filter((p) => p.id !== target.id);
    const delays = []; let d = 55, total = 0;
    while (total + d < left - 250) { delays.push(d); total += d; d = Math.min(d * 1.13, 650); }
    let k = 0;
    const step = () => {
      if (S.spinning !== c.id || !S.game.current || S.game.current.id !== c.id) return;
      const av = stage.querySelector('#spin-av'), nm = stage.querySelector('#spin-name');
      if (!av) return;
      const last = k >= delays.length - 1;
      const p = last ? target : others[(k * 7 + 3) % others.length];
      av.innerHTML = avatar(p, 110); nm.textContent = shown(p);
      tick(last);
      if (last) { setTimeout(() => { S.key = ''; render(); confetti(stage, 50); }, 700); return; }
      setTimeout(step, delays[++k]);
    };
    setTimeout(step, delays[0]);
  }
  function tick(final) {
    const ctx = audio(); if (!ctx) return;
    if (final) return chime();
    tone(ctx, 1400, 'square', ctx.currentTime, 0.035, 0.04);
  }

  function audio() {
    const ctx = S.ctx;
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(ctx, f, type, start, len, vol, slideTo) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, start);
    if (slideTo) o.frequency.linearRampToValueAtTime(slideTo, start + len);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + len);
    o.connect(g); g.connect(ctx.destination);
    o.start(start); o.stop(start + len + 0.05);
  }
  function chime() {
    window.__bdqChimes = (window.__bdqChimes || 0) + 1;
    const ctx = audio(); if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone(ctx, f, 'triangle', t + i * 0.09, 0.6, 0.22); tone(ctx, f * 2, 'sine', t + i * 0.09, 0.35, 0.05); });
  }
  function wrongSound() {
    window.__bdqWrongs = (window.__bdqWrongs || 0) + 1;
    const ctx = audio(); if (!ctx) return;
    const t = ctx.currentTime;
    tone(ctx, 311, 'sawtooth', t, 0.28, 0.12, 294);
    tone(ctx, 233, 'sawtooth', t + 0.3, 0.6, 0.14, 196);
    tone(ctx, 155, 'triangle', t + 0.3, 0.6, 0.12, 131);
  }

  function buzzer(pid) {
    window.__bdqBuzzes = (window.__bdqBuzzes || 0) + 1;
    const p = S.players.find((x) => x.id === pid);
    window.__bdqLastSound = (p && p.sound) || 'buzzer';
    if (S.ctx) SOUNDS.play(window.__bdqLastSound);
  }

  function playVideo(force) {
    const c = S.game && S.game.current;
    const want = c && c.type === 'video' && c.media_url && S.game.phase === 'open' ? c.media_url : null;
    if (!want) { if (!vid.paused) vid.pause(); vid.style.display = 'none'; return; }
    vid.style.display = 'block';
    const key = c.id + ':' + (c.play || 0);
    if (force || vid.dataset.k !== key) {
      vid.dataset.k = key;
      if (vid.getAttribute('src') !== want) vid.src = want;
      vid.currentTime = 0;
      if (!c.paused) vid.play().catch(() => {});
    }
    if (c.paused && !vid.paused) vid.pause();
    if (!c.paused && vid.paused && !vid.ended && S.ctx) vid.play().catch(() => {});
  }

  function playClip(force) {
    const c = S.game && S.game.current;
    const want = c && c.media_type === 'audio' && S.game.phase === 'open' ? c.media_url : null;
    if (!want) { if (!clip.paused) clip.pause(); return; }
    const playKey = c.id + ':' + (c.play || 0);
    if (force || clip.dataset.k !== playKey) {
      clip.dataset.k = playKey;
      if (clip.getAttribute('src') !== want) clip.src = want;
      clip.currentTime = 0;
      clip.play().catch(() => {});
    }
  }

  function tick() {
    const c = S.game && S.game.current;
    const ring = stage.querySelector('.ring');
    if (ring && c && c.seconds) {
      const left = S.game.phase === 'open' ? Math.max(0, c.seconds - (Date.now() - new Date(c.opened_at)) / 1000) : 0;
      ring.querySelector('b').textContent = S.game.phase === 'open' ? Math.ceil(left) : '0';
      ring.querySelector('small').textContent = S.game.phase === 'open' ? 'seconds' : 'time’s up';
      const arc = ring.querySelector('.arc');
      arc.setAttribute('stroke-dashoffset', (213.6 * (1 - left / c.seconds)).toFixed(1));
      arc.setAttribute('stroke', left < 5 ? '#FF4D5E' : '#F6C453');
    }
    const wave = stage.querySelector('.wave');
    if (wave) wave.classList.toggle('paused', clip.paused);
    soundtrack(ring, c);
  }

  // the quizmaster's uploaded sound files, loaded early so they start without a wait
  S.own = {};
  function ownAudio(k) {
    const url = S.game && (S.game.settings || {})[k + '_url'];
    if (!url || !/^(https:|data:audio\/)/.test(url)) { if (S.own[k]) { S.own[k].pause(); S.own[k] = null; } return null; }
    if (!S.own[k] || S.own[k].dataset.src !== url) {
      if (S.own[k]) S.own[k].pause();
      const a = new Audio(); a.preload = 'auto'; a.loop = true; a.dataset.src = url; a.src = url; a.volume = 0; a.load();
      S.own[k] = a; if (k === 'theme') S.themeVol = 0;
    }
    return S.own[k];
  }

  // theme tune on the splash screen, tick-tock while a question's timer runs
  function soundtrack(ring, c) {
    if (S.game) { ownAudio('theme'); ownAudio('tick'); }
    if (!S.ctx || !S.game) return;
    if (S.ctx.state === 'suspended') S.ctx.resume();
    const set = S.game.settings || {}, ph = S.game.phase;
    // the theme plays on the splash and carries on through Meet the players
    const wantMusic = (ph === 'lobby' || ph === 'players') && set.music !== false;
    const vol = set.music_volume == null ? 0.5 : set.music_volume;
    // the quizmaster's own audio file, or the built-in tune
    S.theme = ownAudio('theme');
    if (S.theme) {
      if (MUSIC.playing()) MUSIC.stop();
      const target = wantMusic ? Math.min(1, vol * 1.25) : 0;
      // fade in and out, a step every 200ms
      S.themeVol = target > S.themeVol ? Math.min(target, S.themeVol + 0.06) : Math.max(target, S.themeVol - 0.1);
      S.theme.volume = S.themeVol;
      if (wantMusic && S.theme.paused) S.theme.play().catch(() => {});
      if (!wantMusic && S.themeVol === 0 && !S.theme.paused) { S.theme.pause(); S.theme.currentTime = 0; }
    } else {
      if (wantMusic && !MUSIC.playing()) MUSIC.start(S.ctx, vol);
      if (!wantMusic && MUSIC.playing()) MUSIC.stop();
      if (wantMusic && MUSIC.playing() && S.vol != null && S.vol !== vol) MUSIC.stop();
    }
    S.vol = vol;
    // notice when sound should be playing but the browser hasn't allowed it
    const blocked = wantMusic && (S.ctx.state !== 'running' || (S.theme && S.theme.paused));
    if (blocked) { S.blockedSince = S.blockedSince || Date.now(); } else S.blockedSince = null;
    soundBtn.style.display = blocked && Date.now() - S.blockedSince > 2500 ? 'block' : 'none';
    const tickFile = ownAudio('tick');
    if (tickFile) {
      const running = ph === 'open' && ring && c && c.seconds && set.ticks !== false && c.seconds - (Date.now() - new Date(c.opened_at)) / 1000 > 0;
      if (running && tickFile.paused) { if (S.tickQ !== c.id) { S.tickQ = c.id; tickFile.currentTime = 0; } tickFile.volume = 1; tickFile.play().catch(() => {}); }
      if (!running && !tickFile.paused) tickFile.pause();
    }
    if (ph === 'open' && ring && c && c.seconds && set.ticks !== false) {
      // schedule each tick on the audio clock exactly as the countdown crosses a whole second
      const left = c.seconds - (Date.now() - new Date(c.opened_at)) / 1000;
      if (S.clockQ !== c.id) { S.clockQ = c.id; S.clockSec = null; }
      if (left < -0.5) return;
      const nextSec = Math.max(0, Math.ceil(left) - 1), wait = left - nextSec;
      if (wait <= 0.3 && S.clockSec !== nextSec && nextSec < c.seconds) {
        S.clockSec = nextSec;
        if (nextSec > 0) { if (!tickFile) MUSIC.clock(S.ctx, nextSec, nextSec <= 5, Math.max(0, wait)); }
        else MUSIC.timeUp(S.ctx, Math.max(0, wait));
      }
    } else if (ph !== 'open') S.clockQ = null;
  }

  // ---------- pieces ----------
  const glow = (a, b) => `<div class="glow" style="background:${a}"></div>${SNOW}${lights()}`;
  const PINE = 'radial-gradient(900px 520px at 50% -12%,#1B5E3C 0%,#090C17 70%)';
  function header(c) {
    let segs = '';
    if (c.of) for (let i = 1; i <= c.of; i++) segs += `<i class="${i < c.n ? 'd' : i === c.n ? 'c' : ''}"></i>`;
    return `<div class="hdr"><div class="logo">${HOLLY}${esc(S.game.title)}</div>${c.round_name ? `<div class="pill">Round ${c.round} · ${esc(c.round_name)}</div>` : ''}${c.n ? `<div class="segs">${segs}</div><div style="font-size:16px;font-weight:600;color:var(--soft)">${c.n} / ${c.of}</div>` : ''}</div>`;
  }
  function bauble(id, cx, cy, r, c1, c2, c3, dl) {
    return `<g class="sway" style="transform-origin:${cx}px 0;animation-delay:${dl}s"><defs><radialGradient id="${id}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></radialGradient></defs>
      <path d="M${cx} 0V${cy - r * 1.18}" stroke="#C9A24A" stroke-width="2"/><rect x="${cx - r * .2}" y="${cy - r * 1.16}" width="${r * .4}" height="${r * .22}" rx="${r * .04}" fill="#E2B64D"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/><ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * .28}" fill="none" stroke="#F6C453" stroke-opacity=".55" stroke-width="${Math.max(2, r * .03)}"/>
      <ellipse cx="${cx - r * .38}" cy="${cy - r * .45}" rx="${r * .22}" ry="${r * .12}" transform="rotate(-35 ${cx - r * .38} ${cy - r * .45})" fill="#fff" opacity=".55"/></g>`;
  }
  const baubles = (w) => `<svg aria-hidden="true" width="500" height="720" viewBox="0 0 500 720" style="position:absolute;right:${w || 30}px;top:0;pointer-events:none">${bauble('b1', 300, 410, 150, '#FF7083', '#C4142F', '#4D0613', 0)}${bauble('b2', 110, 260, 64, '#FFE7A3', '#D9A230', '#6B4710', -1.5)}${bauble('b3', 440, 190, 54, '#6FE3B0', '#14865A', '#063A26', -3)}</svg>`;

  // You and Frank on the splash: Frank sits on the left at your feet, looking up at you
  const FRANK_GLOW = 'drop-shadow(0 0 1.5px rgba(255,236,170,.95)) drop-shadow(0 0 14px rgba(246,196,83,.45)) drop-shadow(0 18px 30px rgba(0,0,0,.5))';
  function hostArt() {
    const s = S.game.settings || {};
    const label = s.host_label == null ? 'YOUR QUIZMASTERS' : s.host_label;
    return `<div aria-hidden="true" style="position:absolute;right:0;top:0;width:700px;height:720px;pointer-events:none;background:radial-gradient(300px 560px at 62% 60%,rgba(246,196,83,.2),transparent 70%),radial-gradient(200px 220px at 18% 78%,rgba(246,196,83,.16),transparent 70%),conic-gradient(from 168deg at 62% -4%,transparent 0deg,rgba(255,236,170,.10) 8deg,rgba(255,236,170,.10) 26deg,transparent 34deg)"></div>
      <img src="img/host.webp?v=29" alt="Your quizmaster" style="position:absolute;right:28px;bottom:0;height:650px;pointer-events:none;filter:drop-shadow(0 20px 40px rgba(0,0,0,.5))" onerror="this.remove()">
      <img src="img/frank.webp?v=29" alt="Frank" style="position:absolute;right:389px;bottom:10px;height:372px;pointer-events:none;filter:${FRANK_GLOW}" onerror="this.remove()">
      ${(() => {
        // name tags in the cartoon font, with the label as a small banner above the quizmaster's tag
        const tag = (txt, cx, bottom, size) => `<div style="position:absolute;left:${cx}px;bottom:${bottom}px;transform:translateX(-50%) rotate(-2deg);max-width:340px;padding:8px 18px 6px;border-radius:14px;background:linear-gradient(170deg,#FFF6DA,#F2D58A);border:3px solid #1A0A06;box-shadow:0 8px 22px rgba(0,0,0,.45);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:'Luckiest Guy',Impact,sans-serif;font-size:${size}px;line-height:1.1;color:#B3121F;letter-spacing:.02em">${esc(txt)}</div>`;
        const host = s.host_name || 'Quizmaster', dog = s.cohost_name == null ? 'Frank' : s.cohost_name;
        const hostSize = host.length > 18 ? 20 : host.length > 12 ? 24 : 28;
        return `${label ? `<div style="position:absolute;left:${W - 178}px;bottom:${host ? 86 : 30}px;transform:translateX(-50%);max-width:340px;height:34px;padding:0 16px;border-radius:17px;background:var(--gold);color:var(--gold-ink);font:19px 'Luckiest Guy',Impact,sans-serif;line-height:37px;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 18px rgba(0,0,0,.4)">${esc(label)}</div>` : ''}
          ${host ? tag(host, W - 178, 30, hostSize) : ''}${dog ? tag(dog, W - 528, 22, 24) : ''}`;
      })()}`;
  }

  function qr(url) {
    if (!window.qrcode) return '';
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }

  // one tidy row of player faces; any extra show as +N
  // every player's face in one row; faces shrink to fit, and only a very big crowd gets a +N
  function pplRow(avail) {
    const n = S.players.length;
    if (!n) return '<div style="font-size:17px;font-weight:600;color:var(--soft)">Waiting for players</div>';
    const label = 120, gap = 8;
    const size = Math.max(28, Math.min(40, Math.floor((avail - label) / n) - gap));
    const fits = Math.max(1, Math.floor((avail - label) / (size + gap)));
    const show = n > fits ? fits - 1 : n;
    return `<div style="display:flex;align-items:center;gap:${gap}px;flex-wrap:nowrap;max-width:${avail}px">${S.players.slice(0, show).map((p) => avatar(p, size)).join('')}${n > show ? `<span style="flex:none;height:${size}px;min-width:${size}px;padding:0 8px;border-radius:12px;background:rgba(255,255,255,.12);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:15px">+${n - show}</span>` : ''}<span style="flex:none;margin-left:6px;font-size:17px;font-weight:600;white-space:nowrap">${n} ${n === 1 ? 'player' : 'players'}</span></div>`;
  }

  // ---------- screens ----------
  function lobby(g) {
    const url = joinUrl(g.code);
    const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const showHost = (g.settings || {}).host_photo !== false;
    return `${glow('radial-gradient(760px 620px at 78% 55%,#2A0D18 0%,transparent 70%),radial-gradient(900px 600px at 10% 10%,#1B5E3C 0%,#090C17 70%)')}${showHost ? hostArt() : baubles()}
      ${UI.drift(W, 70)}<div class="scr" style="padding:${showHost ? 70 : 92}px 64px 62px">
        ${showHost ? `<h1 style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${esc(g.title)}</h1><img src="img/title.webp?v=22" alt="" style="width:390px;height:auto;margin:-40px 0 0 -10px;filter:drop-shadow(0 14px 30px rgba(0,0,0,.45))" onerror="this.remove()">` : `<div style="max-width:700px;display:flex;flex-direction:column;gap:18px">
          <div class="row" style="font-size:18px;font-weight:600;color:var(--gold);gap:10px">${HOLLY}${esc(date)}</div>
          <h1 class="q" style="font-size:92px;font-weight:800;line-height:.98;letter-spacing:-.02em">${esc(g.title)}</h1>
          ${g.subtitle ? `<div style="font-size:22px;color:var(--soft)">${esc(g.subtitle)}</div>` : ''}
        </div>`}
        <div style="margin-top:auto;display:flex;flex-direction:column;align-items:flex-start;gap:14px;width:${showHost ? Math.max(440, W - 762) : W - 128}px">
          ${pplRow(showHost ? W - 668 - 64 - 30 : W - 128)}
          <div style="flex:none;display:flex;gap:18px;align-items:center;border-radius:22px;padding:16px 26px 16px 16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)">
            ${window.qrcode ? `<div style="width:118px;height:118px;border-radius:12px;background:#fff;padding:6px;flex:none">${qr(url)}</div>` : ''}
            <div style="flex:none"><div style="font-size:15px;font-weight:600;color:var(--soft)">${window.qrcode ? 'Scan to play, or enter code' : 'Join on your phone with code'}</div><div class="q" style="font-weight:800;font-size:46px;letter-spacing:.14em;color:var(--gold);line-height:1.15;white-space:nowrap">${esc(g.code)}</div></div>
          </div>
        </div>
      </div>`;
  }

  function round(g, c) {
    return `${glow('radial-gradient(900px 640px at 30% 50%,#4A1222 0%,#090C17 72%)')}${baubles(-40)}
      ${UI.drift(W, 90)}<div class="scr" style="justify-content:center;padding-left:96px">
        <div class="logo" style="position:absolute;top:58px;left:56px">${HOLLY}${esc(g.title)}</div>
        <div style="font-size:24px;font-weight:700;color:var(--gold);letter-spacing:.06em">ROUND ${c.round}</div>
        <h1 class="q" style="font-size:96px;font-weight:800;line-height:1;max-width:760px;animation:pop .5s ease-out">${esc(c.round_name)}</h1>
        <div style="font-size:24px;color:var(--soft)">${c.of} ${c.of === 1 ? 'question' : 'questions'}</div>
      </div>`;
  }

  function scorers(c) {
    const m = {};
    S.scores.filter((s) => s.question_id === c.id).forEach((s) => { m[s.player_id] = (m[s.player_id] || 0) + s.delta; });
    return m;
  }

  function people(c, g) {
    const answered = new Set(c.answered || []), got = scorers(c);
    const rev = g.phase === 'reveal';
    return `<div class="ppl">${S.players.map((p) => {
      let bd = '', fade = 1;
      if (rev) { const v = got[p.id] || 0; bd = `<span class="bd" style="background:${v > 0 ? 'var(--green)' : '#3A4160'};color:${v > 0 ? '#04140D' : 'var(--ink)'}">${v > 0 ? '+' + v : '0'}</span>`; }
      else if (['choice', 'text'].includes(c.type)) { const y = answered.has(p.id); fade = y ? 1 : .4; bd = `<span class="bd" style="background:${y ? 'var(--gold)' : '#3A4160'};color:${y ? 'var(--gold-ink)' : 'var(--ink)'}">${y ? '✓' : '…'}</span>`; }
      return `<div class="pp" style="opacity:${fade}">${avatar(p, 52)}${bd}</div>`;
    }).join('')}</div>`;
  }

  function question(g, c) {
    const rev = g.phase === 'reveal', img = c.media_type === 'image' && c.media_url, audio = c.media_type === 'audio' && c.media_url;
    const ring = c.seconds ? `<div class="ring"><svg width="132" height="132" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="6"/><circle class="arc" cx="40" cy="40" r="34" fill="none" stroke="#F6C453" stroke-width="6" stroke-linecap="round" stroke-dasharray="213.6" stroke-dashoffset="0"/></svg><div class="v"><b>${c.seconds}</b><small>seconds</small></div></div>` : '';
    const len = (c.text || '').length;
    const fs = img ? (len > 90 ? 34 : len > 50 ? 40 : 46) : (len > 110 ? 38 : len > 70 ? 44 : 52);
    const answerCard = rev && c.reveal ? `<div class="big-card ans"><div class="eyebrow" style="font-size:15px">THE ANSWER</div><div class="q" style="font-size:44px;margin-top:6px">${esc(c.type === 'choice' ? c.reveal.letter + '. ' + c.reveal.text : c.reveal.text || '—')}</div></div>` : '';
    let body = '';
    if (c.type === 'choice') {
      body = `<div class="tiles">${(c.options || []).map((o, k) => {
        const L = 'ABCD'[k], right = rev && c.reveal && c.reveal.letter === L;
        return `<div class="tile gift ${L} ${rev ? (right ? 'on' : 'dim') : ''}"><span class="l">${L}</span><span class="t">${esc(o)}</span>${right ? '<svg width="40" height="40" viewBox="0 0 24 24" aria-label="Correct"><circle cx="12" cy="12" r="11" fill="#fff"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#111827" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</div>`;
      }).join('')}</div>`;
    } else if (c.type === 'buzzer') {
      const seen = new Set();
      const order = S.buzzes.filter((b) => b.question_id === c.id && b.player_id !== c.hummer).filter((b) => !seen.has(b.player_id) && seen.add(b.player_id));
      const wrong = new Set(c.wrong || []), got = scorers(c);
      const hp = c.mode === 'hum' && S.players.find((p) => p.id === c.hummer);
      const spinning = c.mode === 'hum' && c.spin && g.phase === 'open' && Date.now() - new Date(c.opened_at) < UI.SPIN_MS;
      const first = order.find((b) => !wrong.has(b.player_id));
      const fp = first && S.players.find((p) => p.id === first.player_id);
      body = rev ? answerCard : spinning ? `<div class="big-card row" style="gap:28px"><div id="spin-av">${avatar(S.players[0], 110)}</div><div class="grow"><div class="eyebrow" style="font-size:15px">PICKING A HUMMER…</div><div class="q" id="spin-name" style="font-size:50px">${esc(shown(S.players[0]))}</div><div class="muted" style="font-size:20px;margin-top:4px">Everyone gets a turn</div></div></div>` : fp ? `<div class="big-card row" style="gap:24px;animation:pop .35s ease-out;border-color:${got[fp.id] > 0 ? 'var(--green)' : 'rgba(255,255,255,.12)'}">${avatar(fp, 96)}<div class="grow"><div class="eyebrow" style="font-size:15px">${got[fp.id] > 0 ? 'CORRECT!' : 'BUZZED FIRST'}</div><div class="q" style="font-size:44px">${esc(shown(fp))}</div></div>
          <div class="ppl" style="gap:8px">${order.filter((b) => b !== first).map((b) => { const p = S.players.find((x) => x.id === b.player_id); return p ? `<div class="pp" style="opacity:${wrong.has(p.id) ? .3 : 1}">${avatar(p, 44)}</div>` : ''; }).join('')}</div></div>`
        : hp ? `<div class="big-card row" style="gap:28px;animation:pop .35s ease-out">${avatar(hp, 110)}<div class="grow"><div class="eyebrow" style="font-size:15px">NOW HUMMING</div><div class="q" style="font-size:50px">${esc(shown(hp))}</div><div class="muted" style="font-size:20px;margin-top:4px">${g.phase === 'open' ? 'Know it? Buzz in on your phone!' : 'Buzzers closed'}</div></div></div>`
        : `<div class="big-card" style="text-align:center"><div class="q" style="font-size:40px;color:var(--gold)">${g.phase === 'open' ? 'Buzz in on your phone!' : 'Buzzers closed'}</div><div class="muted" style="font-size:20px;margin-top:6px">First to buzz answers out loud</div></div>`;
    } else if (c.type === 'loud') {
      body = rev ? answerCard : `<div class="big-card" style="text-align:center"><div class="q" style="font-size:40px;color:var(--gold)">Shout it out!</div><div class="muted" style="font-size:20px;margin-top:6px">Answer out loud. The quizmaster’s word is final.</div></div>`;
    } else {
      body = rev ? answerCard : `<div class="big-card" style="text-align:center"><div class="q" style="font-size:36px;color:var(--gold)">${g.phase === 'open' ? 'Type your answer on your phone' : 'Answers are in'}</div></div>`;
    }
    const wave = audio ? `<div class="wave">${Array.from({ length: 44 }, (x, i) => `<i class="bar" style="height:${40 + Math.round(130 * Math.abs(Math.sin(i * .55) * Math.cos(i * .21)))}px;animation-duration:${(.8 + (i % 5) * .15).toFixed(2)}s;animation-delay:${(-(i % 7) * .13).toFixed(2)}s"></i>`).join('')}</div>` : '';
    const main = img
      ? `<div style="flex:1;display:flex;gap:40px;min-height:0;align-items:center"><div class="frame" style="width:600px;height:480px"><img src="${esc(c.media_url)}" alt=""></div>
          <div style="flex:1;display:flex;flex-direction:column;gap:22px"><div class="row" style="align-items:flex-start;gap:20px;flex-wrap:nowrap"><h1 class="q grow" style="font-size:${fs}px">${esc(c.text)}</h1>${ring && c.type !== 'choice' ? ring : ''}</div>${c.type === 'choice' ? '' : body}</div></div>${c.type === 'choice' ? `<div class="row" style="flex-wrap:nowrap;gap:24px"><div class="grow">${body}</div>${ring}</div>` : ''}`
      : `<div class="row" style="flex-wrap:nowrap;gap:36px;min-height:150px"><h1 class="q grow" style="font-size:${fs}px">${esc(c.text)}</h1>${ring}</div>${wave}<div style="${c.type === 'choice' ? '' : 'margin-top:auto;margin-bottom:auto'}">${body}</div>`;
    return `${glow(PINE)}<div class="scr">${header(c)}${main}${rev && c.type === 'choice' ? '' : ''}<div class="foot">${people(c, g)}<div style="font-size:18px;color:var(--soft)">${status(c, g)}</div></div></div>`;
  }

  function status(c, g) {
    if (g.phase === 'reveal') { const n = Object.values(scorers(c)).filter((v) => v > 0).length; return n ? `${n} of ${S.players.length} scored` : 'Nobody got that one!'; }
    if (['choice', 'text'].includes(c.type)) return `${(c.answered || []).length} of ${S.players.length} answered`;
    return '';
  }

  // The story so far: awards, points by round, toughest and easiest questions
  function statsScreen(g, c) {
    const st = c && c.stats;
    if (!st || !st.players.length) return board(g, c);
    const P = (id) => S.players.find((p) => p.id === id);
    const RC = ['#F6C453', '#34D399', '#5B8CFF', '#FF5A6E', '#B07CFF', '#2EC4D6', '#FF9F43', '#9BD8FF'];
    const AW = [['fastest', 'FASTEST FINGER', '#F6C453'], ['sharpest', 'SHARPEST', '#34D399'], ['streak', 'LONGEST STREAK', '#9BD8FF'], ['buzzer', 'BUZZER CHAMPION', '#FF5A6E']];
    const cards = AW.filter(([k]) => st.awards[k] && P(st.awards[k].id)).slice(0, 4).map(([k, t, col]) => {
      const p = P(st.awards[k].id);
      return `<div style="flex:1;min-width:0;display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:20px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-top:3px solid ${col}">${avatar(p, 58)}<div style="min-width:0"><div style="font-size:13px;font-weight:800;letter-spacing:.06em;color:${col}">${t}</div><div class="q" style="font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(shown(p))}</div><div style="font-size:15px;color:var(--soft)">${esc(st.awards[k].value)}</div></div></div>`;
    }).join('');
    // everyone is shown; past 7 players the bars go into two columns
    const rows = st.players, two = rows.length > 7, perCol = two ? Math.ceil(rows.length / 2) : rows.length;
    const top = Math.max(1, ...rows.map((p) => p.byRound.reduce((a, v) => a + Math.max(0, v), 0)));
    const rh = Math.max(two ? 28 : 38, Math.min(66, Math.floor((cards ? 330 : 470) / perCol))), bh = Math.round(rh * 0.5), av = Math.min(48, rh - 6);
    const bars = rows.map((r) => {
      const p = P(r.id); if (!p) return '';
      const segs = r.byRound.map((v, i) => v > 0 ? `<i style="display:block;height:100%;width:${(100 * v / top).toFixed(2)}%;background:${RC[i % RC.length]};border-right:2px solid #0B0F1D" title="${esc(st.rounds[i].name)}: ${v}"></i>` : '').join('');
      return `<div style="display:flex;align-items:center;gap:12px;height:${rh}px">${avatar(p, av)}<div style="width:${two ? 112 : 160}px;flex:none;font-weight:700;font-size:${rh > 50 ? 20 : rh > 36 ? 17 : 15}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(shown(p))}</div><div style="flex:1;height:${bh}px;border-radius:8px;overflow:hidden;background:rgba(255,255,255,.06);display:flex">${segs}</div><div class="q" style="width:${two ? 44 : 58}px;flex:none;text-align:right;font-size:${rh > 50 ? 26 : rh > 36 ? 21 : 18}px">${r.score}</div></div>`;
    }).join('');
    const legend = st.rounds.map((r, i) => `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-size:14px;color:var(--soft)"><i style="width:12px;height:12px;border-radius:3px;background:${RC[i % RC.length]}"></i>${esc(r.name)}</span>`).join('');
    const fact = (title, f, col) => f ? `<div style="padding:16px 18px;border-radius:18px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09)"><div style="font-size:13px;font-weight:800;letter-spacing:.06em;color:${col}">${title}</div><div style="font-size:17px;font-weight:600;margin:6px 0 4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(f.text)}</div><div style="font-size:15px;color:var(--soft)">${f.got === 0 ? 'Nobody got it!' : f.got === f.of ? 'Everyone got it' : `Only ${f.got} of ${f.of} got it`}</div></div>` : '';
    const factEasy = (f) => f ? `<div style="padding:16px 18px;border-radius:18px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09)"><div style="font-size:13px;font-weight:800;letter-spacing:.06em;color:var(--green)">EASIEST QUESTION</div><div style="font-size:17px;font-weight:600;margin:6px 0 4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(f.text)}</div><div style="font-size:15px;color:var(--soft)">${f.got} of ${f.of} got it</div></div>` : '';
    const lastRound = st.rounds.length ? st.rounds[st.rounds.length - 1] : null;
    return `${glow('radial-gradient(900px 520px at 80% 0%,#2A1A3E 0%,transparent 70%),radial-gradient(900px 560px at 0% 100%,#123A2B 0%,#090C17 70%)')}
      <div class="scr" style="gap:20px">
        <div class="hdr"><div class="grow"><div class="logo" style="font-size:16px;color:var(--soft)">${HOLLY}${esc(g.title)}</div><h1 class="q" style="font-size:42px;margin-top:6px">${lastRound ? 'The story so far' : 'Quiz stats'}</h1></div>
          <div style="text-align:right"><div class="q" style="font-size:34px;color:var(--gold)">${st.asked}</div><div style="font-size:14px;color:var(--soft)">questions asked</div></div>
          <div style="text-align:right;margin-left:18px"><div class="q" style="font-size:34px;color:var(--gold)">${st.points}</div><div style="font-size:14px;color:var(--soft)">points scored</div></div></div>
        ${cards ? `<div style="display:flex;gap:14px">${cards}</div>` : ''}
        <div style="flex:1;display:flex;gap:24px;min-height:0">
          <div style="flex:${two ? 2.6 : 1.7};min-width:0;padding:18px 20px;border-radius:22px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap"><div style="font-size:13px;font-weight:800;letter-spacing:.06em;color:var(--gold)">POINTS BY ROUND</div><div>${legend}</div></div>
            <div style="${two ? `display:grid;grid-template-columns:1fr 1fr;grid-auto-flow:column;grid-template-rows:repeat(${perCol},${rh}px);column-gap:22px;row-gap:2px` : 'display:flex;flex-direction:column;gap:2px'};margin-top:4px">${bars}</div>
          </div>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:14px">${fact('TOUGHEST QUESTION', st.toughest, '#FF5A6E')}${factEasy(st.easiest)}</div>
        </div>
      </div>`;
  }

  // Meet the players: a scattered collage of Polaroid snapshots
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function sparkleBurst(cx, cy) {
    const glyphs = ['✦', '✧', '★', '✨', '❄'];
    for (let i = 0; i < 34; i++) {
      const el = document.createElement('div');
      el.className = 'spk'; el.textContent = glyphs[i % glyphs.length];
      const ang = (i / 34) * Math.PI * 2 + Math.random() * 0.3, dist = 210 + Math.random() * 190, size = 16 + Math.random() * 26;
      el.style.cssText = `left:${cx}px;top:${cy}px;font-size:${size}px;color:${['#FFE58A', '#FFFFFF', '#F6C453', '#FF8FA3'][i % 4]}`;
      stage.appendChild(el);
      el.animate([
        { transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px),calc(-50% + ${Math.sin(ang) * dist}px)) scale(1) rotate(${180 + Math.random() * 180}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * dist * 1.15}px),calc(-50% + ${Math.sin(ang) * dist * 1.15 + 40}px)) scale(.6) rotate(360deg)`, opacity: 0 }
      ], { duration: 1300 + Math.random() * 400, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
  }
  async function runIntro(it) {
    it.running = true;
    const alive = () => S.intro === it && S.game.phase === 'players';
    await wait(1100);
    const scrim = document.createElement('div');
    scrim.className = 'introscrim';
    stage.appendChild(scrim);
    const order = S.players.slice();
    const hold = order.length > 12 ? 1000 : 1500;
    for (const p of order) {
      if (!alive()) break;
      if (it.done.has(p.id)) continue;
      const card = document.createElement('div');
      card.className = 'bigsnap';
      card.style.left = (W / 2 - 200) + 'px';
      card.innerHTML = `<span class="tape"></span><span class="ph">${avatar(p, 360)}</span><div class="cap" style="font-size:${shown(p).length > 14 ? 36 : 50}px">${esc(shown(p))}</div>${p.nickname && p.name && p.nickname !== p.name ? `<div class="rn">${esc(p.name)}</div>` : '<div class="rn">&nbsp;</div>'}`;
      stage.appendChild(card);
      if (S.ctx) MUSIC.whoosh(S.ctx);
      const tilt = [-4, 3, -2, 4][it.done.size % 4];
      await card.animate([
        { transform: `translate(-900px,140px) rotate(-30deg) scale(.35)`, opacity: 0 },
        { transform: `translate(30px,-10px) rotate(${tilt + 3}deg) scale(1.04)`, opacity: 1, offset: 0.75 },
        { transform: `translate(0,0) rotate(${tilt}deg) scale(1)`, opacity: 1 }
      ], { duration: 650, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }).finished.catch(() => {});
      if (S.ctx) MUSIC.sparkle(S.ctx);
      await wait(hold);
      if (!alive()) { card.remove(); break; }
      const target = view.querySelector(`.snap[data-pid="${p.id}"]`);
      if (target) {
        const k = stage.getBoundingClientRect().width / W;
        const a = card.getBoundingClientRect(), b = target.getBoundingClientRect();
        const dx = (b.left + b.width / 2 - (a.left + a.width / 2)) / k, dy = (b.top + b.height / 2 - (a.top + a.height / 2)) / k;
        const sc = b.width / a.width, end = +target.dataset.tilt || 0;
        await card.animate([
          { transform: `translate(0,0) rotate(${tilt}deg) scale(1)` },
          { transform: `translate(${dx}px,${dy}px) rotate(${end}deg) scale(${sc})` }
        ], { duration: 600, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
      }
      it.done.add(p.id);
      const landed = view.querySelector(`.snap[data-pid="${p.id}"]`);
      if (landed) { landed.classList.remove('pending'); landed.classList.add('landed'); }
      card.remove();
      await wait(120);
    }
    // ...and finally the hosts, after a banner
    const hostSnaps = [...view.querySelectorAll('.snap.qm')];
    if (alive() && hostSnaps.length) {
      const banner = document.createElement('div');
      banner.className = 'introbanner';
      banner.innerHTML = `<h1 class="toon" style="font-size:84px"><span class="bk" aria-hidden="true">And here are your hosts…</span><span class="fr">And here are your hosts…</span></h1>`;
      stage.appendChild(banner);
      if (S.ctx) MUSIC.whoosh(S.ctx);
      await banner.animate([
        { transform: 'scale(.2) rotate(-12deg)', opacity: 0 },
        { transform: 'scale(1.08) rotate(-3deg)', opacity: 1, offset: 0.7 },
        { transform: 'scale(1) rotate(-2deg)', opacity: 1 }
      ], { duration: 700, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }).finished.catch(() => {});
      if (S.ctx) MUSIC.sparkle(S.ctx);
      await wait(1700);
      await banner.animate([{ opacity: 1, transform: 'scale(1) rotate(-2deg)' }, { opacity: 0, transform: 'scale(1.3) rotate(-2deg)' }], { duration: 350, fill: 'forwards' }).finished.catch(() => {});
      banner.remove();
      for (const [n, hs] of hostSnaps.entries()) {
        if (!alive()) break;
        const card = document.createElement('div');
        card.className = 'bigsnap qmbig';
        card.style.left = (W / 2 - 200) + 'px';
        card.innerHTML = `<span class="tape"></span><span class="ph" style="width:360px;height:360px;background:url(${hs.dataset.qm}) ${hs.dataset.zoom} no-repeat,radial-gradient(circle at 50% 30%,#D7263D,#5A0A16)"></span><div class="cap" style="font-size:${hs.dataset.name.length > 16 ? 34 : 46}px;white-space:normal">${esc(hs.dataset.name)}</div><div class="rn">&nbsp;</div>`;
        stage.appendChild(card);
        if (S.ctx) MUSIC.whoosh(S.ctx);
        const tilt = n % 2 ? 3 : -3;
        // spin in from nothing, with a burst of sparkles
        const spinIn = card.animate([
          { transform: `rotate(-1080deg) scale(.05)`, opacity: 0, filter: 'brightness(2.2)' },
          { transform: `rotate(${tilt - 20}deg) scale(1.12)`, opacity: 1, filter: 'brightness(1.5)', offset: 0.8 },
          { transform: `rotate(${tilt}deg) scale(1)`, opacity: 1, filter: 'brightness(1)' }
        ], { duration: 1100, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'forwards' });
        setTimeout(() => { if (alive()) { sparkleBurst(W / 2, 330); if (S.ctx) MUSIC.sparkle(S.ctx); } }, 800);
        await spinIn.finished.catch(() => {});
        await wait(hold + 300);
        if (!alive()) { card.remove(); break; }
        const target = [...view.querySelectorAll('.snap.qm')][n];
        if (target) {
          const k = stage.getBoundingClientRect().width / W;
          const a = card.getBoundingClientRect(), b = target.getBoundingClientRect();
          const dx = (b.left + b.width / 2 - (a.left + a.width / 2)) / k, dy = (b.top + b.height / 2 - (a.top + a.height / 2)) / k;
          await card.animate([
            { transform: `translate(0,0) rotate(${tilt}deg) scale(1)` },
            { transform: `translate(${dx}px,${dy}px) rotate(${+target.dataset.tilt || 0}deg) scale(${b.width / a.width})` }
          ], { duration: 600, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
          target.classList.remove('pending'); target.classList.add('landed');
          const pill = view.querySelector('.qmpill'); if (pill) pill.classList.remove('pending');
        }
        card.remove();
        await wait(120);
      }
    }
    if (S.intro === it) it.hosts = true;
    view.querySelectorAll('.snap.qm.pending,.qmpill.pending').forEach((e) => e.classList.remove('pending'));
    // the grand finale line
    if (alive()) {
      await wait(400);
      const fin = document.createElement('div');
      fin.className = 'introbanner';
      fin.innerHTML = `<h1 class="toon" style="font-size:92px"><span class="bk" aria-hidden="true">Ohhh baby, what a fam…</span><span class="fr">Ohhh baby, what a fam…</span></h1>`;
      stage.appendChild(fin);
      if (S.ctx) MUSIC.whoosh(S.ctx);
      await fin.animate([
        { transform: 'translateX(-1400px) rotate(-14deg) scale(.6)', opacity: 0 },
        { transform: 'translateX(40px) rotate(-1deg) scale(1.08)', opacity: 1, offset: 0.7 },
        { transform: 'translateX(0) rotate(-3deg) scale(1)', opacity: 1 }
      ], { duration: 800, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }).finished.catch(() => {});
      if (alive()) { sparkleBurst(W / 2 - 260, 350); sparkleBurst(W / 2 + 260, 350); if (S.ctx) MUSIC.sparkle(S.ctx); }
      fin.animate([{ transform: 'translateX(0) rotate(-3deg) scale(1)' }, { transform: 'translateX(0) rotate(-3deg) scale(1.05)' }, { transform: 'translateX(0) rotate(-3deg) scale(1)' }], { duration: 900, iterations: 3, delay: 0, composite: 'replace' });
      await wait(2700);
      await fin.animate([
        { transform: 'translateX(0) rotate(-3deg) scale(1)', opacity: 1 },
        { transform: 'translateX(1400px) rotate(10deg) scale(.7)', opacity: 0 }
      ], { duration: 550, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }).finished.catch(() => {});
      fin.remove();
    }
    // Let's... get... ready... to... QUIZ!
    if (alive()) {
      await wait(300);
      const words = ['Let’s', 'get', 'ready', 'to', 'QUIZ!'];
      const line = document.createElement('div');
      line.className = 'introbanner';
      line.style.cssText = 'top:270px;gap:20px;align-items:baseline;flex-wrap:nowrap';
      line.innerHTML = words.map((w, i) => `<h1 class="toon" style="font-size:${Math.round((i === 4 ? 1.55 : 1) * Math.min(84, W * 0.056))}px;opacity:0;${i === 4 ? 'color:#F6C453' : ''}"><span class="bk" aria-hidden="true">${w}</span><span class="fr">${w}</span></h1>`).join('');
      stage.appendChild(line);
      const els = [...line.children];
      for (const [i, el] of els.entries()) {
        if (!alive()) break;
        const last = i === els.length - 1;
        if (S.ctx) MUSIC.thump(S.ctx, last);
        el.animate([
          { transform: `scale(${last ? 4 : 3}) rotate(${i % 2 ? 8 : -8}deg)`, opacity: 0 },
          { transform: `scale(.9) rotate(${i % 2 ? -3 : 3}deg)`, opacity: 1, offset: 0.7 },
          { transform: `scale(1) rotate(${last ? -4 : i % 2 ? 2 : -2}deg)`, opacity: 1 }
        ], { duration: last ? 520 : 380, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'forwards' });
        if (last) {
          await wait(380);
          if (alive()) { const r = el.getBoundingClientRect(), sr = stage.getBoundingClientRect(), k = sr.width / W; sparkleBurst((r.left + r.width / 2 - sr.left) / k, (r.top + r.height / 2 - sr.top) / k); confetti(stage, 120); if (S.ctx) MUSIC.sparkle(S.ctx); }
          stage.animate([{ transform: stage.style.transform + ' translate(0,0)' }, { transform: stage.style.transform + ' translate(-6px,4px)' }, { transform: stage.style.transform + ' translate(5px,-3px)' }, { transform: stage.style.transform + ' translate(0,0)' }], { duration: 260 });
        } else await wait(520);
      }
      await wait(2600);
      await line.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.25)' }], { duration: 450, fill: 'forwards' }).finished.catch(() => {});
      line.remove();
    }
    scrim.classList.add('out'); setTimeout(() => scrim.remove(), 600);
    if (S.intro === it) { it.active = false; view.querySelectorAll('.snap.pending').forEach((e) => e.classList.remove('pending')); }
    it.running = false;
  }

  function lineup(g) {
    const ps = S.players;
    if (!ps.length) return lobby(g);
    const n = ps.length;
    // pick the column count that gives the biggest snapshots
    const showQ = (g.settings || {}).host_photo !== false;
    const areaW = W - 110, gx = 28, gy = 30, top = showQ ? 262 : 210, areaH = showQ ? 370 : 420;
    let best = null;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c);
      const w = 0.82 * Math.min(240, (areaW - gx * (c - 1)) / c, (areaH - gy * (r - 1)) / r - 58);
      if (!best || w > best.w) best = { c, r, w };
    }
    const cols = best.c, rows = best.r, cw = best.w;
    const ph = cw - 20, ch = cw + 58;
    const totalW = cols * cw + (cols - 1) * gx, totalH = rows * ch + (rows - 1) * gy;
    const x0 = (W - totalW) / 2, y0 = top + (areaH - totalH) / 2;
    const snaps = ps.map((p, i) => {
      const r = i % rows, k = i % cols, row = Math.floor(i / cols), col = i % cols;
      const inRow = row === rows - 1 ? n - cols * (rows - 1) : cols;
      const rowX = x0 + (cols - inRow) * (cw + gx) / 2;
      const tilt = [-5, 3, -2, 6, -4, 2, -6, 4][(i * 3 + row) % 8];
      const jx = [6, -8, 4, -5, 9, -3][i % 6], jy = [-6, 8, -3, 5, -9, 4][i % 6];
      const pend = S.intro && S.intro.active && !S.intro.done.has(p.id);
      return `<div class="snap${pend ? ' pending' : ''}" data-pid="${p.id}" data-tilt="${tilt}" style="--r:${tilt}deg;left:${(rowX + col * (cw + gx) + jx).toFixed(0)}px;top:${(y0 + row * (ch + gy) + jy).toFixed(0)}px;width:${cw.toFixed(0)}px;transform:rotate(${tilt}deg);animation-delay:${(0.15 + i * 0.12).toFixed(2)}s"><span class="tape"></span><span class="ph">${avatar(p, Math.round(ph))}</span><div class="cap" style="font-size:${Math.max(10, Math.floor(Math.min(cw * 0.13, (cw - 18) / (0.66 * Math.max(1, shown(p).length)))))}px">${esc(shown(p))}</div><div class="rn">${p.nickname ? esc(p.name) : '&nbsp;'}</div></div>`;
    }).join('');
    const title = 'Meet the players';
    const qmPend = S.intro && S.intro.active && !S.intro.hosts;
    const qm = (src, name, x, y, r, d, zoom) => `<div class="snap qm${qmPend ? ' pending' : ''}" data-qm="${esc(src)}" data-zoom="${zoom}" data-name="${esc(name)}" data-tilt="${r}" style="--r:${r}deg;left:${x}px;top:${y}px;width:132px;transform:rotate(${r}deg);animation-delay:${d}s"><span class="tape"></span><span class="ph" role="img" aria-label="${name}" style="width:112px;height:112px;background:url(${src}) ${zoom} no-repeat,radial-gradient(circle at 50% 30%,#D7263D,#5A0A16)"></span><div class="cap" style="${name.length > 12 ? 'white-space:normal;overflow-wrap:anywhere;font-size:' + (name.length > 22 ? 13 : 14) + 'px' : 'font-size:' + (name.length > 8 ? 15 : 19) + 'px'}">${esc(name)}</div><div class="rn">&nbsp;</div></div>`;
    const quizmasters = showQ ? `<div class="qmpill${qmPend ? ' pending' : ''}" style="position:absolute;left:40px;top:50px;width:300px;text-align:center"><span style="display:inline-block;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:7px 16px 4px;border-radius:16px;background:var(--gold);color:var(--gold-ink);font:19px 'Luckiest Guy',Impact,sans-serif;letter-spacing:.04em;box-shadow:0 6px 18px rgba(0,0,0,.35)">${esc((S.game.settings || {}).host_label || 'YOUR QUIZMASTERS')}</span></div>
      ${qm('img/frank.webp?v=33', (S.game.settings || {}).cohost_name || 'Frank', 48, 94, -5, 0, '50% 0%/100%')}${qm('img/host.webp?v=33', (S.game.settings || {}).host_name || 'Quizmaster', 196, 100, 5, 0.1, '55% 0%/112%')}` : '';
    return `${glow('radial-gradient(900px 520px at 50% -10%,#1B5E3C 0%,transparent 70%),radial-gradient(900px 600px at 50% 120%,#4A1222 0%,#090C17 70%)')}${UI.drift(W, 60)}
      <div class="scr" style="align-items:${showQ ? 'flex-start' : 'center'};padding-top:${showQ ? 74 : 62}px;padding-left:${showQ ? 392 : 56}px">
        <h1 class="toon" style="font-size:${showQ ? 78 : 84}px;transform:rotate(-2deg)"><span class="bk" aria-hidden="true">${esc(title)}</span><span class="fr">${esc(title)}</span></h1>
        <div style="font:600 20px Inter,sans-serif;color:var(--soft);margin-top:8px">${n} ${n === 1 ? 'player' : 'players'} · let’s get quizzing!</div>
      </div>${quizmasters}${snaps}`;
  }

  function board(g, c) {
    const now = ranked(S.players, S.scores);
    if (!now.length) return lobby(g);
    const prev = c && c.round > 1 ? ranked(S.players, S.scores, c.round - 1) : null;
    const top = Math.max(1, now[0].score), lead = now[0];
    // everyone is shown: one roomy column for up to 8, then two tighter columns
    const two = now.length > 8, perCol = Math.ceil(now.length / 2);
    const rows = now;
    const rowH = two ? Math.min(66, Math.floor((520 - 8 * (perCol - 1)) / perCol)) : 0, av = two ? Math.max(26, Math.min(40, rowH - 14)) : 48;
    const move = (p, i) => { const was = prev ? prev.findIndex((q) => q.id === p.id) : i, d = was - i; return `<div style="width:${two ? 40 : 60}px;flex:none;text-align:right;font-size:${two ? 13 : 15}px;font-weight:600;color:${d > 0 ? 'var(--green)' : d < 0 ? '#FB7185' : '#6B7393'}">${prev ? (d > 0 ? '▲ ' + d : d < 0 ? '▼ ' + -d : '–') : ''}</div>`; };
    const compact = two ? `<div class="lb" style="display:grid;grid-template-columns:1fr 1fr;grid-auto-flow:column;grid-template-rows:repeat(${perCol},${rowH}px);gap:8px 14px;align-content:start">${rows.map((p, i) => `<div class="lbr ${i === 0 ? 'top' : ''}" style="gap:10px;padding:0 14px 0 10px;border-radius:14px;min-width:0"><div class="q" style="width:26px;flex:none;font-size:${rowH > 50 ? 20 : 17}px;color:${i === 0 ? 'var(--gold)' : 'var(--muted)'}">${p.rank}</div>${avatar(p, av)}
              <div style="flex:1;min-width:0;font-size:${rowH > 50 ? 18 : 16}px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(shown(p))}</div>${move(p, i)}
              <div class="q" style="width:54px;flex:none;text-align:right;font-size:${rowH > 50 ? 24 : 20}px">${p.score}</div></div>`).join('')}</div>` : '';
    return `${glow('radial-gradient(800px 520px at 18% 30%,#3A2C0C 0%,#090C17 70%)')}
      <div class="scr" style="gap:26px">
        <div class="hdr"><div class="grow"><div class="logo" style="font-size:16px;color:var(--soft)">${HOLLY}${esc(g.title)}</div><h1 class="q" style="font-size:44px;margin-top:6px">${c && c.round ? 'Standings after round ' + c.round : 'Standings'}</h1></div></div>
        <div style="flex:1;display:flex;gap:28px;min-height:0">
          <div style="position:relative;width:340px;flex:none;border-radius:28px;padding:28px;background:linear-gradient(170deg,#2A2210,#14110A);border:1px solid rgba(246,196,83,.35);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center">
            <div style="height:30px;padding:0 14px;border-radius:15px;background:var(--gold);color:var(--gold-ink);font-size:14px;font-weight:700;display:flex;align-items:center">${lead.tie ? 'Joint lead' : 'In the lead'}</div>
            <div style="position:relative;margin:10px 0">${avatar(lead, 140)}${spark(-34, -10, 28, 0)}${spark(140, 18, 20, -.8)}${spark(130, -22, 14, -1.4)}${spark(-22, 112, 16, -1.9)}</div>
            <div class="q" style="font-size:30px">${esc(shown(lead))}</div><div style="color:var(--soft)">${lead.nickname ? esc(lead.name) : ''}</div>
            <div class="q" style="font-weight:800;font-size:64px;line-height:1;color:var(--gold);margin-top:6px">${lead.score}</div><div style="color:var(--soft);font-size:15px">points</div>
          </div>
          ${two ? compact : `<div class="lb">${rows.map((p, i) => {
            const was = prev ? prev.findIndex((q) => q.id === p.id) : i, d = was - i;
            return `<div class="lbr ${i === 0 ? 'top' : ''}"><div class="q" style="width:34px;font-size:24px;color:${i === 0 ? 'var(--gold)' : 'var(--muted)'}">${p.rank}</div>${avatar(p, 48)}
              <div style="width:200px;flex:none"><div style="font-size:20px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(shown(p))}</div><div style="font-size:15px;color:var(--muted)">${p.nickname ? esc(p.name) : ''}</div></div>
              <div class="bar2"><i style="width:${Math.max(0, Math.round(100 * p.score / top))}%"></i></div>
              <div style="width:60px;text-align:right;font-size:15px;font-weight:600;color:${d > 0 ? 'var(--green)' : d < 0 ? '#FB7185' : '#6B7393'}">${prev ? (d > 0 ? '▲ ' + d : d < 0 ? '▼ ' + -d : '–') : ''}</div>
              <div class="q" style="width:70px;text-align:right;font-size:28px">${p.score}</div></div>`;
          }).join('')}</div>`}
        </div></div>`;
  }
  const spark = (x, y, z, d) => `<svg class="sp" aria-hidden="true" width="${z}" height="${z}" viewBox="0 0 24 24" style="left:${x}px;top:${y}px;animation-delay:${d}s"><path d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z" fill="#F6C453"/></svg>`;

  function end(g) {
    const r = ranked(S.players, S.scores);
    const podium = [r[1], r[0], r[2]];
    const hs = [190, 260, 150], cols = ['#C0C7D6', '#F6C453', '#D08A4E'], place = [2, 1, 3];
    const settings = g.settings || {};
    const aw = awards(S.players, Object.keys(settings.opened || {}).map((id) => ({ id })), [], S.scores, settings.opened);
    const pl = (id) => S.players.find((p) => p.id === id);
    const card = (k, t) => aw[k] && pl(aw[k].id) ? `<div class="row" style="gap:12px;padding:12px 16px;border-radius:16px;background:rgba(255,255,255,.06)">${avatar(pl(aw[k].id), 44)}<div><div class="eyebrow">${t}</div><div style="font-weight:700">${esc(shown(pl(aw[k].id)))}</div></div></div>` : '';
    return `${glow('radial-gradient(900px 600px at 50% 100%,#3A2C0C 0%,#090C17 70%)')}
      ${UI.drift(W, 60)}<div class="scr" style="align-items:center;gap:16px">
        <div class="logo">${HOLLY}${esc(g.title)}</div>
        <h1 class="q" style="font-size:64px;font-weight:800;text-align:center">${r[0] ? (r[0].tie ? 'It’s a tie!' : esc(shown(r[0])) + ' wins!') : 'Merry Christmas!'}</h1>
        <div style="flex:1;display:flex;align-items:flex-end;gap:18px;width:820px">${podium.map((p, i) => p ? `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:10px">${avatar(p, i === 1 ? 110 : 84)}<div style="font-weight:700;font-size:${i === 1 ? 24 : 19}px;text-align:center">${esc(shown(p))}</div>
            <div style="width:100%;height:${hs[i]}px;border-radius:20px 20px 0 0;background:linear-gradient(180deg,${cols[i]}40,${cols[i]}12);border:1px solid ${cols[i]}88;border-bottom:0;display:flex;flex-direction:column;align-items:center;padding-top:16px">
            <div class="q" style="font-size:52px;font-weight:800;color:${cols[i]}">${place[i]}</div><div style="font-size:20px;font-weight:700">${p.score} pts</div></div></div>` : '<div style="flex:1"></div>').join('')}</div>
        <div class="row" style="justify-content:center;gap:12px">${card('most', 'MOST CORRECT')}${card('streak', 'LONGEST STREAK')}</div>
      </div>`;
  }

  boot().catch((e) => { console.error(e); msg(`<h1 class="q" style="font-size:40px">Couldn’t load the quiz</h1><p class="muted">${esc(e.message)}</p>`); });
})();
