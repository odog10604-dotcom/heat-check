// Christmas decorations as small canvas helpers: garlands, bulbs, wreaths, trees, snow, and the Santa hats.
// Pure drawing: no state, no randomness at draw time (positions come from indexes and `t`), so they can be baked or live.
import { OUT, circ, fillStroke } from '../engine/draw.js';

export const RED = '#d8283c', PINE = '#1f6b46', PINE_HI = '#3f9a63', PINE_LO = '#12442f', GOLD = '#ffd23f', SNOW = '#f7fbff', SNOW_SH = '#c9d9ee';
const BULBS = ['#ffe9b0', '#ff5a5a', '#ffe9b0', '#4fdc8a', '#ffe9b0', '#ffd23f'];
let still = false;   // "Reduce motion": snow hangs back and slows right down, nothing falls in front of the court
try { const mq = window.matchMedia('(prefers-reduced-motion: reduce)'); still = mq.matches; mq.addEventListener && mq.addEventListener('change', (e) => { still = e.matches; }); } catch { /* old browser */ }

/** A string of lights along f(x) -> y. `t` = null draws them steady (for baking). */
export function bulbs(ctx, x0, x1, step, f, t = null, r = 4, wire = null) {
  if (wire) { ctx.strokeStyle = wire; ctx.lineWidth = 1.8; ctx.beginPath(); for (let x = x0; x <= x1; x += 12) x === x0 ? ctx.moveTo(x, f(x)) : ctx.lineTo(x, f(x)); ctx.lineTo(x1, f(x1)); ctx.stroke(); }
  for (let x = x0 + step / 2, i = 0; x < x1; x += step, i++) {
    const on = t == null ? 0.85 : 0.72 + 0.28 * Math.sin(t * 1.8 + i * 2.1), y = f(x) + r * 0.8, a = ctx.globalAlpha;
    ctx.fillStyle = BULBS[i % BULBS.length];
    ctx.globalAlpha = a * 0.22 * on; circ(ctx, x, y, r * 2.8); ctx.fill();
    ctx.globalAlpha = a * on; circ(ctx, x, y, r); ctx.fill(); ctx.globalAlpha = a;
  }
}

/** An evergreen garland from (x0,y0) to (x1,y1), hanging by `sag`, with lights and a red bow at each end. */
export function garland(ctx, x0, y0, x1, y1, sag, { w = 9, t = null, bow = true, lights = 26 } = {}) {
  const f = (x) => { const u = (x - x0) / (x1 - x0); return y0 + (y1 - y0) * u + sag * 4 * u * (1 - u); };
  const run = () => { ctx.beginPath(); for (let i = 0; i <= 16; i++) { const x = x0 + ((x1 - x0) * i) / 16; i ? ctx.lineTo(x, f(x)) : ctx.moveTo(x, f(x)); } };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  run(); ctx.strokeStyle = PINE_LO; ctx.lineWidth = w; ctx.stroke();
  const n = Math.max(4, Math.round(Math.abs(x1 - x0) / 7));
  for (const [col, dy, len] of [[PINE, 0, 0.95], [PINE_HI, -1, 0.6]]) {     // needles
    ctx.strokeStyle = col; ctx.lineWidth = w * 0.3; ctx.beginPath();
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = f(x) + dy, s = i % 2 ? 1 : -1; ctx.moveTo(x - w * 0.35, y); ctx.lineTo(x + w * 0.3, y + s * w * len); }
    ctx.stroke();
  }
  if (lights) bulbs(ctx, x0, x1, lights, f, t, w * 0.32);
  if (bow) ribbon(ctx, x0, y0, w * 0.9);
}

/** A red ribbon bow. */
export function ribbon(ctx, x, y, s, col = RED) {
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s * 0.8, y + s * 1.7); ctx.lineTo(x - s * 0.15, y + s * 1.4); ctx.lineTo(x + s * 0.15, y + s * 1.4); ctx.lineTo(x + s * 0.8, y + s * 1.7); ctx.closePath(); fillStroke(ctx, '#a81a2d', s * 0.18);
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + d * s * 0.9, y - s * 1.1, x + d * s * 1.35, y - s * 0.3); ctx.quadraticCurveTo(x + d * s * 1.2, y + s * 0.6, x, y); fillStroke(ctx, col, s * 0.18); }
  circ(ctx, x, y, s * 0.32); fillStroke(ctx, col, s * 0.18);
}

