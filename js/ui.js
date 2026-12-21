// Shared look and helpers: avatars, fairy lights, snow, confetti, scores.
(function () {
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICONS = {
    star: ['#F59E0B', '#B45309', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
    crown: ['#8B5CF6', '#5B21B6', 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5zM5 15h14'],
    bolt: ['#3B82F6', '#1D4ED8', 'M13 2L4 14h7l-1 8 9-12h-7z'],
    flame: ['#F43F5E', '#BE123C', 'M12 22c4 0 7-3 7-7 0-4-3-6-4-10-1 3-3 4-4 4 0-2-1-4-2-5-1 4-4 7-4 11 0 4 3 7 7 7z'],
    snow: ['#22D3EE', '#0E7490', 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 3 3-3M9 20l3-3 3 3'],
    gem: ['#10B981', '#047857', 'M6 3h12l4 6-10 12L2 9zM2 9h20M12 21L8 9l2-6M12 21l4-12-2-6'],
    rocket: ['#6366F1', '#3730A3', 'M12 2c4 3 5 8 4 13H8C7 10 8 5 12 2zM8 15l-3 4h4M16 15l3 4h-4M12 8v3'],
    moon: ['#64748B', '#334155', 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
    tree: ['#22C55E', '#15803D', 'M12 2l5 7h-3l5 7h-4l3 4H6l3-4H5l5-7H7zM12 20v2'],
    gift: ['#EF4444', '#991B1B', 'M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9c-2-4-6-4-6-1s6 1 6 1zm0 0c2-4 6-4 6-1s-6 1-6 1z'],
    bell: ['#EAB308', '#A16207', 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0'],
    heart: ['#EC4899', '#9D174D', 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z']
  };
  const ICON_NAMES = Object.keys(ICONS);

  function iconTile(name, size) {
    const s = ICONS[name] || ICONS.star;
    return `<span class="av" style="width:${size}px;height:${size}px;background:linear-gradient(150deg,${s[0]},${s[1]});box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 6px 18px ${s[1]}55"><svg viewBox="0 0 24 24" width="52%" height="52%" aria-hidden="true"><path d="${s[2]}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
  }
  // Photos are shrunk smoothly to the size they are shown at. Browsers scale big photos down
  // roughly on some screens (especially on the scaled TV), which makes them look grainy.
  const THUMBS = new Map();
  function thumbPx(size) { return Math.min(640, Math.max(64, Math.ceil(size * 2.5 / 32) * 32)); }
  function makeThumb(url, px) {
    const key = px + '|' + url;
    if (THUMBS.has(key)) return;
    THUMBS.set(key, null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // square centre crop, then halve step by step for a clean result
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        let src = img, sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2, sw = side;
        while (sw / 2 >= px) {
          const c = document.createElement('canvas'); c.width = c.height = Math.round(sw / 2);
          const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
          g.drawImage(src, sx, sy, sw, sw, 0, 0, c.width, c.height);
          src = c; sx = 0; sy = 0; sw = c.width;
        }
        const out = document.createElement('canvas'); out.width = out.height = Math.min(px, Math.round(sw));
        const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(src, sx, sy, sw, sw, 0, 0, out.width, out.height);
        out.toBlob((b) => {
          if (!b) return;
          const u = URL.createObjectURL(b);
          THUMBS.set(key, u);
          document.querySelectorAll('img[data-av]').forEach((el) => { if (el.dataset.av === key) el.src = u; });
        }, 'image/png');
      } catch (e) { /* the photo host doesn't allow it: keep the original */ }
    };
    img.src = url;
  }
  function avatar(p, size) {
    if (p && p.photo_url && /^(https:|data:image\/)/.test(p.photo_url)) {
      const px = thumbPx(size), key = px + '|' + p.photo_url;
      makeThumb(p.photo_url, px);
      const ready = THUMBS.get(key);
      return `<span class="av" style="width:${size}px;height:${size}px"><img src="${esc(ready || p.photo_url)}" data-av="${esc(key)}" alt="" decoding="async"></span>`;
    }
    return iconTile(p ? p.avatar : 'star', size);
  }
  const shown = (p) => (p ? (p.nickname || p.name) : '');

  const HOLLY = '<svg class="holly" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="7" cy="9" rx="6.2" ry="3.1" transform="rotate(-28 7 9)" fill="#2FA36B"/><ellipse cx="17" cy="9" rx="6.2" ry="3.1" transform="rotate(28 17 9)" fill="#1E8A55"/><circle cx="12" cy="11" r="2.7" fill="#E0314B"/><circle cx="9.4" cy="14.6" r="2.7" fill="#E0314B"/><circle cx="14.6" cy="14.6" r="2.7" fill="#C81E3A"/></svg>';

  // Pine garland with twinkling lights. Drawn the same way every time (seeded), so re-renders don't jump.
  function garland(W, seg, s) {
    const cols = ['#FF4D5E', '#F6C453', '#34D399', '#9BD8FF'];
    const sag = 36 * s, Hh = Math.round(64 * s);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const yAt = (x) => { const u = (x % seg) / seg; return 3 + 2 * sag * u * (1 - u) * 1; };
    let wire = 'M0 3';
    for (let x = 0; x < W; x += seg) wire += ` Q${x + seg / 2} ${3 + 2 * sag} ${x + seg} 3`;
    const greens = ['#0F3D26', '#145232', '#1B6B40', '#0B2E1C', '#22804D', '#2E9A5C'];
    let needles = '';
    for (let x = -4; x < W + 4; x += 4.5 * s) {
      const y = yAt(Math.max(0, x)) * 0.5 + 2 * s;
      for (let k = 0; k < 8; k++) {
        const a = (rnd() * 1.6 + 0.2) * Math.PI, len = (11 + rnd() * 13) * s;
        const x2 = x + Math.cos(a) * len * 0.8, y2 = y + Math.abs(Math.sin(a)) * len + (rnd() * 6 - 2) * s;
        needles += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${greens[(rnd() * greens.length) | 0]}" stroke-width="${(1.3 + rnd()) * s}"/>`;
      }
    }
    let out = `<svg class="garland" viewBox="0 0 ${W} ${Hh}" aria-hidden="true"><g stroke-linecap="round" fill="none">${needles}</g><path d="${wire}" fill="none" stroke="#1E3A2C" stroke-width="${2 * s}"/>`;
    let n = 0;
    for (let x0 = 0; x0 < W; x0 += seg) {
      for (let k = 0; k < 4; k++) {
        const u = (k + 0.5) / 4, x = x0 + u * seg, y = 3 + 2 * sag * u * (1 - u), c = cols[n % 4], d = -(n % 5) * 0.6;
        out += `<g class="tw" style="animation-delay:${d}s"><circle cx="${x}" cy="${y + 8 * s}" r="${11 * s}" fill="${c}" opacity=".22"/><rect x="${x - 2.5 * s}" y="${y}" width="${5 * s}" height="${4 * s}" rx="1" fill="#55606E"/><ellipse cx="${x}" cy="${y + 9 * s}" rx="${4.6 * s}" ry="${6.4 * s}" fill="${c}"/></g>`;
        n++;
      }
    }
    return out + '</svg>';
  }

  // A soft snow drift along the bottom of a screen
  function drift(W, H) {
    let d = `M0 ${H}L0 ${H * 0.55}`;
    for (let x = 0; x <= W; x += W / 8) d += ` Q${x + W / 16} ${H * (0.15 + ((x / W * 7) % 1) * 0.3)} ${x + W / 8} ${H * (0.45 + ((x / W * 3) % 1) * 0.25)}`;
    d += ` L${W} ${H}Z`;
    return `<svg class="drift" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;left:0;right:0;bottom:0;width:100%;height:${H}px;z-index:-1;pointer-events:none"><defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F8FF" stop-opacity=".95"/><stop offset="1" stop-color="#C9D8F0" stop-opacity=".75"/></linearGradient></defs><path d="${d}" fill="url(#dg)"/></svg>`;
  }

  function confetti(host, count) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'confetti';
    const cols = ['#F6C453', '#E0314B', '#34D399', '#FFFFFF', '#9BD8FF'];
    let html = '';
    for (let i = 0; i < (count || 80); i++) {
      const r = () => Math.random();
      html += `<i style="left:${(r() * 100).toFixed(1)}%;width:${6 + Math.round(r() * 6)}px;height:${10 + Math.round(r() * 8)}px;background:${cols[i % 5]};border-radius:${i % 3 ? '2px' : '50%'};animation:drop${i % 3} ${(2.4 + r() * 1.8).toFixed(2)}s cubic-bezier(.25,.6,.45,1) ${(r() * 0.7).toFixed(2)}s both"></i>`;
    }
    box.innerHTML = html;
    host.appendChild(box);
    setTimeout(() => box.remove(), 5500);
  }

  // Scores
  function totals(players, scores, upToRound) {
    const t = Object.fromEntries(players.map((p) => [p.id, 0]));
    for (const s of scores) if (s.player_id in t && (upToRound == null || (s.round != null && s.round <= upToRound))) t[s.player_id] += s.delta;
    return t;
  }
  function ranked(players, scores, upToRound) {
    const t = totals(players, scores, upToRound);
    const list = players.map((p) => Object.assign({}, p, { score: t[p.id] })).sort((a, b) => b.score - a.score || shown(a).localeCompare(shown(b)));
    list.forEach((p) => { p.rank = list.findIndex((q) => q.score === p.score) + 1; p.tie = list.filter((q) => q.score === p.score).length > 1; });
    return list;
  }
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

  function awards(players, questions, answers, scores, opened) {
    const byQ = {};
    questions.forEach((q, i) => { byQ[q.id] = i; });
    const out = {};
    // Fastest finger: average answer time on choice and typed questions
    const times = {};
    for (const a of answers) {
      const t0 = opened && opened[a.question_id];
      if (!t0) continue;
      const ms = new Date(a.created_at) - new Date(t0);
      if (ms < 0 || ms > 600000) continue;
      (times[a.player_id] = times[a.player_id] || []).push(ms);
    }
    const avg = Object.entries(times).map(([id, l]) => [id, l.reduce((x, y) => x + y, 0) / l.length, l.length]).filter((x) => x[2] >= 3).sort((a, b) => a[1] - b[1]);
    if (avg.length) out.fastest = { id: avg[0][0], value: (avg[0][1] / 1000).toFixed(1) + 's average' };
    // Longest streak of questions scored in a row
    const order = questions.map((q) => q.id);
    let best = null;
    for (const p of players) {
      const hit = new Set(scores.filter((s) => s.player_id === p.id && s.question_id && s.delta > 0).map((s) => s.question_id));
      let run = 0, top = 0;
      for (const id of order) { if (hit.has(id)) { run++; top = Math.max(top, run); } else if (opened && opened[id]) run = 0; }
      if (top > 0 && (!best || top > best.n)) best = { id: p.id, n: top };
    }
    if (best && best.n >= 2) out.streak = { id: best.id, value: best.n + ' right in a row' };
    // Most correct
    const right = {};
    for (const s of scores) if (s.question_id && s.delta > 0) right[s.player_id] = (right[s.player_id] || 0) + 1;
    const mc = Object.entries(right).sort((a, b) => b[1] - a[1])[0];
    if (mc) out.most = { id: mc[0], value: mc[1] + ' correct answers' };
    return out;
  }

  const qs = (k) => new URLSearchParams(location.search).get(k);
  const base = () => location.href.replace(/[^/]*(\?.*)?(#.*)?$/, '');
  const joinUrl = (code) => base() + 'play.html?code=' + encodeURIComponent(code);
  const tvUrl = (code) => base() + 'tv.html?code=' + encodeURIComponent(code);

  async function gameByCode(code) {
    if (!code) return null;
    const rows = await DB.select('games', { code: String(code).trim().toUpperCase() });
    return rows[0] || null;
  }

  // Shrinks a photo before upload so it loads fast and fits in demo storage
  function shrinkImage(file, max) {
    return new Promise((res) => {
      if (!/^image\//.test(file.type) || file.type === 'image/gif' || file.type === 'image/svg+xml') return res(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => res(b ? new File([b], 'photo.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => res(file);
      img.src = URL.createObjectURL(file);
    });
  }

  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  const SPIN_MS = 5200;
  window.UI = { SPIN_MS, drift, esc, ICONS, ICON_NAMES, iconTile, avatar, shown, HOLLY, garland, confetti, totals, ranked, ordinal, awards, qs, joinUrl, tvUrl, gameByCode, shrinkImage, debounce };
})();
