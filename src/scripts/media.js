// Media page: hovering, focusing or tapping a title shows its poster as ANSI art.
// A poster is 54 x 39 characters, 2 bytes each (public/media/<film>.bin, made by
// scripts/letterboxd.py): a block glyph, then foreground << 4 | background.
// It loads when first needed. The old poster tears into the new one: rows of
// characters slip sideways and lock. A row with data-clear shows that picture as it is,
// with no ANSI art and no tear. Every title clicks the moment you land on it.
import { titleClick } from './sfx.js';

const C = 54, R = 39, N = C * R, CW = 4, CH = 8, W = C * CW, H = R * CH;
const TICK = 40, FRAMES = 7;
const SWEEP = 200;    // ms: titles entered closer together than this are a sweep
const SETTLE = 90;    // ms to rest on a title that ends a sweep
const phone = window.matchMedia('(max-width: 768px)');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const rnd = (n) => (Math.random() * n) | 0;

// the 16 VGA colours, as canvas pixels
const VGA = Uint32Array.from([0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa,
  0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff],
(c) => ((255 << 24) | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0);

// block glyphs as pixel masks: space, light, medium, dark, full, top, bottom, left, right
const GLYPH = [
  () => 0,
  (x, y) => (x + 2 * (y % 2)) % 4 === 0,
  (x, y) => (x + y) % 2 === 0,
  (x, y) => (x + 2 * (y % 2)) % 4 !== 0,
  () => 1,
  (x, y) => y < CH / 2,
  (x, y) => y >= CH / 2,
  (x) => x < CW / 2,
  (x) => x >= CW / 2,
].map((f) => Uint8Array.from({ length: CW * CH }, (_, i) => (f(i % CW, (i / CW) | 0) ? 1 : 0)));

const cache = new Map();
function load(art) {
  if (!cache.has(art)) {
    const p = fetch(`/media/${art}.bin`).then(async (r) => {
      if (!r.ok) throw new Error(`poster ${art}: ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    });
    p.catch(() => cache.delete(art));       // try again next time
    cache.set(art, p);
  }
  return cache.get(art);
}

// frame k of the tear from poster a to poster b
function tear(out, a, b, k) {
  const p = (k + 1) / FRAMES;
  for (let y = 0; y < R;) {
    const h = 1 + rnd(6), src = Math.random() < p * 1.3 ? b : a;
    const dx = Math.random() < 0.7 ? Math.round((Math.random() - 0.5) * 34 * (1 - p)) : 0;
    for (let j = y; j < Math.min(R, y + h); j++) for (let x = 0; x < C; x++) {
      const o = (j * C + x) * 2, i = (j * C + ((x - dx + C) % C)) * 2;
      out[o] = src[i];
      out[o + 1] = src[i + 1];
    }
    y += h;
  }
}

function initList(list) {
  const view = list.querySelector('.mv');
  if (!view) return;
  const home = view.parentNode;
  const canvas = view.querySelector('canvas');
  const clear = view.querySelector('img');
  const g = canvas.getContext('2d');
  const img = g.createImageData(W, H);
  const px = new Uint32Array(img.data.buffer);
  const buf = new Uint8Array(N * 2);
  const link = view.querySelector('.mv-link');
  const note = view.querySelector('.mv-date');
  const rows = [...list.querySelectorAll('.mi')];
  let cur = null, shown = null, timer = 0, run = 0, entered = -SWEEP;

  function paint(cells) {
    for (let i = 0; i < N; i++) {
      const m = GLYPH[cells[i * 2]], c = cells[i * 2 + 1], f = VGA[c >> 4], b = VGA[c & 15];
      let o = ((i / C) | 0) * CH * W + (i % C) * CW;
      for (let q = 0, y = 0; y < CH; y++, o += W - CW) for (let x = 0; x < CW; x++) px[o++] = m[q++] ? f : b;
    }
    g.putImageData(img, 0, 0);
  }

  async function swap(art, play) {
    const id = ++run;
    let next;
    try { next = await load(art); } catch { return; }
    if (id !== run) return;                  // already on another title
    clear.hidden = true;
    canvas.hidden = false;
    const from = shown ?? next;
    shown = next;
    if (!play || still.matches) { paint(next); return; }
    const t0 = performance.now();
    let last = -1;
    (function frame(now) {
      if (id !== run) return;
      const k = Math.max(0, Math.floor((now - t0) / TICK));
      if (k >= FRAMES) { paint(next); return; }
      if (k !== last) { last = k; tear(buf, from, next, k); paint(buf); }
      requestAnimationFrame(frame);
    })(t0);
  }

  async function swapClear(src) {
    const id = ++run;
    const pic = new Image();
    pic.src = src;
    try { await pic.decode(); } catch { return; }
    if (id !== run) return;
    clear.src = src;
    clear.hidden = false;
    canvas.hidden = true;
    shown = null;                            // the next poster doesn't tear out of an old one
  }

  function show(row, play = true) {
    if (row === cur) return;
    cur?.classList.remove('on');
    cur = row;
    row.classList.add('on');
    note.textContent = row.dataset.note;
    link.href = row.href;
    if (row.dataset.clear) swapClear(row.dataset.clear);
    else swap(row.dataset.art, play);
  }

  function close() {
    cur?.classList.remove('on');
    cur?.setAttribute('aria-expanded', 'false');
    cur = null;
    run++;
    home.append(view);
  }

  function open(row) {
    cur?.setAttribute('aria-expanded', 'false');
    row.setAttribute('aria-expanded', 'true');
    row.after(view);
    show(row);
  }

  rows.forEach((row) => {
    // every title clicks the moment you land on it. Its poster starts then too, except
    // while you run down the list: then only the one you stop on is shown
    row.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || phone.matches) return;
      clearTimeout(timer);
      const now = performance.now(), sweeping = now - entered < SWEEP;
      entered = now;
      if (row !== cur) titleClick();
      if (sweeping) timer = setTimeout(() => show(row), SETTLE);
      else show(row);
    });
    row.addEventListener('pointerleave', () => clearTimeout(timer));
    row.addEventListener('focus', () => { if (!phone.matches && row.matches(':focus-visible')) { if (row !== cur) titleClick(); show(row); } });
    // titles link to Letterboxd. On phones the first tap shows the poster, the next one follows the link
    row.addEventListener('click', (e) => {
      clearTimeout(timer);
      if (!phone.matches) show(row);
      else if (row !== cur) { e.preventDefault(); open(row); }
    });
  });

  const reset = () => { close(); if (!phone.matches) show(rows[0], false); };
  phone.addEventListener('change', reset);
  reset();
  // LESS hid the picked title: back to the first one
  return () => { if (cur && !cur.offsetParent) reset(); };
}

export function initMedia() {
  document.querySelectorAll('.media').forEach((list) => {
    const tidy = list.matches('[data-media]') ? initList(list) : null;
    const more = list.querySelector('.more');
    more?.addEventListener('click', () => {
      const top = more.getBoundingClientRect().top;
      const open = list.classList.toggle('open');
      more.textContent = open ? 'Less' : 'More';
      more.setAttribute('aria-expanded', open);
      if (open) return;
      tidy?.();
      // the list above the button got shorter: keep the button where it was on screen
      window.scrollBy({ top: more.getBoundingClientRect().top - top, behavior: 'instant' });
    });
  });
}