export function wreath(ctx, x, y, r, t = null) {
  ctx.strokeStyle = PINE_LO; ctx.lineWidth = r * 0.55; circ(ctx, x, y, r); ctx.stroke();
  for (const [col, k] of [[PINE, 0.3], [PINE_HI, 0.17]]) {
    ctx.strokeStyle = col; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283, b = a + 0.22, s = i % 2 ? 1 + k : 1 - k; ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(b) * r * s, y + Math.sin(b) * r * s); }
    ctx.stroke();
  }
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + 0.4, on = t == null ? 1 : 0.7 + 0.3 * Math.sin(t * 2 + i * 2); ctx.globalAlpha *= on; ctx.fillStyle = i % 2 ? GOLD : '#ff5a5a'; circ(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.12); ctx.fill(); ctx.globalAlpha /= on; }
  ribbon(ctx, x, y + r * 0.98, r * 0.42);
}

/** A Christmas tree standing on (x, y), `h` tall. The lights are separate so they can twinkle over a baked tree. */
export function tree(ctx, x, y, h, snowy = true) {
  const w = h * 0.34;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y, w * 0.8, h * 0.035, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a3a26'; ctx.fillRect(x - h * 0.035, y - h * 0.14, h * 0.07, h * 0.14);
  ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const top = y - h + i * h * 0.17, bot = y - h * 0.62 + i * h * 0.175, ww = w * (0.46 + i * 0.18);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + ww * 0.35, bot - h * 0.12, x + ww, bot);
    for (let k = 0; k < 6; k++) { const a = x + ww - (ww * 2 * (k + 0.5)) / 6, b = x + ww - (ww * 2 * (k + 1)) / 6; ctx.quadraticCurveTo(a, bot + h * 0.035, b, bot); }
    ctx.quadraticCurveTo(x - ww * 0.35, bot - h * 0.12, x, top); ctx.closePath();
    fillStroke(ctx, i % 2 ? '#1c6041' : PINE, Math.max(1.5, h * 0.012), PINE_LO);
    if (snowy) { ctx.beginPath(); ctx.moveTo(x - ww * 0.95, bot - h * 0.012); ctx.quadraticCurveTo(x - ww * 0.3, bot - h * 0.1, x - ww * 0.12, bot - h * 0.2); ctx.quadraticCurveTo(x - ww * 0.35, bot - h * 0.03, x - ww * 0.95, bot - h * 0.012); ctx.fillStyle = 'rgba(247,251,255,.85)'; ctx.fill(); }
  }
}
export function treeLights(ctx, x, y, h, t, heat = 0) {
  const w = h * 0.34, n = 26;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, ww = w * (0.12 + 0.76 * u), px = x + Math.sin(i * 2.4) * ww, py = y - h * 0.93 + u * h * 0.8, on = 0.55 + 0.45 * Math.sin(t * (1.6 + heat * 1.6) + i * 1.9);
    ctx.fillStyle = BULBS[i % BULBS.length]; ctx.globalAlpha = 0.25 * on; circ(ctx, px, py, h * 0.034); ctx.fill(); ctx.globalAlpha = 0.6 + 0.4 * on; circ(ctx, px, py, h * 0.013); ctx.fill();
  }
  ctx.globalAlpha = 0.28 + 0.1 * Math.sin(t * 2); ctx.fillStyle = '#ffe9a0'; circ(ctx, x, y - h * 1.02, h * 0.1); ctx.fill(); ctx.globalAlpha = 1;
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = h * (i % 2 ? 0.026 : 0.06), a = (i / 10) * 6.283 - 1.571; ctx.lineTo(x + Math.cos(a) * r, y - h * 1.02 + Math.sin(a) * r); } ctx.closePath(); fillStroke(ctx, GOLD, h * 0.01, '#a8740c');
}

