// The Midnight Rooftop on New Year's Eve: a party on the roof across from the ball drop. The ball is a basketball.
// Same map id and layout as the rooftop in content/maps.js. Like winter.js, everything that never moves is painted once
// into offscreen images; per frame there are those, the floor, the ball, fireworks, lights, a few fans and confetti.
import { rr, circ, fillStroke, OUT, FONT } from '../engine/draw.js';
import { mulberry32 } from '../core/rng.js';
import { GOLD, GOLD_HI, GOLD_LO, SILVER, bunting, balloons, fireworks, confetti, topHat } from './newyear.js';

const grad = (ctx, y0, y1, stops) => { const g = ctx.createLinearGradient(0, y0, 0, y1); for (const [o, c] of stops) g.addColorStop(o, c); return g; };
const COLUMNS = [[0.215, 190], [0.79, 215]];   // balloon columns: fraction of the width, height
const TOWER = 0.42;                            // where the ball-drop tower stands, as a fraction of the width
/** Its x. On the home screen of a phone held sideways the logo covers that spot, so main.js asks for a place near the right edge. */
const towerX = (L, env) => (env.towerRight ? L.w - env.towerRight / L.s : L.w * TOWER);
const towerH = (gy) => Math.min(380, gy * 0.6);

function block(ctx, r, x, w, top, base, body, win, lit, cw, ch) {
  ctx.fillStyle = body; ctx.fillRect(x, top, w, base - top + 2);
  for (let y = top + 12; y < base - 8; y += ch + 8) for (let xx = x + 8; xx < x + w - cw - 2; xx += cw + 7) { const v = r(); if (v > lit) continue; ctx.fillStyle = v < 0.05 ? '#dfe8ff' : win; ctx.globalAlpha = 0.4 + 0.5 * r(); ctx.fillRect(xx, y, cw, ch); }
  ctx.globalAlpha = 1;
}
function scenery(ctx, L, tx) {
  const { w, groundY: gy } = L, base = gy - 60, r = mulberry32(2027), h = towerH(gy);
  ctx.fillStyle = grad(ctx, 0, base, [[0, '#04071a'], [0.5, '#0c1542'], [0.85, '#2a2f6e'], [1, '#6d5688']]); ctx.fillRect(0, 0, w, base + 4);
  ctx.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { ctx.globalAlpha = 0.2 + 0.5 * r(); circ(ctx, r() * w, r() * Math.max(60, gy - 330), 0.6 + r() * 1.1); ctx.fill(); } ctx.globalAlpha = 1;
  for (let x = -20; x < w + 40;) { const bw = 46 + r() * 54; block(ctx, r, x, bw, base - 110 - r() * 180, base, '#1d2558', '#d9b06a', 0.28, 5, 7); x += bw + 3; }
  ctx.fillStyle = grad(ctx, base - 300, base, [[0, 'rgba(90,100,180,0)'], [1, 'rgba(230,180,120,.22)']]); ctx.fillRect(0, base - 300, w, 300);
  block(ctx, r, tx - 48, 96, base - h * 0.7, base, '#27316b', '#ffd996', 0.4, 6, 9); block(ctx, r, tx - 34, 68, base - h + 34, base - h * 0.7, '#27316b', '#ffd996', 0.4, 6, 9);
  ctx.strokeStyle = GOLD_LO; ctx.lineWidth = 3; ctx.beginPath(); for (const [ww, k] of [[96, 0.7], [68, 1]]) { const y = base - h * k + (k === 1 ? 34 : 0); ctx.moveTo(tx - ww / 2 - 3, y); ctx.lineTo(tx + ww / 2 + 3, y); } ctx.stroke();
  for (let x = -30; x < w + 40;) { const bw = 70 + r() * 70; block(ctx, r, x, bw, base - 50 - r() * 100, base, '#0f1538', '#ffd48a', 0.42, 9, 12); x += bw + 8 + r() * 24; }
}
function parapet(ctx, L) {
  const { w, groundY: gy } = L;
  ctx.fillStyle = '#303a6b'; ctx.fillRect(0, gy - 62, w, 42); ctx.strokeStyle = 'rgba(8,12,40,.35)'; ctx.lineWidth = 2; ctx.beginPath(); for (let x = 30; x < w; x += 70) { ctx.moveTo(x, gy - 58); ctx.lineTo(x, gy - 22); } ctx.stroke();
  ctx.fillStyle = '#7f8bb8'; ctx.fillRect(0, gy - 70, w, 10); ctx.fillStyle = GOLD_LO; ctx.fillRect(0, gy - 61, w, 2.5);
  for (let x = -20; x < w; x += 118) bunting(ctx, x, gy - 58, x + 118, gy - 58, 6, { size: 12 });
}
function build(L, res, kit, tx) {
  const { w, groundY: gy } = L;
  return { res, tx,
    back: kit.bake(0, 0, w, gy + 2, res, (g) => scenery(g, L, tx)),
    front: kit.bake(0, gy - 260, w, 290, res, (g) => { parapet(g, L); for (const [f, h] of COLUMNS) balloons(g, w * f, gy - 14, h); }),
    fans: kit.makeFans(33, [{ y: gy - 74, x0: 30, x1: w - 20, step: 46, skip: 0.22 }]) };
}

