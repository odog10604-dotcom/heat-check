// New Year's 2027 decorations as small canvas helpers: fireworks, confetti, bunting, tinsel, balloons, and the party gear.
// Pure drawing, like festive.js: no state and no randomness at draw time (positions come from indexes and `t`), so
// anything here can be baked or live. Fireworks belong BEHIND the crowd and the hoop; confetti is sparse on purpose.
import { OUT, FONT, rr, circ, fillStroke } from '../engine/draw.js';

export const GOLD = '#ffd23f', GOLD_HI = '#fff0b0', GOLD_LO = '#c98f1e', SILVER = '#e3e9f7', SILVER_LO = '#9aa7c9', NAVY = '#1b2657', MIDNIGHT = '#0a0f2c';
const FOIL = [GOLD, SILVER, GOLD_LO, '#8fa2e8'];
let still = false;   // "Reduce motion": fireworks and confetti slow right down, and nothing falls in front of the court
try { const mq = window.matchMedia('(prefers-reduced-motion: reduce)'); still = mq.matches; mq.addEventListener && mq.addEventListener('change', (e) => { still = e.matches; }); } catch { /* old browser */ }

const frac = (x) => x - Math.floor(x), hash = (i, n) => frac(Math.sin(i * 127.1 + n * 311.7) * 43758.5453);
const mirrored = (ctx) => { try { return ctx.getTransform().a < 0; } catch { return false; } };   // facing left: lettering has to be turned back round