/** A cap of settled snow along the top of something: from x to x+w, sitting on y. */
export function snowCap(ctx, x, y, w, d = 7) {
  const n = Math.max(2, Math.round(w / 26)), sw = w / n;
  ctx.beginPath(); ctx.moveTo(x - 2, y + d * 0.35); ctx.quadraticCurveTo(x - 3, y - d, x + sw * 0.5, y - d);
  for (let i = 0; i < n; i++) ctx.quadraticCurveTo(x + (i + 0.5) * sw, y - d * (i % 2 ? 0.75 : 1.15), x + (i + 1) * sw - (i === n - 1 ? sw * 0.4 : 0), y - d * 0.9);
  ctx.quadraticCurveTo(x + w + 3, y - d, x + w + 2, y + d * 0.35);
  for (let i = n; i > 0; i--) ctx.quadraticCurveTo(x + (i - 0.5) * sw, y + d * (i % 3 ? 0.9 : 1.5), x + (i - 1) * sw, y + d * 0.3);
  ctx.closePath(); ctx.fillStyle = SNOW; ctx.fill();
}

/** Falling snow over w x h. A pure function of `t`. `n` flakes; the hotter you are, the less of it survives. */
export function snowfall(ctx, w, h, t, n, { heat = 0, size = 1, alpha = 0.8, front = false } = {}) {
  if (front && still) return;
  if (still) t *= 0.15;
  n = Math.round(n * (1 - heat * 0.2));
  ctx.save(); ctx.fillStyle = heat >= 3 ? '#ffe3c2' : '#ffffff'; ctx.globalAlpha *= alpha; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i * 0.61803) % 1, b = (i * 0.75488) % 1, r = (1 + 2.2 * ((i * 0.3819) % 1)) * size, v = 22 + r * 13;
    const y = ((b * (h + 20) + t * v) % (h + 20)) - 10, x = (((a * w + Math.sin(t * 0.7 + i) * 14 + t * 7) % w) + w) % w;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.283);
  }
  ctx.fill(); ctx.restore();
}

/** A small Santa hat for anyone who isn't a playable character: fans, pigeons, the snowman, the sun. (x, y) = brim centre. */
export function miniHat(ctx, x, y, s, dir = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * dir, s); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-7, -15, 3, -16); ctx.quadraticCurveTo(13, -14, 14, -4); ctx.quadraticCurveTo(8, -9, 9, 0); ctx.closePath(); fillStroke(ctx, RED, 2);
  ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.strokeStyle = OUT; ctx.lineWidth = 7.5; ctx.stroke(); ctx.strokeStyle = SNOW; ctx.lineWidth = 4.5; ctx.stroke();
  circ(ctx, 14, -3, 3.6); fillStroke(ctx, SNOW, 1.8); ctx.restore();
}

/** Candy-cane stripes along a straight or bent path (hoop pole, rack legs): the caller builds the path. */
export function candy(ctx, path, w) {
  ctx.lineCap = 'butt'; path(); ctx.strokeStyle = OUT; ctx.lineWidth = w + 6; ctx.lineCap = 'round'; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = w; ctx.stroke();
  ctx.lineCap = 'butt'; ctx.setLineDash([w * 0.95, w * 1.15]); ctx.strokeStyle = RED; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round';
}

