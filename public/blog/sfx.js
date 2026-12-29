// UI sounds, synthesised with Web Audio (no files to load).
//
//   glitchSound  "radio squelch": per glitch frame of an icon, 2-3 tiny bursts
//                of band-passed static that cut in and out, like a radio losing
//                the channel. Started on the same animation frame the glitch is
//                drawn; the tear direction sets the pitch of the static.
//   navSound     a fixed two-step tick when a nav link is hovered.
//   clickSound   a crisp glitch click for every link and button on the site.
//
// Everything runs through one compressor so the level stays even.
// Browsers only allow sound after the visitor's first click, tap or key
// press on the page, so hover sounds start after that.

let ctx = null;
let out = null;
let crush = null;
let noise = null;
let unlocked = false;

// the visitor's choice, kept across pages and visits
const KEY = 'rydr-sfx';
let muted = false;
try { muted = localStorage.getItem(KEY) === 'off'; } catch {}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.ratio.value = 4;
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(comp).connect(ctx.destination);

    // bit crusher: squashes every sound onto 8 levels, the "digital" grit
    crush = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.round(x * 4) / 4;
    }
    crush.curve = curve;
    const hp = ctx.createBiquadFilter();   // keep it light: no low rumble
    hp.type = 'highpass';
    hp.frequency.value = 220;
    crush.connect(hp).connect(out);

    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const ready = () => !muted && unlocked && audio();

// gain envelope: 2 ms attack, flat, then a fast fall to silence at t + dur
function env(t, dur, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
  g.gain.setValueAtTime(peak, t + dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

// square wave that jumps between the given pitches, like a corrupted signal
function steps(t, dur, freqs, peak, dest = crush) {
  const o = ctx.createOscillator();
  o.type = 'square';
  freqs.forEach((f, k) => o.frequency.setValueAtTime(f, t + (k * dur) / freqs.length));
  o.connect(env(t, dur, peak)).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.01);
}

// a burst of band-passed noise
function grit(t, dur, peak, freq, q = 1.5) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f).connect(env(t, dur, peak)).connect(crush);
  s.start(t, Math.random() * 0.1, dur + 0.01);
}

const pick = (a, b) => a + Math.random() * (b - a);

// a 9 ms burst of band-passed static with a 1 ms attack, straight to the output (no crusher)
function squelch(t, peak, freq) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.001);
  g.gain.setValueAtTime(peak, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.009);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.1, 0.03);
}

// g: glitch strength 0..1, holdMs: how long the frame stays up, dir: tear direction
export function glitchSound(g, holdMs, dir) {
  if (!ready()) return;
  const t = ctx.currentTime;
  // sideways tears sit in the middle, up/down higher, diagonals lower
  const lo = dir[0] && dir[1] ? 1200 : dir[1] ? 2200 : 1500;
  const n = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) squelch(t + i * 0.014, 0.09 + 0.09 * g, pick(lo, lo + 1500));
}

// media page: a mouse-button click on every title, a bright snap with a small hard body.
// Each one is tuned slightly differently and quick repeats are lighter, so running
// down the list sounds like a ratchet instead of one sample repeating.
let lastTitle = 0;
export function titleClick() {
  if (!ready()) return;
  const t = ctx.currentTime, v = t - lastTitle < 0.15 ? 0.6 : 1, r = pick(0.94, 1.06);
  lastTitle = t;
  snap(t, 0.24 * v, 3000 * r);
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(1500 * r, t);
  o.frequency.exponentialRampToValueAtTime(700, t + 0.014);
  o.connect(env(t, 0.014, 0.1 * v)).connect(out);
  o.start(t);
  o.stop(t + 0.024);
}

export function navSound() {
  if (!ready()) return;
  const t = ctx.currentTime;
  steps(t, 0.03, [1500, 900, 1250], 0.05);
  grit(t, 0.02, 0.07, 5200);
}

export function clickSound() {
  if (!ready()) return;
  const t = ctx.currentTime;
  grit(t, 0.008, 0.22, 3800, 0.8);                 // the click itself
  steps(t + 0.002, 0.04, [260, 150, 90], 0.08);    // body, dropping
  steps(t + 0.03, 0.012, [1900], 0.04);            // stutter: the signal tries to re-sync
  steps(t + 0.047, 0.01, [2400], 0.03);
  grit(t + 0.03, 0.025, 0.06, 6500);
}