/** Fireworks over a band of sky (0..w, y0..y1). `n` launchers take turns; each rests now and then. Hotter = one or two more. */
export function fireworks(ctx, w, y0, y1, t, n, { heat = 0, alpha = 0.75, size = 1 } = {}) {
  if (still) t *= 0.15;
  ctx.save(); ctx.lineCap = 'round'; const base = ctx.globalAlpha * alpha;
  for (let i = 0; i < n + Math.max(0, heat - 1); i++) {
    const P = 4.4 + hash(i, 1) * 2.8, v = t / P + hash(i, 2), k = Math.floor(v), u = (v - k) * P;
    if (u > 2.7 || hash(i, k + 9) < 0.2) continue;
    const x = w * (0.05 + 0.9 * hash(i, k + 2)), y = y0 + (y1 - y0) * hash(i, k + 3), R = (44 + 46 * hash(i, k + 4)) * size, col = [GOLD, SILVER, '#ffb45e', '#a9b8ff'][(hash(i, k + 5) * 4) | 0];
    ctx.strokeStyle = ctx.fillStyle = col;
    if (u < 0.8) {   // on the way up
      const e = 1 - (1 - u / 0.8) ** 2, yy = y + (1 - e) * 240 * size; ctx.globalAlpha = base * 0.55; ctx.lineWidth = 2 * size;
      ctx.beginPath(); ctx.moveTo(x, yy + 20 * size * (1 - e) + 3); ctx.lineTo(x, yy); ctx.stroke(); continue;
    }
    const a = (u - 0.8) / 1.9, e = 1 - (1 - a) ** 3, fall = a * a * 26 * size;
    if (a < 0.35) {   // a soft bloom as it opens. Never a full-screen flash
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.3); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = base * 0.3 * (1 - a / 0.35); ctx.fillStyle = g; circ(ctx, x, y, R * 1.3); ctx.fill();
    }
    ctx.globalAlpha = base * (1 - a) ** 1.3; ctx.lineWidth = 2.1 * size; ctx.beginPath();
    for (const [ring, m] of [[1, 18], [0.55, 10]]) for (let j = 0; j < m; j++) {
      const q = (j / m) * 6.283 + k, r1 = R * ring * e, r0 = r1 * Math.max(0.12, 0.5 + a * 0.35), c = Math.cos(q), s = Math.sin(q);
      ctx.moveTo(x + c * r0, y + s * r0 + fall * 0.6); ctx.lineTo(x + c * r1, y + s * r1 + fall);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** A few foil pieces drifting down over w x h. Each sits out about half its falls, so it comes and goes. */
export function confetti(ctx, w, h, t, n, { heat = 0, size = 1, alpha = 0.8, front = false } = {}) {
  if (front && still) return;
  if (still) t *= 0.15;
  ctx.save(); ctx.globalAlpha *= alpha; const H = h + 40;
  for (let c = 0; c < 4; c++) {
    ctx.fillStyle = FOIL[c]; ctx.beginPath();
    for (let i = c; i < n; i += 4) {
      const v = frac(i * 0.75488) + (t * (34 + 34 * frac(i * 0.3819))) / H;
      if (hash(i, Math.floor(v)) > 0.5 + heat * 0.12) continue;
      const y = frac(v) * H - 20, x = ((frac(i * 0.61803 + Math.floor(v) * 0.37) * w + Math.sin(t * 0.9 + i) * 20) % w + w) % w;
      const a = t * 1.1 + i * 1.7, hw = 4.2 * size, hh = 2.6 * size * Math.cos(t * (2.2 + (i % 3) * 0.6) + i), cs = Math.cos(a), sn = Math.sin(a);   // it flips as it falls
      ctx.moveTo(x - hw * cs + hh * sn, y - hw * sn - hh * cs); ctx.lineTo(x + hw * cs + hh * sn, y + hw * sn - hh * cs); ctx.lineTo(x + hw * cs - hh * sn, y + hw * sn + hh * cs); ctx.lineTo(x - hw * cs - hh * sn, y - hw * sn + hh * cs); ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

export function star(ctx, x, y, r, fill = GOLD, lw = 2, rot = 0, stroke = OUT) {
  ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? r * 0.46 : r, a = (i / 10) * 6.283 - 1.571 + rot; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); fillStroke(ctx, fill, lw, stroke);
}

/** A string of foil pennants from (x0,y0) to (x1,y1), hanging by `sag`: gold, silver, navy. `t` = null hangs still (for baking). */
export function bunting(ctx, x0, y0, x1, y1, sag, { size = 13, t = null, lw = 1.6 } = {}) {
  const f = (u) => y0 + (y1 - y0) * u + sag * 4 * u * (1 - u), n = Math.max(3, Math.round(Math.abs(x1 - x0) / (size * 1.55)));
  ctx.lineJoin = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i <= 16; i++) { const u = i / 16; ctx.lineTo(x0 + (x1 - x0) * u, f(u)); } ctx.stroke();
  for (let i = 0; i < n; i++) {
    const u0 = (i + 0.12) / n, u1 = (i + 0.88) / n, um = (u0 + u1) / 2, sw = t == null ? 0 : Math.sin(t * 1.8 + i * 0.9) * size * 0.12;
    ctx.beginPath(); ctx.moveTo(x0 + (x1 - x0) * u0, f(u0)); ctx.lineTo(x0 + (x1 - x0) * u1, f(u1)); ctx.lineTo(x0 + (x1 - x0) * um + sw, f(um) + size * 1.25); ctx.closePath(); fillStroke(ctx, [GOLD, SILVER, '#3a4a96'][i % 3], lw);
  }
}

/** A fringe of gold tinsel hanging from a straight edge. */
export function tinsel(ctx, x0, x1, y, len, t = 0) {
  for (const [col, k, w] of [[GOLD_LO, 1, 3], [GOLD, 0.8, 2.2]]) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath();
    for (let x = x0 + 2, i = 0; x < x1; x += 4, i++) { ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(t * 2 + i * 0.7) * 1.4, y + len * k * (0.75 + 0.25 * Math.sin(i * 2.3))); }
    ctx.stroke();
  }
}

function balloon(ctx, x, y, r, col) {
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.08, 0, 0, 7); fillStroke(ctx, col, Math.max(1.4, r * 0.12));
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.24, r * 0.15, -0.7, 0, 7); ctx.fill();
}
/** A balloon column standing on (x, y), `h` tall, with a star on top. Where Christmas put its trees. */
export function balloons(ctx, x, y, h) {
  const r = h * 0.075, n = Math.floor((h * 0.84) / (r * 1.45));
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y, r * 2.6, r * 0.5, 0, 0, 7); ctx.fill();
  for (let i = 0; i < n; i++) {
    const yy = y - r - i * r * 1.45, c = [GOLD, SILVER, '#31418f'];
    for (const s of i % 2 ? [-1, 1, 0] : [1, -1, 0]) balloon(ctx, x + s * r * 1.12, yy + (s ? 0 : r * 0.2), r, c[(i + s + 3) % 3]);
  }
  star(ctx, x, y - h * 0.93, h * 0.11, GOLD, 2.5);
}

