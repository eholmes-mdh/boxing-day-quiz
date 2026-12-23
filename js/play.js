// Phone: join with a code, pick who you are, answer, type, buzz, see how you did.
(function () {
  const { esc, avatar, shown, garland, confetti, ranked, ordinal, gameByCode, qs, debounce } = UI;
  const app = document.getElementById('app');
  const S = { game: null, players: [], scores: [], buzzes: [], me: null, picked: null, key: '', draft: {}, sent: {}, celebrated: {} };
  const deco = `${garland(390, 130, .8)}`;
  SNOWFX.start(null, { area: 9000 });
  // Demo mode keeps 'who am I' per tab so several test phones can share one browser
  const box = () => (DB.mode === 'demo' ? sessionStorage : localStorage);
  const store = (k, v) => { try { v === undefined ? box().removeItem(k) : box().setItem(k, JSON.stringify(v)); } catch (e) {} };
  const read = (k) => { try { return JSON.parse(box().getItem(k)); } catch (e) { return null; } };

  function toast(m) { if (/players_sound_unique/.test(m)) m = 'Someone just took that sound. Pick another.'; document.querySelectorAll('.toast').forEach((x) => x.remove()); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3000); }

  function askCode(err) {
    app.innerHTML = `${deco}<div class="wait" style="margin-top:12vh;align-items:stretch">
      <div class="row" style="justify-content:center;font-weight:600;color:var(--soft)">${UI.HOLLY} Boxing Day Quiz</div>
      <h1 class="center">Enter the code on the TV</h1>
      <form id="cf" class="stack" style="display:flex;flex-direction:column;gap:12px">
        <label for="code" class="hidden">Join code</label>
        <input id="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="HOLLY" style="text-align:center;font:800 30px Sora,Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;min-height:64px">
        ${err ? `<p class="center" style="color:#FB7185;margin:0">${esc(err)}</p>` : ''}
        <button class="btn gold" style="min-height:56px;font-size:18px">Join</button>
      </form></div>`;
    document.getElementById('cf').onsubmit = (e) => { e.preventDefault(); join(document.getElementById('code').value); };
  }

  async function join(code) {
    app.innerHTML = `${deco}<div class="wait"><p class="big">Connecting…</p></div>`;
    const slow = setTimeout(() => askCode('Can’t reach the quiz. Check your Wi-Fi and try again.'), 10000);
    try {
      const g = await gameByCode(code);
      clearTimeout(slow);
      if (!g) return askCode('No quiz with that code. Check the TV.');
      S.game = g;
      history.replaceState(null, '', '?code=' + encodeURIComponent(g.code));
      S.me = read('bdq-me-' + g.id);
      if (S.stop) S.stop();
      S.stop = DB.subscribe(g.id, ['games', 'players', 'scores', 'buzzes'], debounce(load, 80));
    } catch (e) { clearTimeout(slow); askCode(e.message); }
  }

  function leave() {
    if (S.game) store('bdq-me-' + S.game.id);
    try { if (S.stop) S.stop(); } catch (e) {}
    S.stop = null;
    Object.assign(S, { game: null, players: [], scores: [], buzzes: [], me: null, picked: null, key: '', view: null, firstSetup: false });
    history.replaceState(null, '', location.pathname);
    askCode(); window.scrollTo({ top: 0 });
  }

  async function load() {
    if (!S.game) return;
    const id = S.game.id;
    const [g, players, scores, buzzes] = await Promise.all([DB.select('games', { id }), DB.select('players', { game_id: id }, { col: 'created_at' }), DB.select('scores', { game_id: id }), DB.select('buzzes', { game_id: id }, { col: 'created_at' })]);
    if (!g[0]) return askCode('That quiz has ended.');
    Object.assign(S, { game: g[0], players, scores, buzzes });
    if (S.me && !players.find((p) => p.id === S.me)) { S.me = null; store('bdq-me-' + id); }
    render();
  }

  const myScore = () => S.scores.filter((s) => s.player_id === S.me).reduce((a, s) => a + s.delta, 0);
  const myQ = (qid) => S.scores.filter((s) => s.player_id === S.me && s.question_id === qid).reduce((a, s) => a + s.delta, 0);
  const meP = () => S.players.find((p) => p.id === S.me);

  function render(force) {
    const g = S.game, c = g.current || {};
    if (!S.me) return pick();
    const mineBuzz = S.buzzes.filter((b) => b.question_id === c.id).map((b) => b.player_id).join();
    const picking = S.view === 'settings' && ['lobby', 'round', 'board', 'end'].includes(g.phase);
    const key = JSON.stringify([g.phase, c.id, c.stats ? c.stats.points + ':' + c.stats.asked : 0, c.reveal, c.wrong, c.play, myScore(), myQ(c.id), mineBuzz, S.sent[c.id], meP(), picking, picking ? S.players.map((x) => [x.id, x.sound, x.name, x.nickname, x.avatar, x.photo_url]) : 0]);
    const nk = document.getElementById('nick');
    if (nk) S.nickDraft = nk.value;
    if (key === S.key && !force) return;
    // keep a half-typed answer through refreshes
    const ta = document.getElementById('ta');
    if (ta) S.draft[c.id] = ta.value;
    S.key = key;
    const p = meP();
    const head = `${deco}<div class="me">${avatar(p, 40)}<div class="grow" style="font-weight:700">${esc(shown(p))}</div><div class="pts">${myScore()} pts</div><button class="btn small icon" id="gear" aria-label="Player settings" style="margin-left:4px"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button></div>`;
    const v = picking ? settingsView : { lobby: waiting, players: waiting, round: roundView, open: qView, locked: qView, reveal: qView, board: boardView, stats: statsView, end: endView }[g.phase] || waiting;
    app.innerHTML = head + v(g, c);
    bind(g, c);
    timer();
  }

  function pick() {
    const sel = S.picked;
    app.innerHTML = `${deco}<div class="row" style="font-weight:600;color:var(--soft)">${UI.HOLLY} ${esc(S.game.title)}</div><h1>Who’s playing on this phone?</h1>
      ${S.players.length ? `<div class="who">${S.players.map((p) => `<button data-id="${p.id}" aria-pressed="${sel === p.id}">${avatar(p, 48)}<span class="grow"><span style="display:block;font-weight:700;font-size:17px">${esc(shown(p))}</span><span class="muted small" style="font-size:14px">${p.nickname ? esc(p.name) : ''}</span></span></button>`).join('')}</div>
      <button class="btn gold" id="go" style="min-height:58px;font-size:18px;margin-top:auto" ${sel ? '' : 'disabled'}>${sel ? 'Join as ' + esc(shown(S.players.find((p) => p.id === sel))) : 'Pick your name'}</button>`
        : '<div class="wait"><p class="big">No players yet</p><p class="muted">Ask the quizmaster to add you. This page updates by itself.</p></div>'}
      <button class="btn small" id="leave" style="align-self:center;background:none;border:0;color:var(--soft);text-decoration:underline">Wrong quiz? Enter a different code</button>`;
    app.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => { S.picked = b.dataset.id; pick(); }));
    const go = document.getElementById('go');
    const lv = document.getElementById('leave');
    if (lv) lv.onclick = leave;
    if (go) go.onclick = () => { S.me = S.picked; store('bdq-me-' + S.game.id, S.me); const p = meP(); if (p && !p.sound) { S.view = 'settings'; S.firstSetup = true; } S.key = ''; SOUNDS.ctx(); render(); };
  }

  function waiting(g) {
    const p = meP();
    return `<div class="wait"><div class="big">You’re in!</div><p class="muted" style="margin:0;font-size:17px">Watch the TV. Questions will appear here.</p>
      <div class="panel" style="padding:14px 16px;display:flex;align-items:center;gap:12px;text-align:left;width:100%"><div class="grow"><div class="muted" style="font-size:13px;font-weight:600">YOUR BUZZER SOUND</div><div style="font-weight:700">${esc(p && p.sound ? SOUNDS.name(p.sound) : 'Not chosen yet')}</div></div><button class="btn small gold" id="choose">Settings</button></div>
      <button class="btn small" id="swap">Not ${esc(shown(p))}? Switch player</button></div>`;
  }
  function settingsView() {
    const p = meP(), first = !p.sound && S.firstSetup;
    const nick = S.nickDraft != null ? S.nickDraft : p.nickname || '';
    return `<h1>${first ? 'Set up your player' : 'Player settings'}</h1>
      <div class="panel stack" style="display:flex;flex-direction:column;gap:12px">
        <div><label for="nick">Nickname</label><div class="row" style="flex-wrap:nowrap"><input id="nick" type="text" maxlength="24" value="${esc(nick)}" placeholder="${esc(p.name)}" class="grow"><button class="btn small" id="save-nick">Save</button></div>
        <div class="muted" style="font-size:13px;margin-top:6px">Shown on the TV. Your real name (${esc(p.name)}) is set by the quizmaster.</div></div>
        <div><label>Icon</label>${p.photo_url ? '<div class="muted" style="font-size:14px">The quizmaster has given you a photo, so that shows instead of an icon.</div>' : `<div class="pick">${UI.ICON_NAMES.map((n) => `<button data-icon="${n}" aria-label="${n}" aria-pressed="${p.avatar === n}">${UI.iconTile(n, 44)}</button>`).join('')}</div>`}</div>
      </div>
      <h2 style="font-size:20px;margin-top:4px">Buzzer sound</h2><p class="muted" style="margin:-8px 0 0">Tap one to hear it and make it yours. It plays on the TV when you buzz first. Each sound can only belong to one player.</p>
      <div class="who">${SOUNDS.list.map((s) => {
        const owner = S.players.find((x) => x.sound === s.id), mine = owner && owner.id === S.me, taken = owner && !mine;
        return `<button data-sound="${s.id}" aria-pressed="${!!mine}" ${taken ? 'disabled style="opacity:.45"' : ''}><span class="grow"><span style="display:block;font-weight:700;font-size:17px">${esc(s.name)}</span><span class="muted" style="font-size:14px">${mine ? 'Yours · tap to hear it again' : taken ? 'Taken by ' + esc(shown(owner)) : 'Tap to hear and choose'}</span></span>${taken ? avatar(owner, 36) : mine ? '<span style="color:var(--gold);font-weight:700">✓</span>' : '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'}</button>`;
      }).join('')}</div>
      <button class="btn gold" id="done" style="min-height:56px;font-size:18px">${first ? 'Skip for now' : 'Done'}</button>
      <div class="panel stack" style="display:flex;flex-direction:column;gap:10px"><div class="muted" style="font-size:13px;font-weight:600">NOT YOU, OR STARTING AGAIN?</div>
        <button class="btn" id="swap">Switch player</button><button class="btn" id="leave">Sign out and enter a new code</button>
        <div class="muted" style="font-size:13px">Your points stay with your player. You can pick them again any time.</div></div>`;
  }

  function roundView(g, c) {
    return `<div class="wait"><div class="eyebrow" style="font-size:15px">ROUND ${c.round}</div><div class="big" style="font-size:34px">${esc(c.round_name)}</div><p class="muted" style="margin:0">Get ready…</p></div>`;
  }

  function qView(g, c) {
    const open = g.phase === 'open', rev = g.phase === 'reveal';
    if (c.type === 'video') return `<div class="wait"><div class="eyebrow" style="font-size:15px">ROUND ${c.round} · ${esc(c.round_name)}</div><div class="big" style="font-size:34px">Eyes on the TV</div><p class="muted" style="margin:0">${esc(c.text || 'Watch the video')}</p></div>`;
    const top = `<div class="row" style="gap:10px;flex-wrap:nowrap"><div class="bar grow"><i id="tb" style="width:100%"></i></div><div class="small" id="tl" style="font-weight:600;color:var(--soft);font-size:14px"></div></div>
      <div class="muted" style="font-size:14px;font-weight:600">Round ${c.round} · Question ${c.n} of ${c.of}</div><h1>${esc(c.text)}</h1>`;
    const mine = myQ(c.id);
    let resultCard = '';
    if (rev) {
      const good = mine > 0;
      const ans = c.reveal ? (c.type === 'choice' ? c.reveal.letter + '. ' + c.reveal.text : c.reveal.text) : '';
      resultCard = `<div class="result ${good ? 'good' : 'bad'}"><div class="big" style="font-size:30px">${good ? 'Correct! +' + mine : c.type === 'loud' ? 'Answer revealed' : 'Not this time'}</div>${ans ? `<p style="margin:8px 0 0;color:var(--soft)">The answer: <b style="color:var(--ink)">${esc(ans)}</b></p>` : ''}</div>`;
    }
    if (c.type === 'choice') {
      const my = S.sent[c.id];
      return top + `<div class="choices">${(c.options || []).map((o, k) => {
        const L = 'ABCD'[k], right = rev && c.reveal && c.reveal.letter === L;
        const dim = (my && my !== L && !rev) || (rev && !right);
        return `<button class="tile gift ${L} ${my === L || right ? 'on' : ''} ${dim ? 'dim' : ''}" data-choice="${L}" ${open ? '' : 'disabled'} aria-pressed="${my === L}"><span class="l">${L}</span>${esc(o)}</button>`;
      }).join('')}</div>${rev ? (my ? `<p class="center muted" style="margin:0">You picked ${my}</p>` : '') + resultCard : `<p class="center muted" style="margin:0">${my ? (open ? `Locked in ${my}. Tap another to change it.` : `Time’s up. You picked ${my}.`) : (open ? 'Tap your answer.' : 'Time’s up!')}</p>`}`;
    }
    if (c.type === 'text') {
      const sent = S.sent[c.id];
      if (rev) return top + (sent ? `<p class="muted" style="margin:0">You said: “${esc(sent)}”</p>` : '') + resultCard;
      if (!open) return top + `<p class="center muted">${sent ? `Sent: “${esc(sent)}”. Waiting for the quizmaster.` : 'Time’s up!'}</p>`;
      return top + `<div><label for="ta">${sent ? 'Change your answer' : 'Your answer'}</label><textarea id="ta" rows="2" maxlength="140" placeholder="Type here">${esc(S.draft[c.id] != null ? S.draft[c.id] : sent || '')}</textarea></div>
        <button class="btn gold" id="send" style="min-height:54px;font-size:18px">${sent ? 'Update answer' : 'Send answer'}</button>${sent ? `<p class="center muted" style="margin:0">Sent: “${esc(sent)}”</p>` : ''}`;
    }
    const spinLeft = c.mode === 'hum' && c.spin && open ? UI.SPIN_MS - (Date.now() - new Date(c.opened_at)) : 0;
    if (spinLeft > 0) {
      clearTimeout(S.spinTimer); S.spinTimer = setTimeout(() => render(true), spinLeft + 150);
      return `<div class="muted" style="font-size:14px;font-weight:600">Round ${c.round} · Question ${c.n} of ${c.of}</div><div class="wait"><div class="eyebrow" style="font-size:15px">HUM IT</div><div class="big" style="font-size:32px">Picking a hummer…</div><p class="muted" style="margin:0">Watch the TV!</p></div>`;
    }
    if (c.type === 'buzzer' && c.mode === 'hum' && c.hummer === S.me) {
      if (rev) return top + (mine > 0 ? `<div class="result good"><div class="big" style="font-size:30px">Great humming! +${mine}</div><p style="margin:8px 0 0;color:var(--soft)">Someone guessed <b style="color:var(--ink)">${esc(c.secret || '')}</b></p></div>` : `<div class="result bad"><div class="big" style="font-size:28px">Nobody got it!</div><p style="margin:8px 0 0;color:var(--soft)">It was <b style="color:var(--ink)">${esc(c.secret || '')}</b></p></div>`);
      return `<div class="muted" style="font-size:14px;font-weight:600">Round ${c.round} · Question ${c.n} of ${c.of}</div>
        <div class="result good" style="text-align:center"><div class="eyebrow" style="font-size:15px">YOU’RE HUMMING · KEEP IT SECRET</div>
        <div class="big" style="font-size:34px;margin:12px 0">${esc(c.secret || '')}</div>
        <p style="margin:0;color:var(--soft)">Hum it out loud: no words! Everyone else buzzes in. You get ${Math.round((c.points || 10) / 2)} points if someone guesses it.</p></div>`;
    }
    if (c.type === 'buzzer') {
      if (rev) return top + resultCard;
      const seen = new Set();
      const order = S.buzzes.filter((b) => b.question_id === c.id && b.player_id !== c.hummer).filter((b) => !seen.has(b.player_id) && seen.add(b.player_id));
      const at = order.findIndex((b) => b.player_id === S.me);
      const wrong = (c.wrong || []).includes(S.me);
      const msg = mine > 0 ? `Correct! +${mine}` : wrong ? 'Not quite. Over to the next buzzer.' : at === 0 ? 'You’re first! Say your answer out loud.' : at > 0 ? `You buzzed ${ordinal(at + 1)}.` : open ? 'First to buzz gets to answer.' : 'Buzzers are closed.';
      return top + `<div style="display:flex;justify-content:center;margin:12px 0"><button class="buzz ${at >= 0 ? 'done' : ''}" id="buzz" ${open && at < 0 ? '' : 'disabled'}>${at >= 0 ? ordinal(at + 1) : 'Buzz'}</button></div><p class="center" style="font-size:18px;font-weight:600;margin:0">${esc(msg)}</p>`;
    }
    // loud
    return top + (rev ? resultCard : '<div class="result bad"><div class="big">Shout it out!</div><p class="muted" style="margin:6px 0 0">This one’s out loud. The quizmaster will award the points.</p></div>');
  }

  function statsView(g, c) {
    const st = c && c.stats, me = st && st.players.find((p) => p.id === S.me);
    if (!me) return boardView();
    const cell = (v, l) => `<div class="panel" style="padding:14px;text-align:center"><div class="big" style="font-size:28px;color:var(--gold)">${esc(v)}</div><div class="muted" style="font-size:13px;font-weight:600">${l}</div></div>`;
    const mine = Object.entries(st.awards).filter(([k, a]) => a.id === S.me).map(([k]) => ({ fastest: 'Fastest finger', sharpest: 'Sharpest', streak: 'Longest streak', buzzer: 'Buzzer champion' })[k]);
    return `<div class="eyebrow" style="font-size:15px;text-align:center;margin-top:8px">STATS ON THE TV · YOUR NUMBERS</div>
      ${mine.length ? `<div class="result good"><div class="big" style="font-size:22px">You won ${esc(mine.length > 1 ? mine.slice(0, -1).join(', ') + ' and ' + mine[mine.length - 1] : mine[0])}!</div></div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${cell((me.tie ? 'Joint ' : '') + ordinal(me.rank), 'Place')}${cell(me.score, 'Points')}${cell(me.correct + ' / ' + st.asked, 'Correct')}${cell(me.avg != null ? me.avg + 's' : '–', 'Average answer')}</div>
      ${me.bestRound ? `<p class="center muted" style="margin:0">Your best round: <b style="color:var(--ink)">${esc(me.bestRound)}</b></p>` : ''}`;
  }

  function boardView() {
    const r = ranked(S.players, S.scores), me = r.find((p) => p.id === S.me);
    return `<div class="wait"><div class="eyebrow" style="font-size:15px">LEADERBOARD ON THE TV</div><div class="big" style="font-size:44px">${me ? (me.tie ? 'Joint ' : '') + ordinal(me.rank) : ''}</div><p class="muted" style="margin:0;font-size:17px">You have ${myScore()} points</p></div>`;
  }
  function endView() {
    const r = ranked(S.players, S.scores), me = r.find((p) => p.id === S.me);
    const won = me && me.rank === 1;
    if (me && me.rank <= 3 && !S.celebrated.end) { S.celebrated.end = 1; setTimeout(() => confetti(document.body, 90), 50); }
    return `<div class="wait"><div class="eyebrow" style="font-size:15px">FINAL RESULTS</div><div class="big" style="font-size:44px">${won ? (me.tie ? 'Joint winner!' : 'You won!') : me ? (me.tie ? 'Joint ' : '') + ordinal(me.rank) + ' place' : ''}</div><p class="muted" style="margin:0;font-size:17px">${myScore()} points. Merry Christmas!</p></div>`;
  }

  function bind(g, c) {
    const ch = document.getElementById('choose');
    const openSettings = () => { SOUNDS.ctx(); S.view = 'settings'; S.nickDraft = null; render(true); window.scrollTo({ top: 0 }); };
    if (ch) ch.onclick = openSettings;
    const gear = document.getElementById('gear');
    if (gear) gear.onclick = () => { if (['open', 'locked', 'reveal'].includes(S.game.phase)) return toast('You can change settings between questions'); openSettings(); };
    const sn = document.getElementById('save-nick');
    if (sn) sn.onclick = async () => {
      const v = document.getElementById('nick').value.trim().slice(0, 24);
      try { await DB.update('players', { id: S.me }, { nickname: v || null }); S.nickDraft = null; toast(v ? 'Nickname saved' : 'Nickname removed'); }
      catch (e) { toast(e.message); }
    };
    app.querySelectorAll('[data-icon]').forEach((b) => (b.onclick = async () => {
      try { await DB.update('players', { id: S.me }, { avatar: b.dataset.icon }); } catch (e) { toast(e.message); }
    }));
    const dn = document.getElementById('done');
    if (dn) dn.onclick = () => { S.view = null; S.firstSetup = false; S.nickDraft = null; render(true); window.scrollTo({ top: 0 }); };
    app.querySelectorAll('[data-sound]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.sound;
      SOUNDS.play(id);
      if ((meP() || {}).sound === id) return;
      try { await DB.update('players', { id: S.me }, { sound: id }); }
      catch (e) { toast(e.message); }
    }));
    const sw = document.getElementById('swap');
    if (sw) sw.onclick = () => { S.me = null; S.picked = null; S.view = null; S.firstSetup = false; store('bdq-me-' + S.game.id); render(true); window.scrollTo({ top: 0 }); };
    const lv = document.getElementById('leave');
    if (lv) lv.onclick = leave;
    app.querySelectorAll('[data-choice]').forEach((b) => (b.onclick = () => send({ choice: b.dataset.choice }, b.dataset.choice)));
    const sendBtn = document.getElementById('send');
    if (sendBtn) sendBtn.onclick = () => { const t = document.getElementById('ta').value.trim(); if (!t) return toast('Type an answer first'); send({ text: t }, t); };
    const buzz = document.getElementById('buzz');
    if (buzz) buzz.onclick = async () => {
      buzz.disabled = true;
      if (navigator.vibrate) navigator.vibrate(60);
      try { await DB.insert('buzzes', { game_id: g.id, question_id: c.id, player_id: S.me }, { returning: false }); }
      catch (e) { toast(e.message.includes('row-level') ? 'Too late, buzzers are closed' : e.message); buzz.disabled = false; }
    };
    // celebrate my correct answer once
    if (g.phase === 'reveal' && myQ(c.id) > 0 && !S.celebrated[c.id]) { S.celebrated[c.id] = 1; confetti(document.body, 60); }
    if (c.type === 'buzzer' && g.phase === 'open') {
      const first = S.buzzes.find((b) => b.question_id === c.id);
      if (first && first.player_id === S.me && !S.celebrated['b' + c.id]) { S.celebrated['b' + c.id] = 1; confetti(document.body, 50); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
    }
  }

  async function send(payload, shownAs) {
    const c = S.game.current;
    const prev = S.sent[c.id];
    S.sent[c.id] = shownAs; delete S.draft[c.id]; render(true);
    try { await DB.insert('answers', Object.assign({ game_id: S.game.id, question_id: c.id, player_id: S.me }, payload), { returning: false }); }
    catch (e) { S.sent[c.id] = prev; render(true); toast(e.message.includes('row-level') ? 'Too late, that question has closed' : e.message); }
  }

  function timer() {
    const c = S.game && S.game.current, tb = document.getElementById('tb'), tl = document.getElementById('tl');
    if (!tb) return;
    if (!c || !c.seconds) { tb.parentElement.parentElement.style.visibility = 'hidden'; return; }
    const left = S.game.phase === 'open' ? Math.max(0, c.seconds - (Date.now() - new Date(c.opened_at)) / 1000) : 0;
    tb.style.width = (100 * left / c.seconds) + '%';
    tb.style.background = left < 5 ? '#FF4D5E' : '';
    tl.textContent = Math.ceil(left) + 's';
  }
  setInterval(timer, 250);

  const code = qs('code');
  if (code) join(code); else askCode();
})();
