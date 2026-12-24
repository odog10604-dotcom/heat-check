// The Midnight Rooftop in December: a Christmas tournament on a snowy New York roof at night.
// Same map id, same layout as the summer rooftop in content/maps.js. The skyline, trees and decorations never move, so
// they are painted once into one offscreen image; per frame there is that image, the floor, lights, a few fans and snow.
import { rr, circ, fillStroke, OUT, FONT } from '../engine/draw.js';
import { mulberry32 } from '../core/rng.js';
import { garland, bulbs, wreath, tree, treeLights, snowCap, snowfall, miniHat, ribbon, SNOW, SNOW_SH } from './festive.js';

const grad = (ctx, y0, y1, stops) => { const g = ctx.createLinearGradient(0, y0, 0, y1); for (const [o, c] of stops) g.addColorStop(o, c); return g; };
const TREES = [[0.215, 205], [0.79, 235]];   // fraction of the width, height

/** A building: body, lit windows, snow on the roof. */
function block(ctx, r, x, w, top, base, body, win, lit, cw, ch) {
  ctx.fillStyle = body; ctx.fillRect(x, top, w, base - top + 2);
  for (let y = top + 14; y < base - 8; y += ch + 8) for (let xx = x + 8; xx < x + w - cw - 2; xx += cw + 7) { const v = r(); if (v > lit) continue; ctx.fillStyle = v < 0.03 ? '#ff8a7a' : v < 0.06 ? '#8af0b8' : win; ctx.globalAlpha = 0.45 + 0.55 * r(); ctx.fillRect(xx, y, cw, ch); }
  ctx.globalAlpha = 1; snowCap(ctx, x, top + 1, w, 4.5);
}
/** The tall stepped tower, lit red and green at the top for the season. */
function deco(ctx, r, x, base, h) {
  const body = '#26305f', win = '#ffd996';
  block(ctx, r, x - 46, 92, base - h * 0.62, base, body, win, 0.42, 6, 9);
  block(ctx, r, x - 32, 64, base - h * 0.8, base - h * 0.62, body, win, 0.42, 6, 9);
  for (const [ww, a, b, c] of [[42, 0.8, 0.87, '#e23a4b'], [28, 0.87, 0.93, '#f4f8ff'], [14, 0.93, 0.975, '#2fbf74']]) { ctx.fillStyle = c; ctx.fillRect(x - ww / 2, base - h * b, ww, h * (b - a) + 1); ctx.fillStyle = 'rgba(10,14,40,.35)'; for (let k = -ww / 2 + 5; k < ww / 2 - 2; k += 7) ctx.fillRect(x + k, base - h * b + 2, 2.5, h * (b - a) - 2); }
  const g = ctx.createRadialGradient(x, base - h * 0.88, 4, x, base - h * 0.88, 90); g.addColorStop(0, 'rgba(255,190,180,.35)'); g.addColorStop(1, 'rgba(255,190,180,0)'); ctx.fillStyle = g; ctx.fillRect(x - 90, base - h * 0.88 - 90, 180, 180);
  ctx.strokeStyle = '#dfe7ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, base - h * 0.975); ctx.lineTo(x, base - h * 1.1); ctx.stroke();
}
/** The one with the shining crown. */
function crown(ctx, r, x, base, h) {
  block(ctx, r, x - 34, 68, base - h * 0.72, base, '#2b356b', '#ffe0a8', 0.4, 6, 9);
  for (let i = 0; i < 4; i++) { const w = 30 - i * 7, y = base - h * (0.72 + i * 0.055); ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w, y - h * 0.12, x, y - h * 0.13); ctx.quadraticCurveTo(x + w, y - h * 0.12, x + w, y); ctx.closePath(); fillStroke(ctx, i % 2 ? '#aebbe6' : '#8b9ad0', 2, '#ffe9b8'); }
  ctx.strokeStyle = '#e8eeff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, base - h * 0.98); ctx.lineTo(x, base - h * 1.14); ctx.stroke();
}

