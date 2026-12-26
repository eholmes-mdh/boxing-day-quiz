// Quizmaster: sign in, players, questions, run the quiz, marking, scores, stats, settings.
(function () {
  const { esc, avatar, shown, ICON_NAMES, iconTile, HOLLY, ranked, awards, ordinal, joinUrl, tvUrl, shrinkImage, debounce } = UI;
  const $ = (s) => document.querySelector(s);
  const app = $('#app');
  const S = { tab: 'run', games: [], game: null, players: [], questions: [], scores: [], answers: [], buzzes: [], pf: null, qf: null, unsub: null, lockSent: null };
  const CODES = ['HOLLY', 'ROBIN', 'TINSEL', 'FROST', 'CAROL', 'BAUBLE', 'SPROUT', 'CRACKER', 'JINGLE', 'COCOA', 'SLEIGH', 'STAR'];
  const TYPES = { choice: 'Multiple choice', text: 'Typed answer', buzzer: 'Buzzer', loud: 'Out loud', hum: 'Hum it', video: 'Video (no answers)' };
  const PHASES = { players: 'Players line-up', stats: 'Stats on TV', lobby: 'Splash screen', round: 'Round title', open: 'Question open', locked: 'Answers locked', reveal: 'Answer revealed', board: 'Leaderboard', end: 'Final results' };

  function toast(msg) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
  }
  async function safe(fn) { try { return await fn(); } catch (e) { console.error(e); toast(/players_sound_unique/.test(e.message) ? 'That buzzer sound is already taken' : e.message || 'Something went wrong'); } }

  // ---------- boot ----------
  async function boot() {
    if (DB.mode === 'demo') $('#demo').classList.remove('hidden');
    const s = await DB.auth.session();
    if (!s) return renderSignIn();
    await start();
  }

  function renderSignIn() {
    app.innerHTML = `<div class="signin"><div class="panel stack">
      <div class="row">${HOLLY}<h1 style="font-size:26px">Quizmaster sign in</h1></div>
      <p class="muted" style="margin:0">Use the email and password you created in Supabase.</p>
      <form id="signin" class="stack">
        <div><label for="em">Email</label><input id="em" type="email" autocomplete="username" required></div>
        <div><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
        <button class="btn gold" type="submit">Sign in</button>
      </form></div></div>`;
    $('#signin').onsubmit = (e) => {
      e.preventDefault();
      safe(async () => { await DB.auth.signIn($('#em').value.trim(), $('#pw').value); await start(); });
    };
  }

  async function start() {
    S.games = await DB.select('games', {}, { col: 'created_at' });
    if (!S.games.length) S.games = [await createGame()];
    const saved = localStorage.getItem('bdq-host-game');
    await useGame(S.games.find((g) => g.id === saved) || S.games[S.games.length - 1]);
  }

  async function createGame() {
    const used = new Set(S.games.map((g) => g.code));
    let code = CODES.find((c) => !used.has(c));
    for (let i = 0; i < 20; i++) {
      const c = code || CODES[Math.floor(Math.random() * CODES.length)] + Math.floor(10 + Math.random() * 89);
      try { return (await DB.insert('games', { code: c, settings: { pos: 0, opened: {} } }))[0]; }
      catch (e) { code = null; }
    }
    throw new Error('Could not create a game. Try again.');
  }

  // ---------- live goal alerts (bottom corner, on every tab) ----------
  function goalBar(list) {
    let bar = document.getElementById('goalbar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'goalbar'; document.body.appendChild(bar); }
    if (list !== undefined) S.goalLive = list;
    const on = (S.game.settings || {}).goals !== false, open = S.goalOpen;
    const lines = S.goalLive === null ? '<div class="small" style="color:#FB7185">Live scores can’t be reached right now. Use the buttons when they score.</div>'
      : (S.goalLive || []).length ? S.goalLive.map((x) => `<div class="small"><b>${esc(x.line)}</b> <span class="muted">${esc(x.clock)}</span></div>`).join('') : '<div class="small muted">Checking the scores…</div>';
    bar.innerHTML = `<button class="btn small ${on ? 'green' : ''}" id="gb-toggle" style="width:100%;justify-content:space-between">⚽ Goal alerts: ${on ? 'on' : 'off'} <span>${open ? '▾' : '▴'}</span></button>
      ${open ? `<div class="stack" style="gap:8px;margin-top:10px">${lines}
        <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="gb-on" ${on ? 'checked' : ''} style="width:20px;height:20px"> Show goals on the TV</label>
        <div class="small muted">Gillingham and Spurs, checked every 30 seconds. Or press a button yourself:</div>
        <div class="row">${GOALS.TEAMS.map((t) => `<button class="btn small gold" data-goal="${t.key}">Goal ${esc(t.short)}!</button>`).join('')}</div></div>` : ''}`;
    $('#gb-toggle').onclick = () => { S.goalOpen = !S.goalOpen; goalBar(); };
    if ($('#gb-on')) $('#gb-on').onchange = (e) => safe(async () => { await setGame({ settings: settings({ goals: e.target.checked }) }); goalBar(); });
    bar.querySelectorAll('[data-goal]').forEach((b) => (b.onclick = () => {
      const t = GOALS.TEAMS.find((x) => x.key === b.dataset.goal), l = (S.goalLive || []).find((x) => x.team.key === t.key);
      sendGoal({ id: 'manual:' + Date.now(), team: t.name, short: t.short, line: '', scorer: '', min: '' });
    }));
    if (!GOALS.running()) GOALS.start((g) => { if ((S.game.settings || {}).goals !== false) sendGoal(g); }, (list) => goalBar(list));
  }
  function sendGoal(g) {
    safe(async () => { await setGame({ settings: settings({ goal: Object.assign({}, g, { at: Date.now() }) }) }); toast(`⚽ GOAL ${g.short.toUpperCase()}! Showing on the TV`); });
  }

  async function useGame(g) {
    S.game = g;
    localStorage.setItem('bdq-host-game', g.id);
    if (S.unsub) S.unsub();
    await loadAll();
    S.unsub = DB.subscribe(g.id, ['games', 'players', 'questions', 'answers', 'buzzes', 'scores'], debounce(() => safe(onData), 120));
    renderShell();
    goalBar();
  }

  async function loadAll() {
    const id = S.game.id;
    const [g, players, questions, scores, answers, buzzes] = await Promise.all([
      DB.select('games', { id }), DB.select('players', { game_id: id }, { col: 'created_at' }),
      DB.select('questions', { game_id: id }, [{ col: 'round' }, { col: 'idx' }, { col: 'created_at' }]),
      DB.select('scores', { game_id: id }, { col: 'created_at' }), DB.select('answers', { game_id: id }, { col: 'created_at' }),
      DB.select('buzzes', { game_id: id }, { col: 'created_at' })]);
    if (g[0]) S.game = g[0];
    Object.assign(S, { players, questions, scores, answers, buzzes });
  }

  async function onData() {
    await loadAll();
    await syncAnswered();
    renderData();
  }

  // Keep the TV's "who has answered" list up to date (the TV can't read answers itself)
  async function syncAnswered() {
    const c = S.game.current;
    if (!c || !c.id || !['open', 'locked'].includes(S.game.phase) || !['choice', 'text'].includes(c.type)) return;
    const ids = [...new Set(S.answers.filter((a) => a.question_id === c.id).map((a) => a.player_id))].sort();
    if (JSON.stringify(ids) !== JSON.stringify((c.answered || []).slice().sort())) await setGame({ current: Object.assign({}, c, { answered: ids }) });
  }

  async function setGame(patch) {
    Object.assign(S.game, patch);
    await DB.update('games', { id: S.game.id }, patch);
  }

  // ---------- shell ----------
  function renderShell() {
    app.innerHTML = `<div class="top">
      <div class="brand">${HOLLY}<span>${esc(S.game.title)}</span><span class="chip">Code ${esc(S.game.code)}</span></div>
      <nav class="tabs" aria-label="Sections">${[['run', 'Run the quiz'], ['players', 'Players'], ['questions', 'Questions'], ['stats', 'Stats'], ['settings', 'Settings']]
        .map(([k, l]) => `<button data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>
      <a class="btn small" href="${esc(tvUrl(S.game.code))}" target="_blank" rel="noopener">Open TV screen</a>
    </div><main id="main" class="${S.tab === 'stats' ? 'wide' : ''}"></main>`;
    app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; renderShell(); }));
    ({ run: renderRun, players: renderPlayers, questions: renderQuestions, stats: renderStats, settings: renderSettings })[S.tab]();
  }

  function renderData() {
    const brand = app.querySelector('.brand span');
    if (brand) brand.textContent = S.game.title;
    if (S.tab === 'run') renderRun();
    if (S.tab === 'players') renderPlayerList();
    if (S.tab === 'questions') renderQuestionList();
    if (S.tab === 'stats') renderStats();
  }

  // ---------- run ----------
  const pos = () => Math.min(Math.max(0, (S.game.settings && S.game.settings.pos) || 0), Math.max(0, S.questions.length - 1));
  const qAt = (i) => S.questions[i];
  const inRound = (q) => S.questions.filter((x) => x.round === q.round);
  const latest = (qid) => { const m = {}; S.answers.filter((a) => a.question_id === qid).forEach((a) => { m[a.player_id] = a; }); return m; };
  // typed or out-loud questions can be marked in parts (e.g. one per country)
  const partsOf = (q) => (q && q.type !== 'choice' ? (q.parts || q.options || []).map((x) => String(x).trim()).filter(Boolean) : []);
  const partsTicked = (qid, pid) => { const s = S.scores.find((x) => x.question_id === qid && x.player_id === pid && /^parts:/.test(x.note || '')); return new Set(s ? s.note.slice(6).split(',').filter((x) => x !== '').map(Number) : []); };
  const qScore = (qid, pid) => S.scores.filter((s) => s.question_id === qid && s.player_id === pid).reduce((a, s) => a + s.delta, 0);

  function publicCopy(q, extra) {
    const r = inRound(q).filter((x) => x.type !== 'video');
    return Object.assign({
      id: q.id, round: q.round, round_name: q.round_name, n: r.findIndex((x) => x.id === q.id) + 1, of: r.length,
      type: q.type, text: q.text, options: q.type === 'choice' ? q.options : [], media_url: q.media_url, media_type: q.media_type,
      seconds: ['choice', 'text'].includes(q.type) ? q.seconds : 0, points: q.points, answered: [], wrong: [], play: 0, reveal: null
    }, q.type === 'hum' ? { type: 'buzzer', mode: 'hum', hummer: hummerFor(q), secret: q.answer } : {}, extra || {});
  }
  // Who hums: your pick, otherwise take turns through the players
  // Who hums: your pick if you made one, otherwise a fair random pick when the question opens
  const manualHummer = (q) => { const id = ((S.game.settings || {}).hummers || {})[q.id]; return id && S.players.find((p) => p.id === id) ? id : null; };
  function hummerFor(q) {
    const c = S.game.current;
    return manualHummer(q) || (c && c.id === q.id ? c.hummer : null);
  }
  function pickHummer() {
    let done = ((S.game.settings || {}).hummed || []).filter((id) => S.players.find((p) => p.id === id));
    let pool = S.players.filter((p) => !done.includes(p.id));
    if (!pool.length) { done = []; pool = S.players.slice(); }
    const pid = pool[Math.floor(Math.random() * pool.length)].id;
    return { pid, hummed: [...done, pid] };
  }
  async function setHummer(q, pid) {
    const hummers = Object.assign({}, (S.game.settings || {}).hummers);
    if (pid) hummers[q.id] = pid; else delete hummers[q.id];
    const patch = { settings: settings({ hummers }) };
    const c = S.game.current;
    if (c && c.id === q.id && pid) patch.current = Object.assign({}, c, { hummer: pid, spin: false });
    await setGame(patch); renderRun();
  }
  const settings = (patch) => Object.assign({}, S.game.settings || {}, patch);

  async function showRound(i) {
    const q = qAt(i);
    await setGame({ phase: 'round', settings: settings({ pos: i }), current: { id: null, round: q.round, round_name: q.round_name, of: inRound(q).length } });
    renderRun();
  }
  async function openQ(i) {
    const q = qAt(i);
    const at = new Date().toISOString();
    S.lockSent = null;
    const extra = { opened_at: at }, more = {};
    if (q.type === 'hum') {
      if (!S.players.length) return toast('Add players first');
      const manual = manualHummer(q), c = S.game.current;
      if (manual) Object.assign(extra, { hummer: manual, spin: false });
      else if (c && c.id === q.id && c.hummer) Object.assign(extra, { hummer: c.hummer, spin: false });
      else { const r = pickHummer(); Object.assign(extra, { hummer: r.pid, spin: true }); more.hummed = r.hummed; }
    }
    await setGame({ phase: 'open', settings: settings(Object.assign({ pos: i, opened: Object.assign({}, (S.game.settings || {}).opened, { [q.id]: at }) }, more)), current: publicCopy(q, extra) });
    renderRun();
  }
  async function restartQ() {
    const q = qAt(pos());
    if (!confirm('Restart this question? Answers, buzzes and points for it will be cleared.')) return;
    await Promise.all(['answers', 'buzzes', 'scores'].map((t) => DB.remove(t, { game_id: S.game.id, question_id: q.id })));
    await openQ(pos());
  }
  async function lock() { await setGame({ phase: 'locked' }); renderRun(); }
  async function reveal() {
    const q = qAt(pos());
    const letter = q.type === 'choice' ? q.answer : null;
    const text = q.type === 'choice' ? (q.options['ABCD'.indexOf(letter)] || '') : (q.answer || '');
    if (q.type === 'choice') {
      await DB.remove('scores', { game_id: S.game.id, question_id: q.id, note: 'auto' });
      const rows = Object.values(latest(q.id)).filter((a) => a.choice === letter)
        .map((a) => ({ game_id: S.game.id, player_id: a.player_id, question_id: q.id, round: q.round, delta: q.points, note: 'auto' }));
      if (rows.length) await DB.insert('scores', rows);
    }
    await setGame({ phase: 'reveal', current: Object.assign({}, S.game.current, { reveal: { letter, text } }) });
    renderRun();
  }
  async function board() { await setGame({ phase: 'board' }); renderRun(); }
  // every press of Meet the players plays the intro (again)
  async function lineup() { await setGame({ phase: 'players', settings: settings({ intro: Date.now() }) }); renderRun(); }
  async function stats() { await setGame({ phase: 'stats', current: Object.assign({}, S.game.current || {}, { stats: computeStats() }) }); renderRun(); }

  // Everything the TV and phones need for the stats screen, worked out here (they can't read answers)
  function computeStats() {
    const opened = (S.game.settings || {}).opened || {};
    const asked = S.questions.filter((q) => opened[q.id] && q.type !== 'video');
    const roundIds = [...new Set(asked.map((q) => q.round))].sort((a, b) => a - b);
    const rounds = roundIds.map((r) => ({ round: r, name: (S.questions.find((q) => q.round === r) || {}).round_name || 'Round ' + r }));
    const rk = ranked(S.players, S.scores);
    const per = (pid, r) => S.scores.filter((s) => s.player_id === pid && s.round === r).reduce((a, s) => a + s.delta, 0);
    const right = (pid) => new Set(S.scores.filter((s) => s.player_id === pid && s.question_id && s.delta > 0 && s.note !== 'hum').map((s) => s.question_id)).size;
    const times = (pid) => S.answers.filter((a) => a.player_id === pid && opened[a.question_id]).map((a) => new Date(a.created_at) - new Date(opened[a.question_id])).filter((x) => x >= 0 && x < 600000);
    const players = rk.map((p) => {
      const t = times(p.id);
      const byRound = rounds.map((r) => per(p.id, r.round));
      const best = byRound.length ? byRound.indexOf(Math.max(...byRound)) : -1;
      return { id: p.id, score: p.score, rank: p.rank, tie: p.tie, byRound, correct: right(p.id), avg: t.length ? +(t.reduce((a, b) => a + b, 0) / t.length / 1000).toFixed(1) : null, nAns: t.length,
        buzz: S.scores.filter((s) => s.player_id === p.id && s.note === 'buzz' && s.delta > 0).length, bestRound: best >= 0 && byRound[best] > 0 ? rounds[best].name : null };
    });
    const aw = awards(S.players, asked, S.answers, S.scores, opened);
    const awardsOut = {};
    const fast = players.filter((p) => p.nAns >= 3 && p.avg != null).sort((a, b) => a.avg - b.avg)[0];
    if (fast) awardsOut.fastest = { id: fast.id, value: fast.avg + 's average answer' };
    const answerable = asked.filter((q) => q.type !== 'loud').length;
    const sharp = players.filter((p) => answerable).sort((a, b) => b.correct - a.correct)[0];
    if (sharp && sharp.correct) awardsOut.sharpest = { id: sharp.id, value: Math.round(100 * sharp.correct / answerable) + '% correct' };
    if (aw.streak) awardsOut.streak = aw.streak;
    const bz = players.slice().sort((a, b) => b.buzz - a.buzz)[0];
    if (bz && bz.buzz) awardsOut.buzzer = { id: bz.id, value: bz.buzz + (bz.buzz === 1 ? ' buzzer win' : ' buzzer wins') };
    // toughest and easiest questions everyone could answer on their phone
    const tested = asked.filter((q) => ['choice', 'text'].includes(q.type)).map((q) => {
      const got = new Set(S.scores.filter((s) => s.question_id === q.id && s.delta > 0).map((s) => s.player_id)).size;
      return { text: q.text, got, of: S.players.length };
    });
    const sorted = tested.slice().sort((a, b) => a.got - b.got);
    return {
      rounds, players, awards: awardsOut, asked: asked.length,
      points: S.scores.reduce((a, s) => a + s.delta, 0),
      toughest: sorted.length >= 2 ? sorted[0] : null, easiest: sorted.length >= 2 ? sorted[sorted.length - 1] : null
    };
  }
  async function finish() { await setGame({ phase: 'end' }); renderRun(); }
  async function splash() { await setGame({ phase: 'lobby' }); renderRun(); }
  async function next() {
    const i = pos() + 1;
    if (i >= S.questions.length) return finish();
    if (qAt(i).round !== qAt(i - 1).round) return showRound(i);
    return openQ(i);
  }
  async function replay() { await setGame({ current: Object.assign({}, S.game.current, { play: (S.game.current.play || 0) + 1, paused: false }) }); }

  async function mark(pid, q, delta, note) {
    await DB.remove('scores', { game_id: S.game.id, question_id: q.id, player_id: pid });
    if (delta) await DB.insert('scores', { game_id: S.game.id, player_id: pid, question_id: q.id, round: q.round, delta, note });
    const hummer = q.type === 'hum' && S.game.current && S.game.current.hummer;
    if (hummer && delta > 0 && hummer !== pid) {
      await DB.remove('scores', { game_id: S.game.id, question_id: q.id, player_id: hummer });
      await DB.insert('scores', { game_id: S.game.id, player_id: hummer, question_id: q.id, round: q.round, delta: Math.round(q.points / 2), note: 'hum' });
    }
  }
  async function buzzWrong(pid) {
    const c = S.game.current;
    await setGame({ current: Object.assign({}, c, { wrong: [...new Set([...(c.wrong || []), pid])] }) });
    renderRun();
  }
  async function clearBuzz() {
    const q = qAt(pos());
    await DB.remove('buzzes', { game_id: S.game.id, question_id: q.id });
    await setGame({ phase: 'open', current: Object.assign({}, S.game.current, { wrong: [] }) });
  }
  async function adjust(pid, d) {
    const c = S.game.current;
    await DB.insert('scores', { game_id: S.game.id, player_id: pid, question_id: null, round: c && c.round ? c.round : null, delta: d, note: 'manual' });
  }
  async function undo() {
    const last = S.scores[S.scores.length - 1];
    if (!last) return toast('Nothing to undo');
    await DB.remove('scores', { id: last.id });
    const p = S.players.find((x) => x.id === last.player_id);
    toast(`Undid ${last.delta > 0 ? '+' : ''}${last.delta} for ${shown(p)}`);
  }

  function controls(q) {
    const ph = S.game.phase, i = pos(), last = i >= S.questions.length - 1;
    const nextNew = !last && qAt(i + 1).round !== q.round;
    const nextBtn = last ? `<button class="btn gold" data-act="finish">Final results</button>` : `<button class="btn gold" data-act="next">${nextNew ? 'Next round' : 'Next question'}</button>`;
    const b = {
      lobby: `<button class="btn gold" data-act="round">Start the quiz</button><button class="btn" data-act="lineup">Show the players</button>`,
      players: `<button class="btn gold" data-act="round">Start the quiz</button><button class="btn" data-act="splash">Back to splash</button>`,
      round: `<button class="btn gold" data-act="open">Open question ${S.game.current && S.game.current.round === q.round ? inRound(q).findIndex((x) => x.id === q.id) + 1 : ''}</button>`,
      open: q.type === 'video' ? `${nextBtn}<button class="btn" data-act="replay">Play again from the start</button><button class="btn" data-act="vpause">Pause / play</button>` : `<button class="btn gold" data-act="lock">${['buzzer', 'loud', 'hum'].includes(q.type) ? 'Close question' : 'Lock answers now'}</button>${q.media_type === 'audio' ? '<button class="btn" data-act="replay">Replay clip on TV</button>' : ''}`,
      locked: `<button class="btn gold" data-act="reveal">Reveal answer</button><button class="btn" data-act="restart">Restart question</button>`,
      reveal: `${nextBtn}<button class="btn" data-act="board">Show leaderboard</button><button class="btn" data-act="stats">Show stats</button>`,
      board: `${nextBtn}<button class="btn" data-act="stats">Show stats</button>`,
      stats: `${nextBtn}<button class="btn" data-act="board">Show leaderboard</button>`,
      end: `<button class="btn" data-act="splash">Back to splash</button>`
    }[ph] || '';
    return b;
  }

  function renderRun() {
    const m = $('#main');
    if (!m || S.tab !== 'run') return;
    if (!S.questions.length) {
      m.innerHTML = `<div class="panel stack" style="max-width:640px"><h1 style="font-size:28px">No questions yet</h1><p class="muted" style="margin:0">Load a question pack (like <b>starter-questions.json</b> from the zip, kept on your computer), then add your own.</p><div class="row"><button class="btn gold" data-act="import">Load question pack</button><button class="btn" data-act="tab-questions">Write questions</button></div></div>`;
      return bindRun();
    }
    const i = pos(), q = qAt(i), ph = S.game.phase, c = S.game.current;
    const r = inRound(q), n = r.findIndex((x) => x.id === q.id) + 1;
    const showing = c && c.id === q.id;
    const opts = q.type === 'choice' ? `<div class="opts">${q.options.map((o, k) => `<div class="opt ${'ABCD'[k] === q.answer ? 'right' : ''}"><b>${'ABCD'[k]}</b> ${esc(o)}</div>`).join('')}</div>` : '';
    const media = q.media_url ? `<div class="media">${q.media_type === 'audio' ? `<audio controls src="${esc(q.media_url)}"></audio>` : q.media_type === 'video' ? `<video muted controls preload="metadata" src="${esc(q.media_url)}#t=1" style="width:100%;max-width:360px;max-height:200px;border-radius:12px;background:#000;display:block"></video><div class="small muted" style="margin-top:4px">Preview only, muted. It plays with sound on the TV.</div>` : `<img src="${esc(q.media_url)}" alt="Question picture">`}</div>` : '';
    m.innerHTML = `<div class="cols"><div class="main stack">
      <div class="panel stack">
        <div class="row"><span class="phase ${ph}"><i></i>${PHASES[ph] || ph}</span><span class="muted small">Round ${q.round} · ${esc(q.round_name)} · Question ${n} of ${r.length}</span><span class="grow"></span><span class="timer" id="timer"></span></div>
        <div class="qtext">${esc(q.text)}</div>
        ${q.type === 'hum' ? `<div class="row"><label for="hummer" style="margin:0">Who hums?</label><select id="hummer" style="max-width:280px;min-height:40px"><option value="" ${manualHummer(q) ? '' : 'selected'}>${hummerFor(q) && !manualHummer(q) ? 'Random: ' + esc(shown(S.players.find((p) => p.id === hummerFor(q)))) : 'Random, spun on the TV'}</option>${S.players.map((p) => `<option value="${p.id}" ${manualHummer(q) === p.id ? 'selected' : ''}>${esc(shown(p))}</option>`).join('')}</select><span class="small muted">${((S.game.settings || {}).hummed || []).length % Math.max(1, S.players.length)} of ${S.players.length} have had a turn this cycle. The hummer gets ${Math.round(q.points / 2)} points if someone guesses it.</span></div>` : ''}
        ${opts}
        <div class="answer"><span class="tag">Only you see this</span>Answer: <b>${esc(q.type === 'choice' ? (q.answer + '. ' + (q.options['ABCD'.indexOf(q.answer)] || '')) : (q.answer || '—'))}</b> · ${TYPES[q.type]} · ${q.points} pts${['choice', 'text'].includes(q.type) ? ' · ' + q.seconds + 's' : ''}</div>
        ${q.notes ? `<div class="small muted">Note: ${esc(q.notes)}</div>` : ''}
        ${media}
        <div class="row">${controls(q)}</div>
        <div class="row small"><button class="btn small" data-act="prev" ${i === 0 ? 'disabled' : ''}>Previous</button>
          <label for="jump" class="hidden">Go to question</label>
          <select id="jump" style="max-width:340px;min-height:36px">${S.questions.map((x, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>R${x.round}.${inRound(x).findIndex((y) => y.id === x.id) + 1} ${esc(x.text.slice(0, 60))}</option>`).join('')}</select>
          <button class="btn small" data-act="skip" ${i >= S.questions.length - 1 ? 'disabled' : ''}>Skip ahead</button>
          <span class="grow"></span>
          <button class="btn small" data-act="splash">Show splash</button><button class="btn small" data-act="lineup">Show players</button><button class="btn small" data-act="board">Show leaderboard</button><button class="btn small" data-act="stats">Show stats</button></div>
      </div>
      <div class="panel stack" id="live">${showing ? live(q) : '<p class="muted" style="margin:0">Answers appear here once you open the question.</p>'}</div>
    </div>
    <div class="side stack"><div class="panel stack"><div class="row"><h2 style="font-size:20px" class="grow">Scores</h2><button class="btn small" data-act="undo">Undo last score</button></div>
      <div class="list scores">${ranked(S.players, S.scores).map((p) => `<div class="item">${avatar(p, 34)}<span class="name grow" title="${esc(shown(p))}">${esc(shown(p))}</span>
        <button class="btn small icon" data-act="adj" data-p="${p.id}" data-d="-5" aria-label="Take 5 from ${esc(shown(p))}">−</button><span class="score">${p.score}</span>
        <button class="btn small icon" data-act="adj" data-p="${p.id}" data-d="5" aria-label="Add 5 to ${esc(shown(p))}">+</button></div>`).join('') || '<p class="muted">Add players first.</p>'}</div>
      <p class="small muted" style="margin:0">Plus and minus give 5 points, for out-loud answers or settling arguments.</p></div>
      <div class="panel stack"><div class="eyebrow">PHONES JOIN WITH</div><div class="display" style="font-size:30px;letter-spacing:.1em;color:var(--gold)">${esc(S.game.code)}</div><div class="small muted" style="overflow-wrap:anywhere">${esc(joinUrl(S.game.code))}</div></div>
    </div></div>`;
    bindRun();
    tick();
  }

  function live(q) {
    const ph = S.game.phase, c = S.game.current, players = S.players;
    if (q.type === 'video') return `<h2 style="font-size:20px">Video playing on the TV</h2><p class="muted" style="margin:0">It plays once with sound. When it ends, press <b>${pos() >= S.questions.length - 1 ? 'Final results' : 'Next question'}</b>. Nobody answers and there are no points.</p>`;
    if (q.type === 'choice') {
      const a = latest(q.id), got = players.filter((p) => a[p.id]);
      return `<div class="row"><h2 style="font-size:20px" class="grow">Answers in: ${got.length} of ${players.length}</h2></div><div class="list">${players.map((p) => {
        const x = a[p.id], ok = x && x.choice === q.answer;
        return `<div class="item">${avatar(p, 34)}<span class="name grow" title="${esc(shown(p))}">${esc(shown(p))}</span>${x ? `<span class="tile ${x.choice}" style="padding:4px 10px;border-radius:9px;box-shadow:none">${esc(x.choice)}</span>` : '<span class="muted small">Waiting…</span>'}${ph === 'reveal' && x ? `<span class="small" style="width:44px;text-align:right;color:${ok ? 'var(--green)' : 'var(--muted)'}">${ok ? '+' + q.points : '0'}</span>` : ''}</div>`;
      }).join('')}</div>`;
    }
    if (q.type === 'text' || q.type === 'loud') {
      const a = latest(q.id);
      const head = q.type === 'text' ? `Typed answers: ${Object.keys(a).length} of ${players.length}` : 'Award points for answers said out loud';
      const parts = partsOf(q);
      if (parts.length > 1) {
        const per = q.points / parts.length;
        return `<h2 style="font-size:20px">${head}</h2><p class="small muted" style="margin:0">Tick each part a player got (${Math.round(per * 10) / 10} pts each). You can change a mark any time.</p><div class="list">${players.map((p) => {
          const x = a[p.id], got = partsTicked(q.id, p.id), sc = qScore(q.id, p.id);
          return `<div class="item" style="flex-wrap:wrap">${avatar(p, 34)}<div class="grow"><div class="name" title="${esc(shown(p))}">${esc(shown(p))}</div>${q.type === 'text' ? `<div class="small" style="color:${x ? 'var(--ink)' : 'var(--muted)'}">${x ? '“' + esc(x.text) + '”' : 'No answer'}</div>` : ''}</div><span class="score" style="width:auto;min-width:36px;text-align:right">${sc}</span>
            <div class="marks" style="flex:1 1 100%;flex-wrap:wrap;justify-content:flex-start;padding-left:44px">${parts.map((pt, k) => `<button class="btn small ${got.has(k) ? 'green' : ''}" data-act="part" data-p="${p.id}" data-k="${k}" aria-pressed="${got.has(k)}">${got.has(k) ? '✓ ' : ''}${esc(pt)}</button>`).join('')}</div></div>`;
        }).join('')}</div>`;
      }
      return `<h2 style="font-size:20px">${head}</h2><p class="small muted" style="margin:0">Expected: ${esc(q.answer || '—')}. Mark each player. You can change a mark any time.</p><div class="list">${players.map((p) => {
        const x = a[p.id], sc = qScore(q.id, p.id), half = Math.round(q.points / 2);
        return `<div class="item">${avatar(p, 34)}<div class="grow"><div class="name" title="${esc(shown(p))}">${esc(shown(p))}</div>${q.type === 'text' ? `<div class="small" style="color:${x ? 'var(--ink)' : 'var(--muted)'}">${x ? '“' + esc(x.text) + '”' : 'No answer'}</div>` : ''}</div>
          <div class="marks"><button class="btn small green" data-act="mark" data-p="${p.id}" data-v="${q.points}" aria-pressed="${sc === q.points}">✓ ${q.points}</button><button class="btn small" data-act="mark" data-p="${p.id}" data-v="${half}" aria-pressed="${sc === half && half !== q.points}">½ ${half}</button><button class="btn small" data-act="mark" data-p="${p.id}" data-v="0" aria-pressed="${!sc}">✗</button></div></div>`;
      }).join('')}</div>`;
    }
    // buzzer
    const seen = new Set();
    const hum = q.type === 'hum' && c.hummer;
    const order = S.buzzes.filter((b) => b.question_id === q.id && b.player_id !== hum).filter((b) => !seen.has(b.player_id) && seen.add(b.player_id));
    const t0 = order[0] ? new Date(order[0].created_at) : null;
    const wrong = new Set(c.wrong || []);
    const won = order.find((b) => qScore(q.id, b.player_id) > 0);
    const turn = !won && order.find((b) => !wrong.has(b.player_id));
    return `<div class="row"><h2 style="font-size:20px" class="grow">Buzz order</h2><button class="btn small" data-act="clearbuzz">Clear buzzes</button></div>
      ${order.length ? '' : `<p class="muted" style="margin:0">${ph === 'open' ? 'Waiting for someone to buzz…' : 'No buzzes.'}</p>`}
      <div class="list">${order.map((b, k) => {
        const p = S.players.find((x) => x.id === b.player_id); if (!p) return '';
        const state = qScore(q.id, p.id) > 0 ? '<span style="color:var(--green);font-weight:700">Correct</span>' : wrong.has(p.id) ? '<span class="muted">Wrong</span>' : '';
        return `<div class="item"><span class="score" style="width:30px">${k + 1}</span>${avatar(p, 34)}<div class="grow"><div class="name" title="${esc(shown(p))}">${esc(shown(p))}</div><div class="small muted">${k ? '+' + ((new Date(b.created_at) - t0) / 1000).toFixed(2) + 's' : 'First!'}</div></div>${state}
        ${turn && turn.player_id === p.id ? `<button class="btn small green" data-act="mark" data-p="${p.id}" data-v="${q.points}" data-note="buzz">Correct +${q.points}</button><button class="btn small red" data-act="wrong" data-p="${p.id}">Wrong</button>` : ''}</div>`;
      }).join('')}</div>`;
  }

  function bindRun() {
    const q = qAt(pos());
    const acts = {
      import: () => importStarter(), 'tab-questions': () => { S.tab = 'questions'; renderShell(); },
      round: () => showRound(pos()), open: () => openQ(pos()), lock, reveal, next, board, stats, lineup, finish, splash, replay, restart: restartQ, vpause: async () => setGame({ current: Object.assign({}, S.game.current, { paused: !S.game.current.paused }) }),
      prev: () => showRound(Math.max(0, pos() - 1)), skip: () => showRound(Math.min(S.questions.length - 1, pos() + 1)),
      undo, clearbuzz: clearBuzz
    };
    $('#main').querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => safe(async () => {
      const a = b.dataset.act;
      if (a === 'adj') return adjust(b.dataset.p, +b.dataset.d);
      if (a === 'part') {
        const parts = partsOf(q), got = partsTicked(q.id, b.dataset.p), k = +b.dataset.k;
        if (got.has(k)) got.delete(k); else got.add(k);
        const list = [...got].sort((x, y) => x - y);
        return mark(b.dataset.p, q, Math.round(list.length * q.points / parts.length), 'parts:' + list.join(','));
      }
      if (a === 'mark') return mark(b.dataset.p, q, +b.dataset.v, b.dataset.note || (q.type === 'loud' ? 'loud' : 'mark'));
      if (a === 'wrong') return buzzWrong(b.dataset.p);
      if (acts[a]) return acts[a]();
    })));
    const hs = $('#hummer');
    if (hs) hs.onchange = () => safe(() => setHummer(q, hs.value));
    const j = $('#jump');
    if (j) j.onchange = () => safe(() => showRound(+j.value));
  }

  function tick() {
    const el = $('#timer'), c = S.game.current;
    if (!el) return;
    if (S.game.phase !== 'open' || !c || !c.seconds) { el.textContent = ''; return; }
    const left = Math.max(0, c.seconds - (Date.now() - new Date(c.opened_at)) / 1000);
    el.textContent = Math.ceil(left) + 's';
    if (left <= 0 && S.lockSent !== c.id) { S.lockSent = c.id; safe(lock); }
  }
  setInterval(() => { if (S.game && S.tab === 'run') tick(); }, 250);

  // ---------- players ----------
  function blankP() { return { id: null, name: '', nickname: '', avatar: ICON_NAMES[S.players.length % ICON_NAMES.length], photo_url: null, sound: null }; }
  function renderPlayers() {
    if (!S.pf) S.pf = blankP();
    $('#main').innerHTML = `<div class="cols"><div class="side panel stack stick" id="pform"></div><div class="main stack"><h1 style="font-size:30px" id="pcount"></h1><div class="list" id="plist"></div><p class="small muted">Add or change players any time, even during the quiz.</p></div></div>`;
    renderPlayerForm(); renderPlayerList();
  }
  function renderPlayerForm() {
    const f = S.pf;
    $('#pform').innerHTML = `<div class="eyebrow">${f.id ? 'EDIT PLAYER' : 'NEW PLAYER'}</div>
      <div class="row">${avatar(f, 72)}<div><div class="display" style="font-size:22px">${esc(f.nickname || f.name || 'New player')}</div><div class="small muted">${f.nickname ? esc(f.name) : ''}</div></div></div>
      <div><label for="p-name">Real name</label><input id="p-name" type="text" value="${esc(f.name)}" placeholder="e.g. Sam"></div>
      <div><label for="p-nick">Nickname (optional)</label><input id="p-nick" type="text" value="${esc(f.nickname || '')}" placeholder="e.g. Red Nose Sam"></div>
      <div><label>Icon</label><div class="pick">${ICON_NAMES.map((n) => `<button type="button" data-icon="${n}" aria-label="${n}" aria-pressed="${!f.photo_url && f.avatar === n}">${iconTile(n, 48)}</button>`).join('')}</div></div>
      <div><label for="p-sound">Buzzer sound</label><div class="row" style="flex-wrap:nowrap"><select id="p-sound" class="grow" style="min-width:0"><option value="">Standard buzzer</option>${SOUNDS.list.map((s) => { const t = S.players.find((p) => p.sound === s.id && p.id !== f.id); return `<option value="${s.id}" ${f.sound === s.id ? 'selected' : ''} ${t ? 'disabled' : ''}>${esc(s.name)}${t ? ' (' + esc(shown(t)) + ')' : ''}</option>`; }).join('')}</select><button class="btn small" id="p-hear" type="button">Play</button></div>
        <div class="small muted" style="margin-top:6px">Players can also pick their own on their phone.</div></div>
      <div class="row"><label class="btn small" for="p-photo" style="margin:0">${f.photo_url ? 'Change photo' : 'Use a photo instead'}</label><input id="p-photo" type="file" accept="image/*" class="hidden">${f.photo_url ? '<button class="btn small" id="p-nophoto">Remove photo</button>' : ''}</div>
      <div class="row"><button class="btn gold grow" id="p-save">${f.id ? 'Save changes' : 'Add player'}</button>${f.id ? '<button class="btn" id="p-cancel">Cancel</button>' : ''}</div>`;
    const keep = () => { f.name = $('#p-name').value; f.nickname = $('#p-nick').value; f.sound = $('#p-sound').value || null; };
    $('#p-hear').onclick = () => SOUNDS.play($('#p-sound').value || 'buzzer');
    $('#pform').querySelectorAll('[data-icon]').forEach((b) => (b.onclick = () => { keep(); f.avatar = b.dataset.icon; f.photo_url = null; renderPlayerForm(); }));
    $('#p-photo').onchange = (e) => safe(async () => { keep(); const file = e.target.files[0]; if (!file) return; toast('Uploading photo…'); f.photo_url = await DB.upload(await shrinkImage(file, 400)); renderPlayerForm(); });
    if ($('#p-nophoto')) $('#p-nophoto').onclick = () => { keep(); f.photo_url = null; renderPlayerForm(); };
    if ($('#p-cancel')) $('#p-cancel').onclick = () => { S.pf = blankP(); renderPlayerForm(); clearEditing(); formDone(); };
    $('#p-save').onclick = () => safe(async () => {
      keep();
      const row = { name: f.name.trim(), nickname: f.nickname.trim() || null, avatar: f.avatar, photo_url: f.photo_url, sound: f.sound || null };
      if (!row.name) return toast('Add a name first');
      if (f.id) await DB.update('players', { id: f.id }, row);
      else await DB.insert('players', Object.assign({ game_id: S.game.id }, row));
      toast((row.nickname || row.name) + (f.id ? ' updated' : ' added'));
      const wasEdit = !!f.id;
      S.pf = null; S.pf = blankP(); S.pf.avatar = ICON_NAMES[(S.players.length + 1) % ICON_NAMES.length]; renderPlayerForm();
      if (wasEdit) { clearEditing(); formDone(); }
    });
  }
  function renderPlayerList() {
    if (!$('#plist')) return;
    $('#pcount').textContent = S.players.length === 1 ? '1 player' : S.players.length + ' players';
    $('#plist').innerHTML = S.players.map((p) => `<div class="item">${avatar(p, 46)}<div class="grow"><div class="name" title="${esc(shown(p))}">${esc(shown(p))}</div><div class="small muted">${[p.nickname ? esc(p.name) : '', p.sound ? 'Buzzer: ' + esc(SOUNDS.name(p.sound)) : ''].filter(Boolean).join(' · ')}</div></div>
      <button class="btn small" data-edit="${p.id}">Edit</button><button class="btn small" data-del="${p.id}" aria-label="Remove ${esc(shown(p))}">Remove</button></div>`).join('') || '<p class="muted">No players yet. Add the first one.</p>';
    $('#plist').querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => { const p = S.players.find((x) => x.id === b.dataset.edit); S.pf = Object.assign({}, p, { nickname: p.nickname || '' }); renderPlayerForm(); showForm('#pform', b); }));
    $('#plist').querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => safe(async () => {
      const p = S.players.find((x) => x.id === b.dataset.del);
      if (!confirm(`Remove ${shown(p)}? Their points are removed too.`)) return;
      await DB.remove('players', { id: p.id });
    })));
  }

  // ---------- questions ----------
  function blankQ() {
    const lastQ = S.questions[S.questions.length - 1];
    return { id: null, round: lastQ ? lastQ.round : 1, round_name: lastQ ? lastQ.round_name : 'Round 1', type: 'choice', text: '', options: ['', '', '', ''], answer: 'A', media_url: null, media_type: null, seconds: 20, points: 10, notes: '' };
  }
  // Bring the edit form to the user without losing their place in a long list.
  // Side by side, the form stays pinned beside the list, so nothing scrolls.
  // Stacked (narrow screens), jump to the form; Save or Cancel brings them back.
  function showForm(sel, btn) {
    const form = $(sel); if (!form) return;
    document.querySelectorAll('.editing').forEach((e) => e.classList.remove('editing'));
    const item = btn && btn.closest('.item, .qrow'); if (item) item.classList.add('editing');
    S.backTo = null;
    const beside = item && Math.abs(form.getBoundingClientRect().left - item.getBoundingClientRect().left) > 120;
    const top = (document.querySelector('.top') || { offsetHeight: 0 }).offsetHeight;
    document.documentElement.style.setProperty('--toph', top + 'px');
    if (!beside) {
      S.backTo = window.scrollY;
      window.scrollTo({ top: form.getBoundingClientRect().top + window.scrollY - top - 12 });
    }
    form.scrollTop = 0;
    const first = form.querySelector('textarea, input[type=text]'); if (first) first.focus({ preventScroll: true });
  }
  function clearEditing() { document.querySelectorAll('.editing').forEach((e) => e.classList.remove('editing')); }
  function formDone() {
    if (S.backTo != null) { const y = S.backTo; S.backTo = null; setTimeout(() => window.scrollTo({ top: y }), 30); }
  }

  function renderQuestions() {
    if (!S.qf) S.qf = blankQ();
    $('#main').innerHTML = `<div class="cols"><div class="side panel stack stick" id="qform"></div><div class="main stack">
      <div class="row"><h1 style="font-size:30px" class="grow" id="qcount"></h1><button class="btn small" id="q-import">Load question pack</button><button class="btn small danger" id="q-clear">Delete all</button></div>
      <div id="qlist"></div></div></div>`;
    $('#q-import').onclick = () => safe(importStarter);
    $('#q-clear').onclick = () => safe(async () => {
      if (!S.questions.length || !confirm('Delete every question? This can’t be undone.')) return;
      await DB.remove('questions', { game_id: S.game.id });
      await setGame({ phase: 'lobby', current: null, settings: settings({ pos: 0 }) });
    });
    renderQuestionForm(); renderQuestionList();
  }
  function renderQuestionForm() {
    const f = S.qf, rounds = [...new Map(S.questions.map((q) => [q.round, q.round_name])).entries()];
    $('#qform').innerHTML = `<div class="eyebrow">${f.id ? 'EDIT QUESTION' : 'NEW QUESTION'}</div>
      <div class="row"><div style="width:90px"><label for="q-round">Round</label><input id="q-round" type="number" min="1" value="${f.round}"></div>
        <div class="grow"><label for="q-rname">Round name</label><input id="q-rname" type="text" list="rnames" value="${esc(f.round_name)}"><datalist id="rnames">${rounds.map((r) => `<option value="${esc(r[1])}">`).join('')}</datalist></div></div>
      <div><label for="q-type">Type</label><select id="q-type">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <div class="small muted" id="q-typehelp" style="margin-top:6px"></div></div>
      <div><label for="q-text">Question</label><textarea id="q-text" placeholder="e.g. Which saint’s day falls on Boxing Day?">${esc(f.text)}</textarea></div>
      <div id="q-opts" class="stack">${[0, 1, 2, 3].map((k) => `<div class="row"><b style="width:18px">${'ABCD'[k]}</b><input class="grow" type="text" id="q-o${k}" aria-label="Option ${'ABCD'[k]}" value="${esc(f.options[k] || '')}"></div>`).join('')}
        <div><label for="q-correct">Correct answer</label><select id="q-correct">${'ABCD'.split('').map((l) => `<option ${f.answer === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div id="q-ans"><label for="q-answer">Answer</label><input id="q-answer" type="text" value="${esc(f.type === 'choice' ? '' : f.answer || '')}" placeholder="What you’ll accept"></div>
      <div id="q-partswrap"><label for="q-parts">Mark in parts (optional)</label><textarea id="q-parts" rows="3" placeholder="One per line, e.g.&#10;Japan&#10;Brazil">${esc(partsOf(f).join('\n'))}</textarea><div class="small muted" style="margin-top:6px">For answers with several bits. You tick each part a player gets, and the points are shared between the parts.</div></div>
      <div><label>Picture or sound clip (optional)</label><div class="row"><label class="btn small" for="q-media" style="margin:0">${f.media_url ? 'Replace file' : 'Add a file'}</label><input id="q-media" type="file" accept="image/*,audio/*,video/*" class="hidden">${f.media_url ? '<button class="btn small" id="q-nomedia">Remove</button>' : ''}</div>
        ${f.media_url ? `<div class="media" style="margin-top:10px">${f.media_type === 'audio' ? `<audio controls src="${esc(f.media_url)}"></audio>` : f.media_type === 'video' ? `<video controls preload="metadata" src="${esc(f.media_url)}" style="width:100%;max-height:220px;border-radius:12px;background:#000"></video>` : `<img src="${esc(f.media_url)}" alt="">`}</div>` : ''}</div>
      <div class="row"><div class="grow" id="q-secwrap"><label for="q-sec">Seconds</label><input id="q-sec" type="number" min="5" max="300" value="${f.seconds}"></div><div class="grow"><label for="q-pts">Points</label><input id="q-pts" type="number" min="1" max="100" value="${f.points}"></div></div>
      <div><label for="q-notes">Note for you (optional)</label><input id="q-notes" type="text" value="${esc(f.notes || '')}" placeholder="e.g. accept Satsuma too"></div>
      <div class="row"><button class="btn gold grow" id="q-save">${f.id ? 'Save changes' : 'Add question'}</button>${f.id ? '<button class="btn" id="q-cancel">Cancel</button>' : ''}</div>`;
    const help = { choice: 'Players tap A, B, C or D. Scored automatically.', text: 'Players type an answer. You mark each one.', buzzer: 'First to buzz answers out loud. You judge it.', loud: 'No phones. You award points by hand.', hum: 'One player sees the song on their phone and hums it. Everyone else buzzes in. The hummer gets half points when someone guesses.', video: 'Plays a video on the TV with sound, such as a trailer to start a round. No answers or points. Add the video file below.' };
    const sync = () => {
      const t = $('#q-type').value;
      $('#q-opts').classList.toggle('hidden', t !== 'choice');
      $('#q-ans').classList.toggle('hidden', t === 'choice' || t === 'video');
      $('#q-pts').closest('.grow').classList.toggle('hidden', t === 'video');
      $('#q-partswrap').classList.toggle('hidden', !['text', 'loud'].includes(t));
      $('#q-secwrap').classList.toggle('hidden', !['choice', 'text'].includes(t));
      $('#q-typehelp').textContent = help[t];
    };
    sync();
    $('#q-type').onchange = sync;
    const keep = () => {
      Object.assign(f, { round: Math.max(1, parseInt($('#q-round').value, 10) || 1), round_name: $('#q-rname').value.trim() || 'Round ' + $('#q-round').value, type: $('#q-type').value, text: $('#q-text').value.trim(),
        options: [0, 1, 2, 3].map((k) => $('#q-o' + k).value.trim()), seconds: Math.max(5, parseInt($('#q-sec').value, 10) || 20), points: Math.max(1, parseInt($('#q-pts').value, 10) || 10), notes: $('#q-notes').value.trim() });
      f.answer = f.type === 'choice' ? $('#q-correct').value : $('#q-answer').value.trim();
      f.parts = $('#q-parts').value.split('\n').map((x) => x.trim()).filter(Boolean);
    };
    $('#q-media').onchange = (e) => safe(async () => {
      keep(); const file = e.target.files[0]; if (!file) return;
      const audio = /^audio\//.test(file.type), video = /^video\//.test(file.type);
      if (DB.mode === 'demo' && (audio || video) && file.size > 1500000) return toast('In demo mode keep clips under 1.5 MB. Go live for bigger files.');
      if (file.size > 45000000) return toast('That file is too big (over 45 MB)');
      toast('Uploading…');
      f.media_url = await DB.upload(audio || video ? file : await shrinkImage(file, 1600)); f.media_type = audio ? 'audio' : video ? 'video' : 'image';
      renderQuestionForm();
    });
    if ($('#q-nomedia')) $('#q-nomedia').onclick = () => { keep(); f.media_url = null; f.media_type = null; renderQuestionForm(); };
    if ($('#q-cancel')) $('#q-cancel').onclick = () => { S.qf = blankQ(); renderQuestionForm(); clearEditing(); formDone(); };
    $('#q-save').onclick = () => safe(async () => {
      keep();
      if (!f.text) return toast('Write the question first');
      if (f.type === 'choice' && f.options.some((o) => !o)) return toast('Fill in all four options');
      if (f.type === 'video' && f.media_type !== 'video') return toast('Add the video file first');
      const row = { round: f.round, round_name: f.round_name, type: f.type, text: f.text, options: f.type === 'choice' ? f.options : (['text', 'loud'].includes(f.type) ? f.parts : []), answer: f.answer || null, media_url: f.media_url, media_type: f.media_type, seconds: f.seconds, points: f.points, notes: f.notes || null };
      if (f.id) await DB.update('questions', { id: f.id }, row);
      else {
        const same = S.questions.filter((q) => q.round === f.round);
        await DB.insert('questions', Object.assign({ game_id: S.game.id, idx: same.length ? Math.max(...same.map((q) => q.idx)) + 1 : 0 }, row));
      }
      // keep one name per round
      const rename = S.questions.filter((q) => q.round === f.round && q.round_name !== f.round_name);
      await Promise.all(rename.map((q) => DB.update('questions', { id: q.id }, { round_name: f.round_name })));
      toast(f.id ? 'Question saved' : 'Question added');
      const keepRound = { round: f.round, round_name: f.round_name, type: f.type, seconds: f.seconds, points: f.points };
      const wasEdit = !!f.id;
      S.qf = Object.assign(blankQ(), keepRound); renderQuestionForm();
      if (wasEdit) { clearEditing(); formDone(); }
    });
  }
  function renderQuestionList() {
    if (!$('#qlist')) return;
    $('#qcount').textContent = S.questions.length === 1 ? '1 question' : S.questions.length + ' questions';
    const rounds = [...new Set(S.questions.map((q) => q.round))];
    $('#qlist').innerHTML = rounds.map((r) => {
      const list = S.questions.filter((q) => q.round === r);
      return `<div class="panel" style="margin-bottom:16px"><div class="row" style="flex-wrap:nowrap"><h2 style="font-size:20px;margin:0;min-width:0" class="grow">Round ${r} · ${esc(list[0].round_name)}</h2><button class="btn small danger" data-rdel="${r}" style="flex:none">Delete round</button></div>${list.map((q, k) => `<div class="qrow"><span class="n">${k + 1}</span><div class="grow"><div>${esc(q.text)}</div>
        <div class="small muted" style="margin-top:4px"><span class="badge">${TYPES[q.type]}</span> ${q.media_type ? `<span class="badge">${q.media_type === 'audio' ? 'Sound clip' : q.media_type === 'video' ? 'Video' : 'Picture'}</span>` : ''} ${q.type === 'video' ? '' : 'Answer: '}${q.type === 'video' ? '' : esc(q.type === 'choice' ? q.answer + '. ' + (q.options['ABCD'.indexOf(q.answer)] || '') : q.answer || '—')}${partsOf(q).length > 1 ? ` <span class="badge">${partsOf(q).length} parts</span>` : ''}</div></div>
        <div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn small icon" data-up="${q.id}" aria-label="Move up" ${k === 0 ? 'disabled' : ''}>↑</button><button class="btn small icon" data-down="${q.id}" aria-label="Move down" ${k === list.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn small" data-qedit="${q.id}">Edit</button><button class="btn small icon" data-qdel="${q.id}" aria-label="Delete question">✕</button></div></div>`).join('')}</div>`;
    }).join('') || '<div class="panel"><p class="muted" style="margin:0">No questions yet. Write one, or load the starter pack.</p></div>';
    const L = $('#qlist');
    L.querySelectorAll('[data-qedit]').forEach((b) => (b.onclick = () => { const q = S.questions.find((x) => x.id === b.dataset.qedit); S.qf = JSON.parse(JSON.stringify(q)); while (S.qf.options.length < 4) S.qf.options.push(''); renderQuestionForm(); showForm('#qform', b); }));
    L.querySelectorAll('[data-qdel]').forEach((b) => (b.onclick = () => safe(async () => { if (confirm('Delete this question?')) await DB.remove('questions', { id: b.dataset.qdel }); })));
    L.querySelectorAll('[data-rdel]').forEach((b) => (b.onclick = () => safe(async () => {
      const r = Number(b.dataset.rdel), list = S.questions.filter((q) => q.round === r);
      if (!confirm(`Delete Round ${r} · ${list[0].round_name} and its ${list.length} ${list.length === 1 ? 'question' : 'questions'}? This can’t be undone. Points already scored are kept.`)) return;
      await DB.remove('questions', { game_id: S.game.id, round: r });
      // close the gap so the rounds stay numbered 1, 2, 3…
      const later = S.questions.filter((q) => q.round > r);
      await Promise.all(later.map((q) => DB.update('questions', { id: q.id }, { round: q.round - 1 })));
      toast(`Round ${r} deleted`);
    })));
    const move = (id, d) => safe(async () => {
      const q = S.questions.find((x) => x.id === id), list = S.questions.filter((x) => x.round === q.round);
      const k = list.indexOf(q), j = k + d; if (j < 0 || j >= list.length) return;
      [list[k], list[j]] = [list[j], list[k]];
      await Promise.all(list.map((x, n) => (x.idx !== n ? DB.update('questions', { id: x.id }, { idx: n }) : null)));
    });
    L.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => move(b.dataset.up, -1)));
    L.querySelectorAll('[data-down]').forEach((b) => (b.onclick = () => move(b.dataset.down, 1)));
  }

  // The starter pack is kept off the website (so nobody can read the answers): pick the file from your computer
  function importStarter() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => safe(async () => {
      const f = inp.files[0]; if (!f) return;
      let pack;
      try { pack = JSON.parse(await f.text()); } catch (e) { throw new Error('That file isn’t a question pack'); }
      if (!pack || !Array.isArray(pack.rounds)) throw new Error('That file isn’t a question pack');
      await importPack(pack);
    });
    inp.click();
  }
  async function importPack(pack) {
    const offset = S.questions.length ? Math.max(...S.questions.map((q) => q.round)) : 0;
    const rows = [];
    pack.rounds.forEach((r, ri) => r.questions.forEach((q, qi) => rows.push({
      game_id: S.game.id, round: offset + ri + 1, round_name: r.name, idx: qi, type: q.type || r.type || 'choice', text: q.text,
      options: q.options || [], answer: q.answer, media_url: null, media_type: null, seconds: q.seconds || r.seconds || 20, points: q.points || r.points || 10, notes: q.notes || null,
      _media: q.image || q.audio || q.video || null
    })));
    // pictures and sound clips travel inside the pack; upload them first
    const withMedia = rows.filter((r) => r._media && /^data:(image|audio|video)\//.test(r._media));
    if (withMedia.length) toast('Uploading ' + withMedia.length + (withMedia.length === 1 ? ' file…' : ' files…'));
    for (const r of withMedia) {
      const blob = await (await fetch(r._media)).blob();
      const kind = blob.type.startsWith('audio/') ? 'audio' : blob.type.startsWith('video/') ? 'video' : 'image';
      const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '');
      r.media_url = await DB.upload(new File([blob], 'question.' + ext, { type: blob.type }));
      r.media_type = kind;
    }
    rows.forEach((r) => delete r._media);
    await DB.insert('questions', rows);
    toast(rows.length + (rows.length === 1 ? ' question added' : ' questions added'));
  }

  // ---------- stats ----------
  function renderStats() {
    const m = $('#main');
    if (!m) return;
    const rounds = [...new Map(S.questions.map((q) => [q.round, q.round_name])).entries()];
    const rk = ranked(S.players, S.scores);
    const opened = (S.game.settings || {}).opened || {};
    const aw = awards(S.players, S.questions, S.answers, S.scores, opened);
    const per = (pid, r) => S.scores.filter((s) => s.player_id === pid && s.round === r).reduce((a, s) => a + s.delta, 0);
    const best = Object.fromEntries(rounds.map(([r]) => [r, Math.max(0, ...S.players.map((p) => per(p.id, r)))]));
    const asked = Object.keys(opened).length;
    const right = (pid) => new Set(S.scores.filter((s) => s.player_id === pid && s.question_id && s.delta > 0).map((s) => s.question_id)).size;
    const avgT = (pid) => { const l = S.answers.filter((a) => a.player_id === pid && opened[a.question_id]).map((a) => new Date(a.created_at) - new Date(opened[a.question_id])).filter((x) => x >= 0 && x < 600000); return l.length ? (l.reduce((a, b) => a + b, 0) / l.length / 1000).toFixed(1) + 's' : '—'; };
    const card = (k, title, color) => { const a = aw[k]; const p = a && S.players.find((x) => x.id === a.id); return `<div class="panel row" style="padding:16px">${p ? avatar(p, 54) : iconTile('star', 54)}<div><div class="eyebrow" style="color:${color}">${title}</div><div class="display" style="font-size:19px">${p ? esc(shown(p)) : 'Not yet'}</div><div class="small muted">${a ? esc(a.value) : 'Needs a few more questions'}</div></div></div>`; };
    const lead = rk[0] && rk[1] ? (rk[0].score === rk[1].score ? 'It’s neck and neck at the top' : `${esc(shown(rk[0]))} leads by ${rk[0].score - rk[1].score} points`) : 'Stats';
    m.innerHTML = `<div class="stack"><div class="row"><h1 style="font-size:30px" class="grow">${asked ? lead : 'Stats appear once the quiz starts'}</h1>${asked ? '<button class="btn gold" id="st-tv">Show stats on the TV</button>' : ''}</div>
      <div class="grid2">${card('fastest', 'FASTEST FINGER', 'var(--gold)')}${card('streak', 'LONGEST STREAK', 'var(--green)')}${card('most', 'MOST CORRECT', '#9BD8FF')}</div>
      <div class="panel tablewrap"><table><thead><tr><th scope="col">Player</th>${rounds.map(([r, n]) => `<th scope="col">${esc(n)}</th>`).join('')}<th scope="col">Total</th><th scope="col">Correct</th><th scope="col">Avg. time</th></tr></thead>
      <tbody>${rk.map((p) => `<tr><th scope="row" style="font-weight:600">${UI.ordinal(p.rank)} · ${esc(shown(p))}</th>${rounds.map(([r]) => { const v = per(p.id, r); return `<td class="${v && v === best[r] ? 'best' : ''}">${v}</td>`; }).join('')}<td><b>${p.score}</b></td><td>${right(p.id)}${asked ? ' / ' + asked : ''}</td><td>${avgT(p.id)}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">Green marks the best score in each round. Manual plus and minus points count towards the round that was on screen.</p></div>`;
    const st = $('#st-tv');
    if (st) st.onclick = () => safe(async () => { await stats(); toast('Stats are on the TV'); });
  }

  // ---------- settings ----------
  function audioRow(k, label, builtIn, help) {
    const st = (S.game && S.game.settings) || {}, url = st[k + '_url'];
    return `<div><label>${label}</label><div class="row" style="flex-wrap:wrap">${url ? `<span class="badge" style="text-transform:none;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Your file: ${esc(st[k + '_name'] || 'audio file')}</span><button class="btn small" id="s-${k}-play">Play</button><button class="btn small" id="s-${k}-clear">Use ${builtIn.toLowerCase()}</button>` : `<span class="small muted">${builtIn}</span>`}<label class="btn small" for="s-${k}" style="margin:0">${url ? 'Replace' : 'Upload your own audio file'}</label><input id="s-${k}" type="file" accept="audio/*" class="hidden"></div>
      <div class="small muted" style="margin-top:6px">${help}</div></div>`;
  }

  function renderSettings() {
    const g = S.game;
    $('#main').innerHTML = `<div class="cols"><div class="main stack">
      <div class="panel stack"><h2 style="font-size:22px">This quiz</h2>
        <div><label for="s-title">Title</label><input id="s-title" type="text" value="${esc(g.title)}"></div>
        <div><label for="s-sub">Line under the title</label><input id="s-sub" type="text" value="${esc(g.subtitle)}"></div>
        <label style="display:flex;align-items:center;gap:10px;color:var(--ink);font-weight:600"><input id="s-host" type="checkbox" style="width:22px;height:22px" ${(g.settings || {}).host_photo !== false ? 'checked' : ''}> Show my title artwork and cartoon on the TV splash screen</label>
        <label style="display:flex;align-items:center;gap:10px;color:var(--ink);font-weight:600"><input id="s-music" type="checkbox" style="width:22px;height:22px" ${(g.settings || {}).music !== false ? 'checked' : ''}> Play the theme tune on the TV splash screen and Meet the players</label>
        <label style="display:flex;align-items:center;gap:10px;color:var(--ink);font-weight:600"><input id="s-ticks" type="checkbox" style="width:22px;height:22px" ${(g.settings || {}).ticks !== false ? 'checked' : ''}> Tick-tock while the question timer runs</label>
        ${audioRow('theme', 'Theme tune', 'Built-in festive tune', 'An MP3 or similar. It loops on the TV splash screen and Meet the players, audio only.')}
        ${audioRow('tick', 'Tick-tock sound', 'Built-in tick-tock', 'Loops while a question’s timer runs, and stops when time is up or you lock answers.')}
        <div><label for="s-vol">Theme tune volume</label><select id="s-vol">${[['0.25', 'Quiet'], ['0.5', 'Medium'], ['0.8', 'Loud']].map(([v, l]) => `<option value="${v}" ${String((g.settings || {}).music_volume == null ? 0.5 : g.settings.music_volume) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div><label for="s-qmname">Your name on the TV (splash screen and Meet the players)</label><input id="s-qmname" type="text" maxlength="30" value="${esc((g.settings || {}).host_name || 'Quizmaster')}" placeholder="Quizmaster"></div>
        <div><label for="s-dogname">Frank’s name on the TV</label><input id="s-dogname" type="text" maxlength="20" value="${esc((g.settings || {}).cohost_name == null ? 'Frank' : g.settings.cohost_name)}" placeholder="Leave empty to hide it on the splash"></div>
        <div><label for="s-label">Banner above your names (splash screen and Meet the players)</label><input id="s-label" type="text" maxlength="40" value="${esc((g.settings || {}).host_label == null ? 'YOUR QUIZMASTERS' : g.settings.host_label)}" placeholder="Leave empty to hide the label"></div>
        <div><label for="s-code">Join code</label><input id="s-code" type="text" value="${esc(g.code)}" style="text-transform:uppercase;max-width:220px"></div>
        <div><button class="btn gold" id="s-save">Save</button></div></div>
      <div class="panel stack"><h2 style="font-size:22px">Links</h2>
        <div><label>TV screen (open on the laptop plugged into the TV)</label><div class="copy"><code>${esc(tvUrl(g.code))}</code><button class="btn small" data-copy="${esc(tvUrl(g.code))}">Copy</button></div></div>
        <div><label>Phones (also shown as a QR code on the TV)</label><div class="copy"><code>${esc(joinUrl(g.code))}</code><button class="btn small" data-copy="${esc(joinUrl(g.code))}">Copy</button></div></div></div>
    </div><div class="side stack">
      <div class="panel stack"><h2 style="font-size:22px">Start again</h2><p class="small muted" style="margin:0">Clears all scores, answers and buzzes and goes back to the splash screen. Players and questions stay.</p><button class="btn red" id="s-reset">Reset scores</button></div>
      <div class="panel stack"><h2 style="font-size:22px">Other quizzes</h2>
        <select id="s-game" aria-label="Choose quiz">${S.games.map((x) => `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.title)} (${esc(x.code)})</option>`).join('')}</select>
        <button class="btn" id="s-new">New quiz</button>
        <div style="border-top:1px solid var(--line);margin-top:6px;padding-top:12px" class="stack">
          <label for="s-delpick">Delete a quiz</label>
          <select id="s-delpick">${S.games.map((x) => `<option value="${x.id}">${esc(x.title)} (${esc(x.code)})${x.id === g.id ? ' · open now' : ''}</option>`).join('')}</select>
          <button class="btn danger" id="s-del" ${S.games.length < 2 ? 'disabled title="You need at least one quiz. Make a new one first."' : ''}>Delete this quiz…</button>
          ${S.games.length < 2 ? '<div class="small muted">This is your only quiz, so it can’t be deleted. Make a new one first.</div>' : ''}
          <div id="s-delbox"></div>
        </div></div>
      ${DB.mode === 'live' ? '<div class="panel"><button class="btn" id="s-out">Sign out</button></div>' : ''}
    </div></div>`;
    ['theme', 'tick'].forEach((k) => {
      const inp = $('#s-' + k);
      if (inp) inp.onchange = (e) => safe(async () => {
        const file = e.target.files[0]; if (!file) return;
        if (!/^audio\//.test(file.type)) return toast('That isn’t an audio file');
        if (DB.mode === 'demo' && file.size > 1500000) return toast('In demo mode keep it under 1.5 MB. Go live for bigger files.');
        if (file.size > 40000000) return toast('That file is too big (over 40 MB)');
        toast('Uploading…');
        const url = await DB.upload(file);
        await setGame({ settings: settings(k === 'theme' ? { theme_url: url, theme_name: file.name, music: true } : { tick_url: url, tick_name: file.name, ticks: true }) });
        toast('Sound saved'); renderSettings();
      });
      const clr = $('#s-' + k + '-clear');
      if (clr) clr.onclick = () => safe(async () => { await setGame({ settings: settings({ [k + '_url']: null, [k + '_name']: null }) }); renderSettings(); });
      const play = $('#s-' + k + '-play');
      if (play) play.onclick = () => {
        if (S.preview && !S.preview.paused) { S.preview.pause(); document.querySelectorAll('[id$=-play]').forEach((x) => (x.textContent = 'Play')); if (S.previewKey === k) return; }
        S.previewKey = k; S.preview = new Audio(S.game.settings[k + '_url']); S.preview.play().catch(() => toast('Could not play that file'));
        play.textContent = 'Stop'; S.preview.onended = () => { play.textContent = 'Play'; };
      };
    });
    $('#s-save').onclick = () => safe(async () => {
      const code = $('#s-code').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 3) return toast('Use a code of at least 3 letters');
      await setGame({ title: $('#s-title').value.trim() || 'The Boxing Day Quiz', subtitle: $('#s-sub').value.trim(), code, settings: settings({ host_photo: $('#s-host').checked, host_label: $('#s-label').value.trim(), host_name: $('#s-qmname').value.trim() || 'Quizmaster', cohost_name: $('#s-dogname').value.trim(), music: $('#s-music').checked, ticks: $('#s-ticks').checked, music_volume: parseFloat($('#s-vol').value) }) });
      toast('Saved'); renderShell();
    });
    $('#main').querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Copied'), () => toast('Copy failed'))));
    $('#s-reset').onclick = () => safe(async () => {
      if (!confirm('Reset all scores, answers and buzzes?')) return;
      await Promise.all(['answers', 'buzzes', 'scores'].map((t) => DB.remove(t, { game_id: g.id })));
      await setGame({ phase: 'lobby', current: null, settings: settings({ pos: 0, opened: {}, hummed: [] }) });
      toast('Reset. Back to the splash screen.');
    });
    $('#s-game').onchange = (e) => safe(() => useGame(S.games.find((x) => x.id === e.target.value)));
    $('#s-new').onclick = () => safe(async () => { const ng = await createGame(); S.games.push(ng); S.tab = 'players'; await useGame(ng); });
    // deleting is two steps: a warning, then typing the quiz's join code exactly
    $('#s-del').onclick = () => {
      const victim = S.games.find((x) => x.id === $('#s-delpick').value);
      if (!victim || S.games.length < 2) return;
      const box = $('#s-delbox');
      box.innerHTML = `<div class="panel stack" style="border:2px solid #E5384F;background:rgba(229,56,79,.08)">
        <div style="font-weight:800;color:#FB7185">Step 1 of 2: are you sure?</div>
        <div>This permanently deletes <b>${esc(victim.title)} (${esc(victim.code)})</b>, with all its players, questions, answers and scores. It can’t be undone.</div>
        <div class="row"><button class="btn" id="s-del-no">No, keep it</button><button class="btn danger" id="s-del-yes1">Yes, continue</button></div></div>`;
      $('#s-del-no').onclick = () => { box.innerHTML = ''; };
      $('#s-del-yes1').onclick = () => {
        box.innerHTML = `<div class="panel stack" style="border:2px solid #E5384F;background:rgba(229,56,79,.08)">
          <div style="font-weight:800;color:#FB7185">Step 2 of 2: type the join code to confirm</div>
          <div>Type <b style="letter-spacing:.1em">${esc(victim.code)}</b> below to delete <b>${esc(victim.title)}</b> forever.</div>
          <input id="s-del-code" type="text" autocomplete="off" spellcheck="false" aria-label="Type the join code to confirm" style="text-transform:uppercase;letter-spacing:.1em">
          <div class="row"><button class="btn" id="s-del-no2">Cancel</button><button class="btn red" id="s-del-yes2" disabled>Delete forever</button></div></div>`;
        const inp = $('#s-del-code'), go = $('#s-del-yes2');
        inp.focus();
        inp.oninput = () => { go.disabled = inp.value.trim().toUpperCase() !== String(victim.code).toUpperCase(); };
        $('#s-del-no2').onclick = () => { box.innerHTML = ''; };
        go.onclick = () => safe(async () => {
          if (inp.value.trim().toUpperCase() !== String(victim.code).toUpperCase()) return toast('The code didn’t match. Nothing was deleted.');
          go.disabled = true;
          await DB.remove('games', { id: victim.id });
          S.games = S.games.filter((x) => x.id !== victim.id);
          toast(`Deleted ${victim.title} (${victim.code})`);
          if (victim.id === S.game.id) await useGame(S.games[0]); else renderSettings();
        });
      };
    };
    if ($('#s-out')) $('#s-out').onclick = () => safe(async () => { await DB.auth.signOut(); location.reload(); });
  }

  boot().catch((e) => { console.error(e); app.innerHTML = `<div class="signin"><div class="panel"><h1 style="font-size:24px">Couldn’t start</h1><p>${esc(e.message)}</p></div></div>`; });
})();