/** The drop, on a loop: 17 s down the pole, "2026" flips to "2027" when it lands, then back up for anyone who missed it. */
function ballDrop(ctx, x, base, h, t) {
  const c = t % 27, u = c < 17 ? c / 17 : c < 24.5 ? 1 : 1 - (c - 24.5) / 2.5, down = c >= 17 && c < 24.5, top = base - h - h * 0.24, foot = base - h - 13, y = top + (foot - top) * u, r = 15;
  ctx.strokeStyle = '#aab6da'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, base - h + 6); ctx.lineTo(x, top - 14); ctx.stroke();
  const g = ctx.createRadialGradient(x, y, 4, x, y, down ? 74 : 46); g.addColorStop(0, `rgba(255,205,110,${down ? 0.6 : 0.42})`); g.addColorStop(1, 'rgba(255,205,110,0)'); ctx.fillStyle = g; ctx.fillRect(x - 74, y - 74, 148, 148);
  const b = ctx.createRadialGradient(x - 5, y - 6, 1, x, y, r); b.addColorStop(0, '#ffe2a6'); b.addColorStop(0.6, '#ff9a35'); b.addColorStop(1, '#d9610f'); circ(ctx, x, y, r); fillStroke(ctx, b, 2.6);
  ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.moveTo(x - 9, y - 11.5); ctx.quadraticCurveTo(x - 1, y, x - 9, y + 11.5); ctx.moveTo(x + 9, y - 11.5); ctx.quadraticCurveTo(x + 1, y, x + 9, y + 11.5); ctx.stroke();
  ctx.fillStyle = '#fffbe0'; for (let i = 0; i < 5; i++) { const on = Math.sin(t * 3 + i * 2.4); if (on < 0.4) continue; const a = i * 1.9 + 0.5, px = x + Math.cos(a) * 9, py = y + Math.sin(a) * 9, q = on * 4.5; ctx.beginPath(); ctx.moveTo(px, py - q); ctx.lineTo(px + q * 0.25, py); ctx.lineTo(px, py + q); ctx.lineTo(px - q * 0.25, py); ctx.closePath(); ctx.fill(); }
  // the sign on the tower
  rr(ctx, x - 45, base - h, 90, 34, 5); fillStroke(ctx, down ? '#3a2608' : '#0a0f2c', 3, down ? GOLD : '#6a78b0');
  ctx.font = `900 27px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = down ? GOLD_HI : '#8f9cd0'; ctx.fillText(down ? '2027' : '2026', x, base - h + 18);
  return down;
}

/** The hype-man: a pigeon who was put in charge of the party and has let it go to his head. */
function host(ctx, x, y, env) {
  const t = env.t, hy = env.hype, sad = env.groan > 0.3, bob = Math.abs(Math.sin(t * (4 + hy * 6))) * (2 + hy * 11) * (1 - env.groan), yy = y - bob;
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#f39c2d'; ctx.lineWidth = 4.5; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(x + s * 8, yy - 6); ctx.lineTo(x + s * 10, y + 3); } ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 18, yy - 30); ctx.lineTo(x - 42, yy - 10); ctx.lineTo(x - 14, yy - 10); ctx.closePath(); fillStroke(ctx, '#7c84a3', 3);   // tail
  ctx.beginPath(); ctx.ellipse(x, yy - 29, 24, 27, 0.12, 0, 7); fillStroke(ctx, '#a3abc6', 3);
  ctx.save(); ctx.clip(); ctx.translate(x, yy - 30); ctx.rotate(-0.5); ctx.fillStyle = GOLD; ctx.fillRect(-40, -8, 80, 15); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.strokeRect(-40, -8, 80, 15); ctx.fillStyle = OUT; ctx.font = `900 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('2027', 1, 0.5); ctx.restore();   // his sash
  const wing = hy > 0.4 && !sad ? -1.1 - Math.sin(t * 13) * 0.35 : 0.5; ctx.save(); ctx.translate(x - 17, yy - 38); ctx.rotate(wing); ctx.beginPath(); ctx.ellipse(-9, 4, 15, 7.5, 0.2, 0, 7); fillStroke(ctx, '#8d95b2', 3); ctx.restore();
  const hx = x + 9, hyy = yy - 62; circ(ctx, hx, hyy, 15); fillStroke(ctx, '#b5bcd4', 3);
  // the party blower: rolled up at rest, it shoots out with the crowd, and just hangs there after a miss
  const mx = hx + 24, my = hyy + 4, out = sad ? 0.5 : Math.max(0, Math.min(1, hy * 1.5 - 0.3)) * (0.55 + 0.45 * Math.sin(t * 11));
  ctx.beginPath(); ctx.moveTo(mx - 2, my); if (sad) ctx.quadraticCurveTo(mx + 14, my, mx + 13, my + 22); else ctx.lineTo(mx + 6 + out * 34, my); ctx.strokeStyle = OUT; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = SILVER; ctx.lineWidth = 4.5; ctx.stroke();
  if (!sad) { circ(ctx, mx + 8 + out * 34, my - 3, 5 - out * 2); fillStroke(ctx, GOLD, 2); }
  ctx.beginPath(); ctx.moveTo(hx + 11, hyy - 3); ctx.lineTo(hx + 26, hyy + 4); ctx.lineTo(hx + 11, hyy + 9); ctx.closePath(); fillStroke(ctx, '#f39c2d', 2.5);
  circ(ctx, hx + 5, hyy - 3, 4.6); fillStroke(ctx, '#fff', 2); ctx.fillStyle = OUT; circ(ctx, hx + 6.4, hyy - 2.6, 2); ctx.fill();
  ctx.save(); ctx.translate(hx - 2, hyy - 12); ctx.rotate(-0.14); topHat(ctx, 1.25); ctx.restore();
}

