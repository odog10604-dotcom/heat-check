// A seasonal edition's page side: its stylesheet, the words in index.html, and the flurry between screens.
import { NYE } from './season.js';
const $ = (s) => document.querySelector(s);

export function dressPage(copy) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL(`../../css/${copy.css}`, import.meta.url).href;   // works in the versioned build folder too
  document.head.appendChild(link);
  document.documentElement.classList.add(copy.cls);
  const logo = $('.logo'), tag = $('.tagline');
  if (tag) tag.textContent = copy.tagline;
  if (logo) { const e = document.createElement('em'); e.className = 'edition'; e.textContent = copy.edition; logo.appendChild(e); logo.setAttribute('aria-label', `Heat Check! ${copy.edition}`); }
}

const FOIL = ['#ffd23f', '#e9eefb', '#d9a02c', '#8fa2e8'];
/** A quick flurry across the screen when it changes: snow, or confetti at New Year. Decoration only: it takes no taps, delays nothing and removes itself. */
export function seasonSweep() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cls = NYE ? 'confetti-sweep' : 'snow-sweep', old = $('.' + cls); if (old) old.remove();
    const box = document.createElement('div'); box.className = cls; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 26; i++) {
      const f = document.createElement('i'), s = 5 + Math.random() * 13;
      f.style.cssText = NYE
        ? `left:${Math.random() * 100}%;width:${4 + s * 0.4}px;height:${5 + s * 0.6}px;background:${FOIL[i % 4]};animation-delay:${Math.random() * 0.22}s;animation-duration:${0.6 + Math.random() * 0.4}s`
        : `top:${Math.random() * 100}%;width:${s}px;height:${s}px;animation-delay:${Math.random() * 0.22}s;animation-duration:${0.5 + Math.random() * 0.35}s`;
      box.appendChild(f);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 1200);
  } catch { /* no flurry, no harm */ }
}
