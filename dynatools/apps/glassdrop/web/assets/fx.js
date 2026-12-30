// Partikel-Hintergrund mit Glow + Verbindungslinien
(function () {
  const c = document.getElementById('fx'); if (!c) return;
  const x = c.getContext('2d');
  let W, H, P = [], DPR = Math.min(window.devicePixelRatio || 1, 2);
  const mouse = { x: -999, y: -999 };
  function size() {
    W = innerWidth; H = innerHeight; c.width = W * DPR; c.height = H * DPR; c.style.width = W + 'px'; c.style.height = H + 'px';
    x.setTransform(DPR, 0, 0, DPR, 0, 0);
    const n = Math.round(Math.min(110, W * H / 11000));
    P = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25 - .05, r: Math.random() * 1.6 + .3, a: Math.random() * .6 + .2, t: Math.random() * 6.28 }));
  }
  addEventListener('resize', size); size();
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
  function loop() {
    x.clearRect(0, 0, W, H);
    for (const p of P) {
      p.t += .02; p.x += p.vx; p.y += p.vy;
      const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
      if (d < 120) { p.x += dx / d * .8; p.y += dy / d * .8; }
      if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
      const al = p.a * (.6 + .4 * Math.sin(p.t));
      x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.283);
      x.fillStyle = `rgba(255,255,255,${al})`; x.shadowColor = 'rgba(255,255,255,.9)'; x.shadowBlur = 8 * p.r; x.fill();
    }
    x.shadowBlur = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 110) { x.strokeStyle = `rgba(255,255,255,${(1 - d / 110) * .09})`; x.lineWidth = .6; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); }
    }
    requestAnimationFrame(loop);
  }
  loop();
})();