function scenery(ctx, L) {
  const { w, groundY: gy } = L, base = gy - 60, r = mulberry32(1225);
  ctx.fillStyle = grad(ctx, 0, base, [[0, '#070d2a'], [0.45, '#14235a'], [0.8, '#3d4687'], [1, '#c9788a']]); ctx.fillRect(0, 0, w, base + 4);
  ctx.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.25 + 0.6 * r(); circ(ctx, r() * w, r() * Math.max(60, gy - 330), 0.6 + r() * 1.3); ctx.fill(); } ctx.globalAlpha = 1;
  // far skyline, hazy, then the landmarks, then the nearer blocks
  for (let x = -20; x < w + 40;) { const bw = 46 + r() * 54; block(ctx, r, x, bw, base - 120 - r() * 190, base, '#2c3670', '#e9c48a', 0.3, 5, 7); x += bw + 3; }
  ctx.fillStyle = grad(ctx, base - 330, base, [[0, 'rgba(90,100,170,0)'], [1, 'rgba(214,140,150,.3)']]); ctx.fillRect(0, base - 330, w, 330);
  deco(ctx, r, w * 0.36, base, Math.min(400, gy * 0.62)); crown(ctx, r, w * 0.655, base, Math.min(290, gy * 0.42));
  for (let x = -30; x < w + 40;) { const bw = 70 + r() * 70; block(ctx, r, x, bw, base - 56 - r() * 105, base, '#141b42', '#ffd48a', 0.42, 9, 12); x += bw + 8 + r() * 24; }
  // water tower, with a wreath
  const tx = w * 0.5, ty = base - 196; ctx.strokeStyle = '#0c1130'; ctx.lineWidth = 5; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(tx + s * 24, ty + 56); ctx.lineTo(tx + s * 30, base); } ctx.moveTo(tx - 27, ty + 90); ctx.lineTo(tx + 28, ty + 130); ctx.moveTo(tx + 27, ty + 90); ctx.lineTo(tx - 28, ty + 130); ctx.stroke();
  rr(ctx, tx - 34, ty, 68, 60, 5); fillStroke(ctx, '#6d4a3a', 4, '#0c1130'); ctx.strokeStyle = 'rgba(12,17,48,.4)'; ctx.lineWidth = 2; ctx.beginPath(); for (let k = -22; k < 30; k += 11) { ctx.moveTo(tx + k, ty + 2); ctx.lineTo(tx + k, ty + 58); } ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx - 41, ty + 3); ctx.lineTo(tx, ty - 28); ctx.lineTo(tx + 41, ty + 3); ctx.closePath(); fillStroke(ctx, SNOW, 4, '#0c1130'); wreath(ctx, tx, ty + 27, 13);
  // the parapet: brick, snow on top, garland swags. The fans stand behind it, so it is drawn again over them (front)
}
function parapet(ctx, L) {
  const { w, groundY: gy } = L;
  ctx.fillStyle = '#7b3b40'; ctx.fillRect(0, gy - 62, w, 40);
  ctx.strokeStyle = 'rgba(30,10,24,.35)'; ctx.lineWidth = 1.6; ctx.beginPath();
  for (let k = 0; k < 4; k++) { const y = gy - 52 + k * 9; ctx.moveTo(0, y); ctx.lineTo(w, y); for (let x = k % 2 ? 0 : 14; x < w; x += 28) { ctx.moveTo(x, y); ctx.lineTo(x, y - 9); } } ctx.stroke();
  ctx.fillStyle = '#a7adc9'; ctx.fillRect(0, gy - 69, w, 9); snowCap(ctx, -10, gy - 67, w + 20, 8);
  for (let x = -20; x < w; x += 118) garland(ctx, x, gy - 57, x + 118, gy - 57, 17, { w: 9, lights: 0 });
}

function build(L, res, kit) {
  const { w, groundY: gy } = L;
  const back = kit.bake(0, 0, w, gy + 2, res, (g) => scenery(g, L));
  const front = kit.bake(0, gy - 300, w, 330, res, (g) => {
    parapet(g, L);
    for (const [f, h] of TREES) { tree(g, w * f, gy - 12, h); for (const [dx, bw, bh, c, rb] of [[-44, 30, 24, '#e23a4b', '#ffd23f'], [-14, 24, 17, '#f4f8ff', '#d8283c'], [22, 34, 28, '#2f8f5c', '#fff']]) { const x = w * f + dx * 1.1, y = gy - 8; rr(g, x, y - bh, bw, bh, 3); fillStroke(g, c, 2.5); g.fillStyle = rb; g.fillRect(x + bw / 2 - 2.5, y - bh + 1, 5, bh - 2); ribbon(g, x + bw / 2, y - bh, 5, rb); } }
  });
  const fans = kit.makeFans(33, [{ y: gy - 74, x0: 30, x1: w - 20, step: 46, skip: 0.22 }]);
  return { back, front, fans, res };
}

