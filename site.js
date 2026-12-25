'use strict';
const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
let C = {};
const readColours = () => { for (const n of ['ground', 'raised', 'ink', 'soft', 'line', 'dot', 'mark']) C[n] = css('--' + n); };
readColours();

// Size a canvas for the screen's pixel density; returns [context, width, height] in CSS pixels.
function fit(cv, ratio) {
  const w = cv.clientWidth, h = Math.round(w * ratio), d = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px';
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  return [g, w, h];
}

/* ---- Survey: replay of a recorded mission ---- */
const survey = (() => {
  const R = window.RUN, cv = $('map');
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const seen = bytes(R.seen), last = bytes(R.last), state = bytes(R.state);
  // Crop to the part of the grid that was mapped.
  let c0 = R.w, c1 = 0, r0 = R.h, r1 = 0; const cells = [];
  for (let i = 0; i < state.length; i++) if (state[i]) {
    const c = i % R.w, r = i / R.w | 0; cells.push(i);
    c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
  }
  c0--; r0--; c1 += 2; r1 += 2;
  let g, w, h, k, f = 1, raf = 0;
  const px = (x, y) => [((x / 100 - R.x0) / R.res - c0) * k, (R.h - (y / 100 - R.y0) / R.res - r0) * k];
  function draw() {
    g.clearRect(0, 0, w, h);
    const t = f * 255;
    for (const wall of [false, true]) {
      g.fillStyle = wall ? C.ink : C.dot; g.beginPath();
      const rad = k * (wall ? .46 : .17);
      for (const i of cells) {
        if (seen[i] > t) continue;
        const s = last[i] <= t ? state[i] >> 2 : state[i] & 3;
        if (!s || (s === 2) !== wall) continue;
        const x = (i % R.w - c0 + .5) * k, y = ((i / R.w | 0) - r0 + .5) * k;
        g.moveTo(x + rad, y); g.arc(x, y, rad, 0, 6.2832);
      }
      g.fill();
    }
    const n = Math.max(1, Math.round(f * (R.path.length - 1)));
    g.strokeStyle = g.fillStyle = C.mark; g.lineWidth = Math.max(1.6, k * .3); g.lineJoin = g.lineCap = 'round';
    g.beginPath(); for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo'](...px(R.path[i][0], R.path[i][1])); g.stroke();
    const [x, y, a] = R.path[n], [X, Y] = px(x, y);
    g.save(); g.translate(X, Y); g.rotate(-a * Math.PI / 180);
    g.globalAlpha = .16; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, k * 14, -.4, .4); g.fill(); g.globalAlpha = 1;
    g.beginPath(); g.roundRect(-3.4 * k, -2.4 * k, 6.8 * k, 4.8 * k, k); g.fill(); g.restore();
    const s = Math.round(f * R.T); $('clock').textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`;
  }
  const show = v => { f = v; $('time').value = Math.round(v * 1000); draw(); };
  function play() {
    cancelAnimationFrame(raf); let t0;
    const tick = t => { t0 ??= t; const v = Math.min(1, (t - t0) / 16000); show(v); if (v < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  }
  const size = () => { [g, w, h] = fit(cv, (r1 - r0) / (c1 - c0)); k = w / (c1 - c0); draw(); };
  size();
  $('time').addEventListener('input', e => { cancelAnimationFrame(raf); f = e.target.value / 1000; draw(); });
  $('replay').addEventListener('click', play);
  if (!still) { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); play(); } }, { threshold: .4 }); o.observe(cv); }
  return { size, draw };
})();

/* ---- Pressure: simplified model of the pulse regulator ---- */
const press = (() => {
  const cv = $('press'), SPAN = 24, DT = .02;
  let g, w, h, p = 0, target = 2, t = 0, until = 0, valve = 0, next = 0, log = [];
  function step() {
    // Outside the band: open one valve for a pulse sized to close 60% of the error, then let it settle.
    if (t >= next && Math.abs(target - p) > .05) {
      const e = target - p; valve = Math.sign(e);
      until = t + Math.min(.6, Math.max(.02, .6 * Math.abs(e) / 2.6)); next = until + .55;
    }
    if (t >= until) valve = 0;
    p += (valve * 2.6 - .012 * p) * DT; t += DT;
    log.push([t, p, target, valve]); if (log.length > SPAN / DT) log.shift();
  }
  function draw() {
    g.clearRect(0, 0, w, h);
    const L = 30, B = h - 22, y = v => B - v / 4.6 * (B - 8), t0 = Math.max(0, t - SPAN), x = s => L + (s - t0) / SPAN * (w - L - 4);
    g.font = '13px Archivo, sans-serif'; g.textBaseline = 'middle'; g.lineWidth = 1;
    for (let v = 0; v <= 4; v++) { g.strokeStyle = C.line; g.beginPath(); g.moveTo(L, y(v)); g.lineTo(w, y(v)); g.stroke(); g.fillStyle = C.soft; g.fillText(v, 6, y(v)); }
    g.fillText('bar', 6, h - 8);
    const line = (i, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); log.forEach((r, n) => g[n ? 'lineTo' : 'moveTo'](x(r[0]), y(r[i]))); g.stroke(); };
    line(2, C.soft, 1.2); line(1, C.mark, 2.4);
    g.fillStyle = C.ink; const bw = Math.max(1, (w - L) / (SPAN / DT));
    for (const r of log) if (r[3]) g.fillRect(x(r[0]), r[3] > 0 ? B + 5 : B + 12, bw + .6, 6);
  }
  const size = () => { [g, w, h] = fit(cv, .52); draw(); };
  for (let i = 0; i < 900; i++) { if (i === 420) target = 3; if (i === 700) target = 2; step(); }
  size();
  $('target').addEventListener('input', e => { target = +e.target.value; $('tval').textContent = target.toFixed(1) + ' bar'; if (still) { for (let i = 0; i < 300; i++) step(); draw(); } });
  let on = false, prev = 0, acc = 0;
  const tick = now => { if (!on) return; acc += Math.min(.1, (now - prev) / 1000); prev = now; while (acc >= DT) { step(); acc -= DT; } draw(); requestAnimationFrame(tick); };
  if (!still) new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) { prev = performance.now(); requestAnimationFrame(tick); } }).observe(cv);
  return { size, draw };
})();

/* ---- Leg: the robot's inverse kinematics, seen from the side ---- */
const leg = (() => {
  const cv = $('leg'), COXA = 50, FEMUR = 80, TIBIA = 100, HOME = [105, 90];
  let g, w, h, k, foot = [...HOME], run = false, t0 = 0;
  const ox = () => w * .24, oy = () => h * .3;
  function solve(x, z) {
    const horiz = x - COXA, dist = Math.max(21, Math.min(Math.hypot(horiz, z), FEMUR + TIBIA - 1));
    const clamp = v => Math.max(-1, Math.min(1, v));
    const knee = Math.acos(clamp((FEMUR ** 2 + TIBIA ** 2 - dist ** 2) / (2 * FEMUR * TIBIA)));
    const lift = Math.atan2(z, horiz) - Math.acos(clamp((FEMUR ** 2 + dist ** 2 - TIBIA ** 2) / (2 * FEMUR * dist)));
    return { knee, lift };
  }
  function draw() {
    g.clearRect(0, 0, w, h);
    const { knee, lift } = solve(...foot), P = (x, z) => [ox() + x * k, oy() + z * k];
    const a = [COXA, 0], b = [COXA + FEMUR * Math.cos(lift), FEMUR * Math.sin(lift)];
    const th = lift + Math.PI - knee, c = [b[0] + TIBIA * Math.cos(th), b[1] + TIBIA * Math.sin(th)];
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, P(0, HOME[1])[1]); g.lineTo(w, P(0, HOME[1])[1]); g.stroke();
    g.setLineDash([2, 6]); g.beginPath(); g.arc(...P(...a), (FEMUR + TIBIA - 1) * k, -1.2, 1.9); g.stroke(); g.setLineDash([]);
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = 11 * k;
    g.beginPath(); g.moveTo(...P(-25, 0)); g.lineTo(...P(...a)); g.lineTo(...P(...b)); g.lineTo(...P(...c)); g.stroke();
    g.fillStyle = C.raised; for (const j of [a, b]) { g.beginPath(); g.arc(...P(...j), 3 * k, 0, 7); g.fill(); }
    g.fillStyle = C.mark; g.beginPath(); g.arc(...P(...c), 7.5 * k, 0, 7); g.fill();
    const deg = r => Math.round(r * 180 / Math.PI) + '°';
    $('angles').textContent = `Hip ${deg(-lift)}, knee ${deg(knee)}`;
  }
  const size = () => { [g, w, h] = fit(cv, .62); k = h / 235; draw(); };
  const stop = () => { run = false; $('step').textContent = 'Take steps'; };
  const set = (x, z) => { foot = [Math.max(COXA + 5, Math.min(COXA + 178, x)), Math.max(-55, Math.min(150, z))]; draw(); };
  const drag = e => { const r = cv.getBoundingClientRect(); set((e.clientX - r.left - ox()) / k, (e.clientY - r.top - oy()) / k); };
  cv.addEventListener('pointerdown', e => { stop(); cv.setPointerCapture(e.pointerId); drag(e); });
  cv.addEventListener('pointermove', e => { if (cv.hasPointerCapture(e.pointerId)) drag(e); });
  cv.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
    if (d) { e.preventDefault(); stop(); set(foot[0] + d[0], foot[1] + d[1]); }
  });
  // The robot's trot: half the cycle swinging along an ellipse, half on the ground.
  const tick = now => {
    if (!run) return; const phi = (now - t0) / 1000 * .8 % 1, S = 38, H = 38;
    foot = phi < .5 ? [HOME[0] - S * Math.cos(Math.PI * phi * 2), HOME[1] - H * Math.sin(Math.PI * phi * 2)] : [HOME[0] + S * (1 - 2 * (phi - .5) * 2), HOME[1]];
    draw(); requestAnimationFrame(tick);
  };
  $('step').addEventListener('click', () => { if (run) return stop(); run = true; $('step').textContent = 'Stop'; t0 = performance.now(); requestAnimationFrame(tick); });
  size();
  return { size, draw };
})();

const all = [survey, press, leg];
let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; all.forEach(x => x.size()); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColours(); all.forEach(x => x.draw()); });