/** Foil number balloons. `lit` 0..1 adds a glow. Centred on (x, y), `s` tall. */
export function foilYear(ctx, x, y, s, t = 0, { text = '2027', sway = 1 } = {}) {
  ctx.save(); ctx.font = `900 ${s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  [...text].forEach((ch, i) => {
    const px = x + (i - (text.length - 1) / 2) * s * 0.72, py = y + Math.sin(t * 1.3 + i * 1.4) * s * 0.05 * sway;
    ctx.save(); ctx.translate(px, py); ctx.rotate([-0.07, 0.04, -0.03, 0.08][i % 4]);
    const g = ctx.createLinearGradient(0, -s * 0.45, 0, s * 0.45); for (const [o, c] of i % 2 ? [[0, '#ffffff'], [0.5, SILVER], [1, SILVER_LO]] : [[0, GOLD_HI], [0.5, GOLD], [1, GOLD_LO]]) g.addColorStop(o, c);
    ctx.lineWidth = s * 0.2; ctx.strokeStyle = OUT; ctx.strokeText(ch, 0, 0); ctx.lineWidth = s * 0.07; ctx.strokeStyle = ctx.fillStyle = g; ctx.strokeText(ch, 0, 0); ctx.fillText(ch, 0, 0); ctx.restore();
  });
  ctx.restore();
}

/** A mirror ball on a cord, and its specks of light crossing a wall (0..w, y0..y1). */
export function mirrorBall(ctx, x, y, r, t, top = 0) {
  ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, y - r); ctx.stroke();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#aab6da'); g.addColorStop(1, '#4b578c'); circ(ctx, x, y, r); fillStroke(ctx, g, 3);
  ctx.save(); circ(ctx, x, y, r - 1); ctx.clip(); ctx.strokeStyle = 'rgba(30,38,90,.45)'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let i = -3; i <= 3; i++) { const yy = y + i * r * 0.27; ctx.moveTo(x - r, yy); ctx.lineTo(x + r, yy); }
  for (let i = 0; i < 6; i++) { const rx = Math.cos(((i + frac(t * 0.25)) / 6) * Math.PI) * r; ctx.moveTo(x + rx, y - r); ctx.quadraticCurveTo(x + rx * 1.25, y, x + rx, y + r); } ctx.stroke(); ctx.restore();
}
export function specks(ctx, w, y0, y1, t, n = 26) {
  if (still) t *= 0.15;
  ctx.save();
  for (const c of [0, 1]) {
    ctx.fillStyle = c ? 'rgba(255,221,130,.2)' : 'rgba(220,230,255,.16)'; ctx.beginPath();
    for (let i = c; i < n; i += 2) { const x = frac(i * 0.61803 + t * 0.012 * (1 + (i % 3) * 0.3)) * (w + 40) - 20, y = y0 + frac(i * 0.75488) * (y1 - y0); ctx.moveTo(x + 9, y); ctx.ellipse(x, y, 9, 5, -0.3, 0, 6.283); }
    ctx.fill();
  }
  ctx.restore();
}

/** Gold and silver stripes along a path (the hoop's pole). */
export function foilPole(ctx, path, w) {
  path(); ctx.lineCap = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = w + 6; ctx.stroke(); ctx.strokeStyle = SILVER; ctx.lineWidth = w; ctx.stroke();
  ctx.lineCap = 'butt'; ctx.setLineDash([w * 0.95, w * 1.15]); ctx.strokeStyle = GOLD_LO; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round';
}

// ------------------------------------------------------------------ hats
/** A cone party hat: base centred on (0, 0), `w` half-width, `h` tall, two colours of stripe. The caller positions it. */
function cone(ctx, w, h, a, b, lw = 3, turns = 3) {
  const path = () => { ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(0, w * 0.42, w, 0); ctx.lineTo(0, -h); ctx.closePath(); };
  ctx.lineJoin = 'round'; path(); ctx.fillStyle = a; ctx.fill(); ctx.save(); ctx.clip(); ctx.strokeStyle = b; ctx.lineWidth = (h / turns) * 0.42;
  ctx.beginPath(); for (let i = 0; i <= turns; i++) { const y = -(i / turns) * h; ctx.moveTo(-w * 1.1, y + h * 0.02); ctx.lineTo(w * 1.1, y - h * 0.16); } ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.moveTo(-w * 0.62, 0); ctx.lineTo(-w * 0.3, 0); ctx.lineTo(0, -h); ctx.closePath(); ctx.fill(); ctx.restore();
  path(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
}
/** A small hat for anyone who isn't a playable character. `k` 0..1 picks one: mostly cones, the odd top hat. (x, y) = brim centre. */
export function miniParty(ctx, x, y, s, dir = 1, k = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(0.16 * dir);
  if (k > 0.8) return topHat(ctx, 1), ctx.restore();
  const [a, b] = k < 0.3 ? [GOLD, '#fff'] : k < 0.55 ? ['#3a4a96', GOLD] : [SILVER, '#7384d6'];
  cone(ctx, 8, 20, a, b, 2); circ(ctx, 0, -20.5, 3.4); fillStroke(ctx, k < 0.3 ? SILVER : GOLD, 1.6); ctx.restore();
}
/** A top hat with a gold band. (0, 0) = brim centre; about 20 wide at s = 1. */
export function topHat(ctx, s) {
  ctx.save(); ctx.scale(s, s); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(-9, -18); ctx.quadraticCurveTo(0, -21, 9, -18); ctx.lineTo(8, -1); ctx.closePath(); fillStroke(ctx, '#232a4d', 2);
  ctx.fillStyle = GOLD; ctx.fillRect(-7.6, -7, 15.2, 4); ctx.beginPath(); ctx.ellipse(0, 0, 13, 3.2, 0, 0, 7); fillStroke(ctx, '#232a4d', 2); ctx.restore();
}

/** Novelty 2027 glasses. The middle two digits are the lenses, centred on (x1, y) and (x2, y). */
export function yearGlasses(ctx, x1, x2, y, { col = GOLD, w = 1 } = {}) {
  const p = x2 - x1, m = (x1 + x2) / 2, a = p * 0.38, b = p * 0.56;
  ctx.save(); ctx.translate(m, y); if (mirrored(ctx)) ctx.scale(-1, 1); ctx.lineCap = ctx.lineJoin = 'round';
  const two = (x) => { ctx.moveTo(x - a, -b * 0.5); ctx.bezierCurveTo(x - a, -b * 1.3, x + a, -b * 1.3, x + a, -b * 0.4); ctx.quadraticCurveTo(x + a * 0.9, b * 0.2, x - a, b); ctx.lineTo(x + a, b); };
  const digits = () => { ctx.beginPath(); two(-1.5 * p); ctx.moveTo(-0.5 * p + a, 0); ctx.ellipse(-0.5 * p, 0, a, b, 0, 0, 6.283); two(0.5 * p); ctx.moveTo(1.5 * p - a, -b); ctx.lineTo(1.5 * p + a, -b); ctx.lineTo(1.5 * p - a * 0.2, b); };
  digits(); ctx.strokeStyle = OUT; ctx.lineWidth = p * 0.36 * w; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = p * 0.19 * w; ctx.stroke(); ctx.restore();
}

// ------------------------------------------------------------------ the playable characters' party gear
// Drawn inside the head's own space (characters.js), like the Santa hats, so it nods, squashes and jumps with the head and
// shows in every view, portrait and share card. `o` = { t, back, flow (hair's wind), lift (0..1.2 on a jump) }.
const GEAR = {
  // The party hat is worn as part of the armour. His plume has been stuffed into the top of it. He considers this regulation.
  knight(ctx, rx, ry, o, d) {
    const w = rx * 0.5, h = ry * 1.12, f = Math.max(-0.6, Math.min(2, o.flow)) * 5, sway = Math.sin(o.t * 2.6) * 3;
    if (!o.back) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-rx * 0.5, -ry * 0.95); ctx.quadraticCurveTo(-rx * 1.2, ry * 0.9, rx * 0.35, ry * 1.04); ctx.stroke(); }   // the elastic, under the chin
    ctx.translate(o.back ? 0 : -rx * 0.12, -ry * 0.98); ctx.rotate(o.back ? 0.05 : -0.12);
    const plume = () => { ctx.beginPath(); ctx.moveTo(-4, -h + 7);
      if (o.back) { ctx.quadraticCurveTo(-16 + sway, -h - ry * 0.5, sway * 2, -h - ry * 0.72); ctx.quadraticCurveTo(16 + sway, -h - ry * 0.5, 4, -h + 7); }
      else { ctx.quadraticCurveTo(-4, -h - ry * 0.72, -rx * 0.8 - f + sway, -h - ry * 0.42); ctx.quadraticCurveTo(-rx * 1.3 - f * 1.5 + sway, -h - ry * 0.1, -rx * 1.4 - f * 2 + sway, -h + ry * 0.6 - o.lift * 10); ctx.quadraticCurveTo(-rx * 0.85 - f, -h + ry * 0.1, 5, -h + 7); }
      ctx.closePath(); fillStroke(ctx, d.plume, 2.5); };
    plume(); cone(ctx, w, h, '#2c3b86', GOLD, 3, 3); star(ctx, 0, -h * 0.3, ry * 0.2, SILVER, 2);
  },
  // Novelty glasses, pushed up so he can see the data, and a countdown clock of his own design. It has said 11:59 for a while now.
  tech(ctx, rx, ry, o) {
    if (!o.back) yearGlasses(ctx, rx * 0.06, rx * 0.64, -ry * 0.72);
    ctx.save(); ctx.translate(o.back ? 0 : -rx * 0.12, -ry * 1.42); ctx.rotate((o.back ? 0.05 : -0.08) + Math.sin(o.t * 2.3) * 0.02);
    ctx.strokeStyle = OUT; ctx.lineWidth = 5; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(s * 9, 6); ctx.lineTo(s * 7, ry * 0.38); } ctx.stroke();
    rr(ctx, -24, -11, 48, 21, 5); fillStroke(ctx, '#0b1030', 3, OUT); rr(ctx, -24, -11, 48, 21, 5); ctx.strokeStyle = SILVER_LO; ctx.lineWidth = 1.4; ctx.stroke();
    if (mirrored(ctx)) ctx.scale(-1, 1);
    ctx.font = `900 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffb52e';
    ctx.fillText('11', -11.5, 0.5); ctx.fillText('59', 11.5, 0.5); if (frac(o.t) < 0.55) ctx.fillText(':', 0, -0.5); ctx.restore();
  },
  // Two stars on springs. They bob at their own pace. So does he.
  himmy(ctx, rx, ry, o) {
    ctx.lineCap = 'round'; ctx.beginPath(); ctx.ellipse(o.back ? 0 : -2, -ry * 0.1, rx * 0.98, ry * 0.95, 0, Math.PI * 1.14, Math.PI * 1.84); ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = SILVER; ctx.lineWidth = 3.6; ctx.stroke();
    [[-0.5, -1, GOLD], [0.34, 1, SILVER]].forEach(([bx, s, col], i) => {
      const x0 = rx * bx, y0 = -ry * 0.97, a = s * 0.26 + Math.sin(o.t * 1.9 + i * 1.3) * 0.2 - Math.max(-0.6, Math.min(2, o.flow)) * 0.16, len = ry * (0.82 + 0.06 * Math.sin(o.t * 3.1 + i)) + o.lift * 6, dx = Math.sin(a), dy = -Math.cos(a);
      const coil = () => { ctx.beginPath(); ctx.moveTo(x0, y0); for (let k = 1; k <= 12; k++) { const u = k / 12, z = k === 12 ? 0 : (k % 2 ? 3.4 : -3.4); ctx.lineTo(x0 + dx * len * u - dy * z, y0 + dy * len * u + dx * z); } };
      coil(); ctx.strokeStyle = OUT; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = '#cfd8ee'; ctx.lineWidth = 2; ctx.stroke();
      star(ctx, x0 + dx * (len + 6), y0 + dy * (len + 6), ry * 0.34, col, 2.6, a + Math.sin(o.t * 1.4 + i) * 0.15);
    });
  },
  // A perfectly ordinary party hat, worn a little far forward. Do not say the word "unicorn".
  darkhorse(ctx, rx, ry, o) {
    const h = ry * 1.12, tw = Math.max(0, Math.sin(o.t * 1.6 + 0.9) - 0.55) / 0.45;
    ctx.save(); ctx.translate(o.back ? 0 : rx * 0.44, -ry * (o.back ? 0.93 : 0.74)); ctx.rotate(o.back ? 0 : 0.4); cone(ctx, rx * 0.25, h, '#fff7e2', GOLD, 2.8, 5);
    if (tw > 0) { ctx.translate(0, -h - 1); ctx.fillStyle = '#fffbe6'; ctx.beginPath(); for (let i = 0; i < 8; i++) { const r = (i % 2 ? 2.4 : 11) * tw, a = (i / 8) * 6.283; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }   // it sparkles. he has not noticed
    ctx.restore();
  },
};
export function partyGear(ctx, def, rx, ry, o) { ctx.save(); ctx.lineJoin = 'round'; (GEAR[def.id] || GEAR.tech)(ctx, rx, ry, o, def); ctx.restore(); }
