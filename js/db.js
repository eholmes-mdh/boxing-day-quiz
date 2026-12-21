// One small data layer with two back ends:
//   Supabase (live, across devices) when js/config.js is filled in,
//   or a demo store in this browser (tabs stay in sync) when it is empty.
(function () {
  const cfg = window.BDQ_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const now = () => new Date().toISOString();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  const matches = (row, match) => Object.keys(match || {}).every((k) => row[k] === match[k]);
  const sortBy = (rows, order) => {
    if (!order) return rows;
    const list = Array.isArray(order) ? order : [order];
    return rows.slice().sort((a, b) => {
      for (const o of list) {
        const av = a[o.col], bv = b[o.col];
        if (av === bv) continue;
        const r = av > bv ? 1 : -1;
        return o.asc === false ? -r : r;
      }
      return 0;
    });
  };

  function supabaseDB() {
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
    const localListeners = new Set();
    const changed = (t) => localListeners.forEach((l) => l(t));
    return {
      mode: 'live',
      async select(table, match, order) {
        let q = sb.from(table).select('*');
        for (const [k, v] of Object.entries(match || {})) q = q.eq(k, v);
        for (const o of [].concat(order || [])) q = q.order(o.col, { ascending: o.asc !== false });
        return check(await q);
      },
      async insert(table, rows, opts) {
        const q = sb.from(table).insert(rows);
        if (opts && opts.returning === false) { check(await q); changed(table); return []; }
        const out = check(await q.select()); changed(table); return out;
      },
      async update(table, match, patch) {
        let q = sb.from(table).update(patch);
        for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
        const out = check(await q.select()); changed(table); return out;
      },
      async remove(table, match) {
        let q = sb.from(table).delete();
        for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
        check(await q); changed(table);
      },
      subscribe(gameId, tables, cb) {
        const ch = sb.channel('bdq-' + gameId + '-' + Math.random().toString(36).slice(2));
        for (const t of tables) {
          const filter = t === 'games' ? 'id=eq.' + gameId : 'game_id=eq.' + gameId;
          ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: t, filter }, () => cb(t));
          ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: t, filter }, () => cb(t));
          // Supabase can't filter delete notices, so listen to all deletes on the table and just refresh
          ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: t }, () => cb(t));
        }
        ch.subscribe((status) => { if (status === 'SUBSCRIBED') cb('*'); });
        // This screen's own changes show at once, without waiting for the round trip
        const local = (t) => { if (t === '*' || tables.includes(t)) cb(t); };
        localListeners.add(local);
        // Safety nets: refresh when a phone wakes up or the tab comes back, and every 20 seconds
        const wake = () => { if (document.visibilityState === 'visible') cb('*'); };
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('online', wake);
        const timer = setInterval(() => cb('*'), 20000);
        return () => { sb.removeChannel(ch); localListeners.delete(local); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); clearInterval(timer); };
      },
      async upload(file) {
        const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = 'uploads/' + uid() + '.' + ext;
        check(await sb.storage.from('media').upload(path, file, { contentType: file.type, upsert: false }));
        return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
      },
      auth: {
        async session() { return (await sb.auth.getSession()).data.session; },
        async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })); },
        async signOut() { await sb.auth.signOut(); }
      }
    };
  }

  function demoDB() {
    const KEY = 'bdq-demo-v1';
    const tables = ['games', 'players', 'questions', 'answers', 'buzzes', 'scores'];
    const blank = () => Object.fromEntries(tables.map((t) => [t, []]));
    const load = () => { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { return blank(); } };
    let state = load();
    const listeners = new Set();
    const bc = 'BroadcastChannel' in window ? new BroadcastChannel('bdq-demo') : null;
    const fire = (t) => listeners.forEach((l) => l(t));
    if (bc) bc.onmessage = (e) => { state = load(); fire(e.data); };
    window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); fire('*'); } });
    const save = (t) => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) { throw new Error('Demo storage is full. Use smaller pictures, or set up Supabase.'); }
      if (bc) bc.postMessage(t);
      fire(t);
    };
    const defaults = {
      games: { title: 'The Boxing Day Quiz', subtitle: 'Family edition', phase: 'lobby', current: null, settings: {} },
      players: { nickname: null, avatar: 'star', photo_url: null, sound: null },
      questions: { round: 1, round_name: 'Round 1', idx: 0, type: 'choice', options: [], answer: null, media_url: null, media_type: null, seconds: 20, points: 10, notes: null },
      answers: { choice: null, text: null }, buzzes: {}, scores: { question_id: null, round: null, note: null }
    };
    // Mirror the database rules so demo mode behaves like the real thing
    const guard = (table, row) => {
      if (table !== 'answers' && table !== 'buzzes') return;
      const g = state.games.find((x) => x.id === row.game_id);
      const ok = g && g.phase === 'open' && g.current && g.current.id === row.question_id &&
        (table === 'answers' ? ['choice', 'text'].includes(g.current.type) : g.current.type === 'buzzer');
      if (!ok) throw new Error('That question has closed.');
    };
    return {
      mode: 'demo',
      async select(table, match, order) { state = load(); return sortBy(state[table].filter((r) => matches(r, match)), order).map((r) => JSON.parse(JSON.stringify(r))); },
      async insert(table, rows) {
        state = load();
        const out = [].concat(rows).map((r) => { guard(table, r); return Object.assign({ id: uid(), created_at: now() }, defaults[table], r); });
        state[table].push(...out); save(table); return out;
      },
      async update(table, match, patch) {
        state = load();
        const out = state[table].filter((r) => matches(r, match));
        if (table === 'players' && patch.sound) out.forEach((r) => { if (state.players.some((p) => p.id !== r.id && p.game_id === r.game_id && p.sound === patch.sound)) throw new Error('duplicate key value violates unique constraint players_sound_unique'); });
        out.forEach((r) => Object.assign(r, patch)); save(table); return out;
      },
      async remove(table, match) {
        state = load();
        state[table] = state[table].filter((r) => !matches(r, match));
        if (table === 'players') ['answers', 'buzzes', 'scores'].forEach((t) => { state[t] = state[t].filter((r) => !match.id || r.player_id !== match.id); });
        if (table === 'games') ['players', 'questions', 'answers', 'buzzes', 'scores'].forEach((t) => { state[t] = state[t].filter((r) => !match.id || r.game_id !== match.id); });
        save(table);
      },
      subscribe(gameId, tablesWanted, cb) {
        const l = (t) => { if (t === '*' || tablesWanted.includes(t)) cb(t); };
        listeners.add(l); setTimeout(() => cb('*'), 0);
        return () => listeners.delete(l);
      },
      async upload(file) {
        return new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read that file.'));
          r.readAsDataURL(file);
        });
      },
      auth: { async session() { return { user: { email: 'demo' } }; }, async signIn() {}, async signOut() {} }
    };
  }

  window.DB = live ? supabaseDB() : demoDB();
})();