/** Santa's sleigh, tiny, crossing the moonlight every half minute or so. Easy to miss. That's the point. */
function sleigh(ctx, w, t, y0) {
  const u = (t % 34) / 11; if (u > 1) return;
  const x = -120 + u * (w + 240), y = y0 - Math.sin(u * 3.14) * 46; ctx.save(); ctx.translate(x, y); ctx.rotate(-0.13 * Math.cos(u * 3.14)); ctx.fillStyle = ctx.strokeStyle = '#050a20'; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) { const dx = 26 + i * 22, g = Math.sin(t * 11 + i * 1.5) * 3; ctx.beginPath(); ctx.ellipse(dx, -6, 7, 3.4, -0.1, 0, 7); ctx.fill(); circ(ctx, dx + 9, -12, 2.8); ctx.fill(); ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(dx - 5, -4); ctx.lineTo(dx - 7 - g, 3); ctx.moveTo(dx + 4, -4); ctx.lineTo(dx + 7 + g, 3); ctx.moveTo(dx + 8, -14); ctx.lineTo(dx + 5, -20); ctx.moveTo(dx + 7, -17); ctx.lineTo(dx + 10, -20); ctx.stroke(); }
  ctx.fillStyle = '#ff4d4d'; circ(ctx, 102.5, -11, 2.1); ctx.fill(); ctx.globalAlpha = 0.35; circ(ctx, 102.5, -11, 5); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = '#050a20';
  ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(10, -7); ctx.lineTo(94, -8); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-18, -12); ctx.quadraticCurveTo(-16, 1, -2, 0); ctx.lineTo(10, 0); ctx.lineTo(13, -9); ctx.lineTo(0, -8); ctx.lineTo(-6, -14); ctx.closePath(); ctx.fill(); circ(ctx, -1, -13, 5); ctx.fill(); circ(ctx, -11, -14, 7); ctx.fill();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-17, 4); ctx.lineTo(14, 4); ctx.stroke(); ctx.restore();
}

/** The hype-man: a snowman. He is thrilled when you heat up, right until he works out what that means for him. */
function snowman(ctx, x, y, env) {
  const t = env.t, hot = env.heat >= 3, melt = hot ? 0.2 + 0.05 * Math.sin(t * 3) : 0, bob = Math.abs(Math.sin(t * (3 + env.hype * 6))) * env.hype * 9 * (1 - env.groan), up = env.hype > 0.4 && env.groan < 0.3;
  if (hot) { ctx.fillStyle = 'rgba(190,225,250,.8)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 40, 7, 0, 0, 7); ctx.fill(); }
  ctx.save(); ctx.translate(x, y - bob); ctx.scale(1 + melt * 0.7, 1 - melt);
  ctx.strokeStyle = '#5a3a26'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; const a = up ? -66 - Math.sin(t * 13) * 5 : -36; ctx.beginPath(); ctx.moveTo(-15, -40); ctx.lineTo(-33, a); ctx.moveTo(15, -40); ctx.lineTo(33, a); ctx.stroke();
  circ(ctx, 0, -17, 20); fillStroke(ctx, SNOW, 3); circ(ctx, 0, -43, 15); fillStroke(ctx, SNOW, 3); circ(ctx, 0, -65, 12.5); fillStroke(ctx, SNOW, 3);
  ctx.fillStyle = SNOW_SH; ctx.beginPath(); ctx.ellipse(-3, -8, 12, 5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-9, -54); ctx.quadraticCurveTo(0, -50, 9, -54); ctx.stroke(); ctx.beginPath(); ctx.moveTo(7, -52); ctx.lineTo(11, -36); ctx.stroke(); ctx.strokeStyle = '#2f8f5c'; ctx.lineWidth = 5; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-9, -54); ctx.quadraticCurveTo(0, -50, 9, -54); ctx.stroke();
  ctx.fillStyle = OUT; circ(ctx, -4, -68, 1.8); ctx.fill(); circ(ctx, 5, -68, 1.8); ctx.fill(); circ(ctx, 0, -40, 1.8); ctx.fill(); circ(ctx, 0, -33, 1.8); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -66); ctx.lineTo(13, -63); ctx.lineTo(0, -61); ctx.closePath(); fillStroke(ctx, '#ff8a2a', 1.6);
  if (hot || env.groan > 0.3) { circ(ctx, 0, -57.5, 2.2); ctx.fillStyle = OUT; ctx.fill(); }
  miniHat(ctx, 0, -75, 1.05); ctx.restore();
}

