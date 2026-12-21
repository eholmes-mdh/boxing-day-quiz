// Real falling snow: soft flakes at different depths, a few six-armed crystals, gentle sway.
(function () {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function sprite(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    return c;
  }
  const SOFT = sprite(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  const CRYSTAL = sprite(64, (g, s) => {
    g.translate(s / 2, s / 2); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineCap = 'round'; g.lineWidth = 2.6;
    for (let k = 0; k < 6; k++) {
      g.save(); g.rotate((Math.PI / 3) * k);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26);
      g.moveTo(0, -11); g.lineTo(-7, -18); g.moveTo(0, -11); g.lineTo(7, -18);
      g.moveTo(0, -19); g.lineTo(-5, -24); g.moveTo(0, -19); g.lineTo(5, -24);
      g.stroke(); g.restore();
    }
  });

  function start(host, opts) {
    opts = opts || {};
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'snowfx';
    canvas.style.cssText = (host ? 'position:absolute;inset:0;' : 'position:fixed;inset:0;') + 'width:100%;height:100%;pointer-events:none;z-index:-1;opacity:' + (opts.opacity || 1);
    (host || document.body).appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, flakes = [], last = 0, raf = 0;

    function size() {
      const w = host ? (opts.width || host.clientWidth) : innerWidth, h = host ? (opts.height || host.clientHeight) : innerHeight;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      if (w === W && h === H) return;
      W = w; H = h;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round((W * H) / (opts.area || 6500));
      flakes = Array.from({ length: Math.min(260, n) }, () => make(true));
    }
    function make(anywhere) {
      const depth = Math.random();                  // 0 far … 1 near
      const crystal = Math.random() < 0.09;
      const r = crystal ? 5 + depth * 7 : 0.9 + depth * depth * 3.4;
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : -20, r, crystal,
        vy: 14 + depth * 46 + (crystal ? 4 : 0),      // px per second
        sway: 8 + Math.random() * 22, phase: Math.random() * 6.28, freq: 0.3 + Math.random() * 0.7,
        rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.6,
        a: crystal ? 0.55 + depth * 0.35 : 0.35 + depth * 0.55
      };
    }
    function frame(t) {
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      size();
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.vy * dt; f.phase += f.freq * dt; f.rot += f.spin * dt;
        const x = f.x + Math.sin(f.phase) * f.sway;
        if (f.y - f.r * 3 > H) Object.assign(f, make(false), { x: Math.random() * W });
        ctx.globalAlpha = f.a;
        if (f.crystal) {
          ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot);
          const s = f.r * 2.4; ctx.drawImage(CRYSTAL, -s / 2, -s / 2, s, s); ctx.restore();
        } else {
          const s = f.r * 3; ctx.drawImage(SOFT, x - s / 2, f.y - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
      if (!still) raf = requestAnimationFrame(frame);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!still && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
    window.addEventListener('resize', size);
    raf = requestAnimationFrame(frame);
    return canvas;
  }

  window.SNOWFX = { start };
})();
