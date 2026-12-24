// The Christmas Edition's page side: its stylesheet, the words in index.html, and the flurry between screens.
const $ = (s) => document.querySelector(s);

export function dressPage(copy) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('../../css/christmas.css', import.meta.url).href;   // works in the versioned build folder too
  document.head.appendChild(link);
  document.documentElement.classList.add('xmas');
  const logo = $('.logo'), tag = $('.tagline');
  if (tag) tag.textContent = copy.tagline;
  if (logo) { const e = document.createElement('em'); e.className = 'edition'; e.textContent = 'Christmas Edition'; logo.appendChild(e); logo.setAttribute('aria-label', 'Heat Check! Christmas Edition'); }
}

/** A quick flurry across the screen when it changes. Decoration only: it takes no taps, delays nothing and removes itself. */
export function snowSweep() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const old = $('.snow-sweep'); if (old) old.remove();
    const box = document.createElement('div'); box.className = 'snow-sweep'; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 26; i++) {
      const f = document.createElement('i'), s = 5 + Math.random() * 13;
      f.style.cssText = `top:${Math.random() * 100}%;width:${s}px;height:${s}px;animation-delay:${Math.random() * 0.22}s;animation-duration:${0.5 + Math.random() * 0.35}s`;
      box.appendChild(f);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 1200);
  } catch { /* no flurry, no harm */ }
}