/** Called by the rooftop map (content/maps.js) in place of its usual drawing. `kit` = that file's shared helpers. */
export function drawBallDropRooftop(map, ctx, L, env, kit) {
  const { w, h, groundY: gy } = L, t = env.t, heat = env.heat || 0, base = gy - 60, th = towerH(gy), tx = towerX(L, env);
  let a = 1; try { a = Math.abs(ctx.getTransform().a) || 1; } catch { /* old browser */ }
  const res = Math.min(1.25, Math.max(0.3, Math.round(a * 4) / 4));
  let c = kit.cached(map, L, () => build(L, res, kit, tx)); if (c.res !== res || c.tx !== tx) { map._c = null; c = kit.cached(map, L, () => build(L, res, kit, tx)); }
  kit.blit(ctx, c.back);
  fireworks(ctx, w, Math.max(30, gy - 560), gy - 300, t, 4, { heat });
  // two strings of warm bulbs across the roof
  for (const [y, sag, ph] of [[gy - 330, 46, 0], [gy - 292, 30, 9]]) {
    const f = (x) => y + Math.sin((x / w) * 6.283 + ph) * 8 + Math.abs(Math.sin((x / w) * 6.283)) * sag; ctx.strokeStyle = '#060a22'; ctx.lineWidth = 1.8; ctx.beginPath(); for (let x = 0; x <= w; x += 16) ctx.lineTo(x, f(x)); ctx.stroke();
    for (let x = 20, i = 0; x < w; x += 40, i++) { const on = 0.7 + 0.3 * Math.sin(t * (1.4 + env.hype * 2) + i * 2.1); ctx.fillStyle = i % 3 ? '#ffe2a0' : '#dfe8ff'; ctx.globalAlpha = 0.18 * on; circ(ctx, x, f(x) + 4, 12); ctx.fill(); ctx.globalAlpha = on; circ(ctx, x, f(x) + 4, 4); ctx.fill(); } ctx.globalAlpha = 1;
  }
  ballDrop(ctx, tx, base, th, t + 3);   // after the bulbs, so they never cross the sign
  confetti(ctx, w, gy, t, 26, { heat, alpha: 0.6 });
  for (const f of c.fans) kit.fan(ctx, f, env);
  kit.blit(ctx, c.front);
  ctx.fillStyle = grad(ctx, gy - 26, h, [[0, '#465089'], [0.35, '#363f73'], [1, '#222a55']]); ctx.fillRect(0, gy - 20, w, h - gy + 20); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, gy - 20, w, 4);
  // confetti that has already landed
  for (let k = 0; k < 4; k++) { ctx.fillStyle = [GOLD, SILVER, GOLD_LO, '#8fa2e8'][k]; ctx.globalAlpha = 0.5; ctx.beginPath(); for (let i = k; i < 44; i += 4) { const x = ((i * 0.618) % 1) * w, u = (i * 0.414) % 1, y = gy + 2 + u * u * (h - gy), s = 2 + u * 3.5; ctx.moveTo(x - s, y); ctx.lineTo(x + s * 0.4, y - s * 0.5); ctx.lineTo(x + s, y); ctx.lineTo(x - s * 0.4, y + s * 0.5); ctx.closePath(); } ctx.fill(); } ctx.globalAlpha = 1;
  host(ctx, w * 0.385, gy - 6, env);
}
/** Court paint for the projected lines (render.js drawCourt): a gold key on midnight blue. */
export const BALLDROP_COURT = { key: 'rgba(214,150,42,.72)', wash: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.95)', shadow: 'rgba(6,10,40,.45)', circle: 'rgba(214,150,42,.8)', logo: 'HEAT CHECK!', logoSub: '2027', logoColor: '#fff6d8' };
