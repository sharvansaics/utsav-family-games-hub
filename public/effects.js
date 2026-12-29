'use strict';

/**
 * Utsav Hub Visual Effects Engine
 * - Ambient golden bokeh backdrop on #bgCanvas
 * - High-FPS celebration confetti bursts on #confettiCanvas
 */
window.UtsavFX = (() => {
  // ---- Ambient Bokeh ----
  const bgCanvas = document.getElementById('bgCanvas');
  const bgCtx = bgCanvas ? bgCanvas.getContext('2d') : null;
  let orbs = [];

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (bgCanvas && bgCtx) {
      bgCanvas.width = w * dpr;
      bgCanvas.height = h * dpr;
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (cfCanvas && cfCtx) {
      cfCanvas.width = w * dpr;
      cfCanvas.height = h * dpr;
      cfCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function initOrbs() {
    orbs = [];
    const colors = [
      'rgba(251, 191, 36, 0.14)',
      'rgba(16, 185, 129, 0.11)',
      'rgba(139, 92, 246, 0.13)',
      'rgba(56, 189, 248, 0.10)',
    ];
    for (let i = 0; i < 20; i++) {
      orbs.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 22 + Math.random() * 78,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -0.1 - Math.random() * 0.22,
        color: colors[i % colors.length],
      });
    }
  }

  function drawBg() {
    if (!bgCtx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    bgCtx.clearRect(0, 0, w, h);

    for (const o of orbs) {
      o.x += o.vx;
      o.y += o.vy;
      if (o.y + o.r < -20) {
        o.y = h + o.r + 10;
        o.x = Math.random() * w;
      }
      if (o.x + o.r < -20) o.x = w + o.r;
      if (o.x - o.r > w + 20) o.x = -o.r;

      const grad = bgCtx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
      grad.addColorStop(0, o.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      bgCtx.fillStyle = grad;
      bgCtx.beginPath();
      bgCtx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      bgCtx.fill();
    }
    requestAnimationFrame(drawBg);
  }

  // ---- Confetti Engine ----
  const cfCanvas = document.getElementById('confettiCanvas');
  const cfCtx = cfCanvas ? cfCanvas.getContext('2d') : null;
  let particles = [];
  let cfRunning = false;

  const CONFETTI_COLORS = ['#fde047', '#f59e0b', '#fb7185', '#34d399', '#38bdf8', '#a78bfa', '#ffffff'];

  function burst(count = 95) {
    const w = window.innerWidth;
    const origins = [
      { x: w * 0.25, y: window.innerHeight * 0.35 },
      { x: w * 0.75, y: window.innerHeight * 0.35 },
      { x: w * 0.5, y: window.innerHeight * 0.22 },
    ];
    for (let i = 0; i < count; i++) {
      const origin = origins[i % origins.length];
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 11;
      particles.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 6,
        size: 6 + Math.random() * 6,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 14,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        life: 1,
        decay: 0.008 + Math.random() * 0.008,
      });
    }
    if (!cfRunning) {
      cfRunning = true;
      requestAnimationFrame(drawConfetti);
    }
  }

  function drawConfetti() {
    if (!cfCtx) {
      cfRunning = false;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    cfCtx.clearRect(0, 0, w, h);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24; // gravity
      p.vx *= 0.99;
      p.rot += p.vRot;
      p.life -= p.decay;

      if (p.life <= 0 || p.y > h + 40) {
        particles.splice(i, 1);
        continue;
      }

      cfCtx.save();
      cfCtx.globalAlpha = Math.max(0, p.life);
      cfCtx.translate(p.x, p.y);
      cfCtx.rotate((p.rot * Math.PI) / 180);
      cfCtx.fillStyle = p.color;
      cfCtx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      cfCtx.restore();
    }

    if (particles.length > 0) {
      requestAnimationFrame(drawConfetti);
    } else {
      cfCtx.clearRect(0, 0, w, h);
      cfRunning = false;
    }
  }

  function burstAt(x, y, palette = CONFETTI_COLORS, count = 22) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.2 + Math.random() * 6.5;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.4,
        size: 4 + Math.random() * 5,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 18,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 1,
        decay: 0.022 + Math.random() * 0.018,
      });
    }
    if (!cfRunning) {
      cfRunning = true;
      requestAnimationFrame(drawConfetti);
    }
  }

  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();
  initOrbs();
  requestAnimationFrame(drawBg);

  return { burst, burstAt };
})();
