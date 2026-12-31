let PC = '255,255,255', PA = 1;
function readLook() { const cs = getComputedStyle(document.documentElement); PC = (cs.getPropertyValue('--pc') || '255,255,255').trim(); PA = +(cs.getPropertyValue('--pa') || 1); }
readLook(); new MutationObserver(readLook).observe(document.documentElement, { attributes: true, attributeFilter: ['data-look'] });
// Floating glow particles with soft links – black & white.
window.Particles = function (canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const density = opts.density || 0.00009;
  const linkDist = opts.link || 120;
  let W = 0, H = 0, dpr = 1, ps = [], raf = 0, mouse = { x: -999, y: -999 };
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(18, Math.round(W * H * density));
    while (ps.length < n) ps.push(make(true));
    ps.length = n;
  }
  function make(any) {
    return {
      x: Math.random() * W, y: any ? Math.random() * H : H + 10,
      r: Math.random() * 1.6 + 0.4, vx: (Math.random() - 0.5) * 0.12, vy: -(Math.random() * 0.22 + 0.04),
      a: Math.random() * 0.6 + 0.2, tw: Math.random() * Math.PI * 2,
    };
  }
  function frame() {
    if (!W || !H || document.hidden) { raf = 0; setTimeout(() => { resize(); raf = requestAnimationFrame(frame); }, 1500); return; }
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.x += p.vx; p.y += p.vy; p.tw += 0.02;
      const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
      if (d2 < 9000) { p.x += dx / 300; p.y += dy / 300; }
      if (p.y < -10 || p.x < -10 || p.x > W + 10) Object.assign(p, make(false), { x: Math.random() * W });
    }
    ctx.lineWidth = 0.6;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (d < linkDist) { ctx.strokeStyle = `rgba(${PC},${(1 - d / linkDist) * 0.07 * PA})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    for (const p of ps) {
      const al = p.a * (0.65 + 0.35 * Math.sin(p.tw));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6);
      g.addColorStop(0, `rgba(${PC},${al * PA})`); g.addColorStop(0.25, `rgba(${PC},${al * 0.35 * PA})`); g.addColorStop(1, `rgba(${PC},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 6, 0, Math.PI * 2); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', e => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
  resize(); frame();
  return { stop: () => cancelAnimationFrame(raf) };
};