/** Called by the rooftop map (content/maps.js) in place of its usual drawing. `kit` = that file's shared helpers. */
export function drawWinterRooftop(map, ctx, L, env, kit) {
  const { w, h, groundY: gy } = L, t = env.t, heat = env.heat || 0;
  let a = 1; try { a = Math.abs(ctx.getTransform().a) || 1; } catch { /* old browser */ }
  const res = Math.min(1.25, Math.max(0.3, Math.round(a * 4) / 4));
  let c = kit.cached(map, L, () => build(L, res, kit)); if (c.res !== res) { map._c = null; c = kit.cached(map, L, () => build(L, res, kit)); }
  kit.blit(ctx, c.back);
  const mx = w * 0.915, my = Math.max(64, gy - 530), g = ctx.createRadialGradient(mx, my, 20, mx, my, 110);
  g.addColorStop(0, 'rgba(255,246,214,.4)'); g.addColorStop(1, 'rgba(255,246,214,0)'); ctx.fillStyle = g; ctx.fillRect(mx - 110, my - 110, 220, 220); circ(ctx, mx, my, 34); ctx.fillStyle = '#fff6d8'; ctx.fill(); ctx.fillStyle = 'rgba(214,196,150,.45)'; circ(ctx, mx - 9, my - 7, 7); ctx.fill(); circ(ctx, mx + 11, my + 9, 5); ctx.fill();
  sleigh(ctx, w, t + 4, my + 30);
  snowfall(ctx, w, gy, t, 70, { heat, size: 0.75, alpha: 0.6 });
  // two strings of lights across the roof
  for (const [y, sag, ph] of [[gy - 340, 52, 0], [gy - 300, 34, 9]]) bulbs(ctx, 0, w, 40, (x) => y + Math.sin((x / w) * Math.PI * 2 + ph) * 8 + Math.abs(Math.sin((x / w) * Math.PI * 2)) * sag, t * (1 + env.hype * 2), 4.5, '#0a0f2c');
  for (const f of c.fans) kit.fan(ctx, f, env);
  kit.blit(ctx, c.front);
  for (let x = -20; x < w; x += 118) bulbs(ctx, x, x + 118, 24, (q) => { const u = (q - x) / 118; return gy - 58 + 68 * u * (1 - u); }, t * (1 + env.hype * 2), 2.8);
  for (const [f, hh] of TREES) treeLights(ctx, w * f, gy - 12, hh, t, heat);
  // the court: cleared, painted evergreen, a snowbank shovelled up against the wall
  ctx.fillStyle = grad(ctx, gy - 26, h, [[0, '#34705f'], [0.35, '#28594d'], [1, '#17352f']]); ctx.fillRect(0, gy - 20, w, h - gy + 20);
  snowCap(ctx, -10, gy - 18, w + 20, 9);
  ctx.fillStyle = 'rgba(240,248,255,.13)';
  for (let i = 0; i < 26; i++) { const x = ((i * 0.618) % 1) * w, u = (i * 0.414) % 1, y = gy + 6 + u * u * (h - gy); ctx.beginPath(); ctx.ellipse(x, y, 26 + u * 70, 3 + u * 9, 0, 0, 7); ctx.fill(); }
  snowman(ctx, w * 0.385, gy - 6, env);
}
/** Court paint for the projected lines (render.js drawCourt): candy red key, bright lines, gold lettering at centre court. */
export const WINTER_COURT = { key: 'rgba(196,34,54,.72)', wash: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.95)', shadow: 'rgba(6,24,20,.45)', circle: 'rgba(196,34,54,.8)', logo: 'HEAT CHECK!', logoSub: 'CHRISTMAS', logoColor: '#ffe29a' };