// ------------------------------------------------------------------ the playable characters' Santa hats
// Drawn inside the head's own space (characters.js), so a hat tilts, nods, squashes and jumps with the head. The tail and
// pom-pom have their own weight: they swing with the hair's wind (`flow`) and float up on a jump (`lift`).
// The tail always falls away from the hoop, so it stays clear of the ball at the set point.
//   x, y, w, h  brim centre, half-width and height in head units · tilt radians · tail how far it hangs · drop how low
const HATS = {
  // Worn over the helmet, where the plume goes, and with exactly as much dignity: tall, swept back, a gold holly crest.
  knight: { x: -0.04, y: -0.78, w: 0.84, h: 1.12, tilt: -0.13, tail: 1.75, drop: 0.28, col: RED, dark: '#a81a2d', crest: true, backTilt: 0 },
  // A size too small, a bit crooked, perched on top of the headset. The price tag is still on it.
  tech: { x: 0.04, y: -0.9, w: 0.68, h: 0.86, tilt: 0.2, tail: 1.05, drop: 0.36, col: '#e0343f', dark: '#ab2030', tag: true, backTilt: 0.16 },
  // Pushed way back and left to do whatever it wants.
  himmy: { x: -0.12, y: -0.74, w: 0.98, h: 0.98, tilt: -0.24, tail: 1.95, drop: -0.28, col: '#d9434b', dark: '#a92c3a', soft: 1.7, backTilt: -0.05, backW: 1.24 },
  // Small, immaculate, dead centre between the ears. Nobody has mentioned it to him.
  darkhorse: { x: -0.1, y: -0.94, w: 0.47, h: 0.86, tilt: -0.04, tail: 1.45, drop: 0.42, col: '#a5101f', dark: '#6d0815', bell: true, backTilt: 0 },
};
export function santaHat(ctx, id, rx, ry, o) {
  const H = HATS[id] || HATS.tech, w = rx * H.w * (o.back ? H.backW || 1 : 1), h = ry * H.h, soft = H.soft || 1, t = o.t, band = ry * 0.27;
  const swing = (Math.sin(t * 2.1) * 2.2 + Math.sin(t * 3.7) * 0.8) * soft, wind = Math.max(-0.6, Math.min(2, o.flow));
  const px = -w * H.tail - wind * 5 * soft, py = -h * H.drop - o.lift * h * 0.6 + swing * 0.7 - Math.max(0, wind) * 3;
  ctx.save(); ctx.translate((o.back ? 0 : rx * H.x), ry * H.y); ctx.rotate(o.back ? H.backTilt : H.tilt); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // the felt: up from the brim, over the fold, down the tail and back underneath
  ctx.beginPath(); ctx.moveTo(w * 0.94, 0); ctx.quadraticCurveTo(w * 0.86, -h * 0.86, w * 0.02, -h);
  ctx.bezierCurveTo(-w * 0.7, -h * 1.08, px * 0.92, Math.min(py, -h * 0.4) - h * 0.32, px, py);
  ctx.bezierCurveTo(px * 0.86, py - h * 0.1, -w * 0.9, -h * 0.62, -w * 0.94, 0); ctx.closePath();
  fillStroke(ctx, H.col, 3);
  ctx.save(); ctx.clip();                                              // shade under the fold, a soft light on the crown
  ctx.strokeStyle = H.dark; ctx.lineWidth = h * 0.3; ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.moveTo(-w * 0.95, h * 0.05); ctx.quadraticCurveTo(-w * 0.85, -h * 0.55, px * 0.9, py + h * 0.04); ctx.stroke();
  ctx.globalAlpha = 0.28; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(w * 0.68, -h * 0.34); ctx.quadraticCurveTo(w * 0.52, -h * 0.78, w * 0.08, -h * 0.86); ctx.stroke();
  ctx.restore();
  // the fur brim wraps round the head: it dips a little in the middle
  const dip = ry * (o.back ? 0.1 : 0.13), brim = () => { ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(0, dip * 2, w, 0); };
  brim(); ctx.strokeStyle = OUT; ctx.lineWidth = band + 6; ctx.stroke(); ctx.strokeStyle = SNOW_SH; ctx.lineWidth = band; ctx.stroke();
  ctx.save(); ctx.translate(0, -band * 0.13); brim(); ctx.strokeStyle = SNOW; ctx.lineWidth = band * 0.72; ctx.stroke(); ctx.restore();
  // the pom-pom (Dark Horse: a gold bell)
  if (H.bell) { circ(ctx, px, py + 3, ry * 0.21); fillStroke(ctx, GOLD, 2.6); ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - 4, py + 5); ctx.lineTo(px + 4, py + 5); ctx.stroke(); }
  else { circ(ctx, px, py + 2, ry * 0.25); fillStroke(ctx, SNOW, 2.8); ctx.fillStyle = SNOW_SH; circ(ctx, px + 2, py + 5, ry * 0.1); ctx.fill(); }
  if (H.crest && !o.back) {                                            // holly, pinned like a crest
    const cx = w * 0.42, cy = -band * 0.25;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * 6, cy - 2, 7, 3.8, s * -0.45, 0, 7); fillStroke(ctx, PINE, 1.8); }
    circ(ctx, cx - 2, cy, 2.6); fillStroke(ctx, '#ff4d4d', 1.4); circ(ctx, cx + 3, cy + 1, 2.6); fillStroke(ctx, GOLD, 1.4);
  }
  if (H.tag) {                                                         // the tag flutters on its string
    const a = 0.35 + Math.sin(t * 2.6) * 0.2; ctx.save(); ctx.translate(-w * 0.8, 4); ctx.rotate(a);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(5, 10); ctx.lineTo(5, 20); ctx.lineTo(-5, 20); ctx.lineTo(-5, 10); ctx.closePath(); fillStroke(ctx, '#ffe9a8', 1.8); ctx.restore();
  }
  ctx.restore();
}