// ---------- desk objects (about page): plastic cases picked up and put down ----------
// straight to the output, no crusher: these are objects, not interface
function burst(t, dur, peak, type, freq, q = 1) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f).connect(env(t, dur, peak)).connect(out);
  s.start(t, Math.random() * 0.1, dur + 0.02);
}

export function casePick() {
  if (!ready()) return;
  const t = ctx.currentTime;
  burst(t, 0.006, 0.16, 'bandpass', 2600, 2);
  burst(t + 0.022, 0.004, 0.07, 'bandpass', 3400, 2);
}

// force 0..1; rattle = something loose inside (a MiniDisc)
export function caseDrop(force = 0.5, rattle = false) {
  if (!ready()) return;
  const t = ctx.currentTime;
  burst(t, 0.045, 0.22 + 0.25 * force, 'lowpass', 520, 0.7);      // the case landing on the mat
  burst(t + 0.002, 0.009, 0.12 + 0.12 * force, 'bandpass', 1900, 1.5);   // its edge clacking
  if (rattle) {
    burst(t + 0.05, 0.005, 0.05, 'bandpass', 4200, 3);
    burst(t + 0.085, 0.004, 0.035, 'bandpass', 3800, 3);
  }
}

// ---------- SD card in and out (about page) ----------
// cardInsert: the card slides along the slot (a short rising plastic hiss), then
// seats with a two-part click: a bright snap and a low "thock" of the body,
// then the tiny tick of the latch catching. cardEject: the latch, then the slide out.
function hiss(t, dur, f0, f1, peak) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 2.5;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.1, dur + 0.02);
}
function snap(t, peak, freq) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.006);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.1, 0.02);
}
function thock(t, peak, f0, f1) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + 0.05);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.09);
}

// the two halves, so the seat can land exactly on the frame the card lands
export function cardSlide() {
  if (!ready()) return;
  hiss(ctx.currentTime, 0.07, 900, 2600, 0.05);
}
export function cardSeat() {
  if (!ready()) return;
  const t = ctx.currentTime;
  thock(t, 0.34, 190, 120);                // one soft tuut as it seats
}
export function cardInsert() {
  if (!ready()) return;
  const t = ctx.currentTime;
  hiss(t, 0.07, 900, 2600, 0.05);          // sliding in
  snap(t + 0.072, 0.42, 3000);             // seats: the snap
  thock(t + 0.072, 0.32, 210, 95);         // and the body
  snap(t + 0.098, 0.13, 5200);             // the latch catches
}

export function cardEject() {
  if (!ready()) return;
  const t = ctx.currentTime;
  snap(t, 0.16, 5200);                      // latch lets go
  thock(t + 0.004, 0.14, 160, 120);
  hiss(t + 0.02, 0.09, 2400, 1000, 0.045);  // sliding out
}

const CLICKABLE = 'a[href], button, summary, [role="button"], input[type="submit"]';

// sfx:on / sfx:off buttons in the header. Turning sound on plays one click so
// you hear that it works; turning it off is silent.
function initToggle() {
  const btns = document.querySelectorAll('[data-sfx-toggle]');
  const show = () => btns.forEach((b) => {
    b.textContent = muted ? 'sfx:off' : 'sfx:on';
    b.setAttribute('aria-pressed', String(!muted));
  });
  show();
  btns.forEach((b) => b.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch {}
    show();
    if (!muted) { unlocked = true; clickSound(); }
  }));
}

export function initSfx() {
  initToggle();
  const unlock = () => { unlocked = true; audio(); };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true, capture: true });

  // nav links: hover tick
  document.querySelectorAll('.site-nav a, .mark, .navlinks a, .brand').forEach((a) => a.addEventListener('mouseenter', navSound));

  // every link and button: click sound; same-tab page changes wait a beat so it is heard
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.(CLICKABLE);
    if (!el || el.hasAttribute('data-sfx-toggle')) return;
    unlock();
    clickSound();
    if (el.dataset.focus) { document.getElementById(el.dataset.focus)?.focus(); return; }
    if (el.tagName !== 'A' || e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (el.target && el.target !== '_self') return;
    const href = el.getAttribute('href');
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript):/i.test(href)) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.hash) return;   // same-page jump
    e.preventDefault();
    setTimeout(() => { location.href = url.href; }, 40);   // just long enough for the click transient (8 ms) to be heard
  });
}
