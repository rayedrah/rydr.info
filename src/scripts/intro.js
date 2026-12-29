// Home intro, copied from the live rydr.info intro: the prompt types `whoami`,
// then the name pops up (fades in while rising 10px, same timing as live).
// The letters are densely packed grey grain with a halo of lime grain around
// them. Both are the background grain itself (same shader, smoke, seed and
// clock from grain.js), drawn only inside the letters / the halo.
// The typing plays once per visit; after that the name pops up straight away.

import { VERT, GRAIN_LIB, STORE, FRAME_MS, compile } from './grain.js';

const KEY = 'rydr-intro-seen';
const BLUR = 0.16;   // halo size as a fraction of the font size

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const FRAG = GRAIN_LIB + `
const float DOT = 1.5;     // speck size in device pixels
uniform sampler2D uMask;   // blurred copy of the name (lime halo)
uniform sampler2D uText;   // sharp copy of the name (letters)
uniform vec2  uView;       // screen size, device px
uniform vec2  uOrigin;     // where this canvas sat on screen when it was built, device px, top-left origin

const vec3 LIME = vec3(0.647, 1.0, 0.247);

void main() {
  // the canvas covers exactly the box around the name, so mask coords are canvas coords
  vec2 m = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes;
  float band = smoothstep(0.04, 0.6, texture2D(uMask, m).a);
  float letter = texture2D(uText, m).a;
  if (band <= 0.0 && letter < 0.5) { gl_FragColor = vec4(0.0); return; }

  // same smoke field and speck jitter as the background, in screen coordinates
  vec2 sfc = vec2(uOrigin.x + gl_FragCoord.x, uView.y - uOrigin.y - uRes.y + gl_FragCoord.y);
  vec2 uv = sfc / uView;
  vec2 c = (uv - 0.5) * vec2(uView.x / uView.y, 2.0) * ZOOM;
  vec2 p = (rnd2(vec2(uSeed, 17.0)) - 0.5) * 200.0;
  vec2 cell = floor(sfc / DOT);
  vec2 r = rnd2(cell);
  float ang = TAU * r.y + uTime * CHURN * (2.0 * rnd2(cell + 71.3).x - 1.0);
  p += JITTER * pow(r.x, 1.5) * vec2(cos(ang), sin(ang));
  float n = inflow(c, p, rnd2(cell + 5.3).x);

  vec2 q = rnd2(cell + 13.7);
  float breathe = 0.55 + 0.45 * sin(TAU * q.y + uTime * (0.5 + r.x));

  // letters: densely packed light grey specks, a little denser where the smoke is thick
  if (letter >= 0.5) {
    float on = step(q.x, mix(0.7, 0.95, n));
    float g = (0.67 + 0.25 * q.y) * (0.85 + 0.15 * breathe);   // grey letters
    gl_FragColor = vec4(vec3(g) * on, on);
    return;
  }

  // lime halo: denser close to the letters and where the smoke is thick, each speck slowly breathing
  float on = step(q.x, band * (0.2 + 0.6 * n) * 0.85);
  float b = on * breathe * (0.3 + 0.7 * band);
  gl_FragColor = vec4(LIME * b, b);
}
`;

export function initIntro() {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const canvas = intro.querySelector('.intro-grain');
  const name = intro.querySelector('.intro-name');
  const cmd = intro.querySelector('.intro-cmd');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let seen = false;
  try { seen = !!sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, '1'); } catch (e) {}

  const grain = createGrainName(intro, canvas, name, reduced);

  async function play() {
    await document.fonts.load('800 40px "Syne"');
    if (seen || reduced) {
      cmd.textContent = 'whoami';
      show();
      return;
    }
    await wait(450);
    for (const ch of 'whoami') { cmd.textContent += ch; await wait(95); }
    await wait(350);
    show();
  }

  function show() {
    if (!grain) { name.classList.add('no-gl', 'show'); return; }   // no WebGL: solid grey letters
    grain.start();
    requestAnimationFrame(() => canvas.classList.add('show'));   // pop up: fade in, rise 10px
  }

  play();
}

function createGrainName(intro, canvas, name, still) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  for (const n of ['uRes', 'uTime', 'uSeed', 'uView', 'uOrigin', 'uMask', 'uText']) U[n] = gl.getUniformLocation(prog, n);

  function texture(unit) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const blurTex = texture(0);
  const textTex = texture(1);
  gl.uniform1i(U.uMask, 0);
  gl.uniform1i(U.uText, 1);

  // share the background's seed and clock so the grain moves with it
  let visit = null;
  try { visit = JSON.parse(sessionStorage.getItem(STORE)); } catch (e) {}
  const t0 = Number.isFinite(visit?.start) ? visit.start : Date.now();
  gl.uniform1f(U.uSeed, Number.isFinite(visit?.seed) ? visit.seed : 0);

  let dpr = 1;
  let rect = null;   // the box around the name, px, relative to the name
  let running = false;
  let visible = true;

  // The canvas is absolutely positioned inside the name itself and covers just
  // the box around it, so it scrolls with the page natively and stays with the
  // name when the intro changes height (phone toolbars). (It used to be
  // a fixed full-screen layer moved by JS on scroll, which lagged behind fast
  // touch scrolling and made the name wobble against the prompt.)
  // Draw a blurred and a sharp copy of the name into the two masks.
  function build() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const cs = getComputedStyle(name);
    const size = parseFloat(cs.fontSize);
    const lineH = parseFloat(cs.lineHeight) || size;
    const blur = size * BLUR;
    const pad = blur * 3;
    const nr = name.getBoundingClientRect();
    const words = [...name.querySelectorAll('.word')].map((w) => ({ w, r: w.getBoundingClientRect() }));
    const x0 = Math.min(...words.map((o) => o.r.left)) - pad;
    const y0 = Math.min(...words.map((o) => o.r.top)) - pad;
    const x1 = Math.max(...words.map((o) => o.r.right)) + pad;
    const y1 = Math.max(...words.map((o) => o.r.bottom)) + pad;
    rect = { x: x0 - nr.left, y: y0 - nr.top, w: x1 - x0, h: y1 - y0 };

    Object.assign(canvas.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    canvas.width = Math.ceil(rect.w * dpr);
    canvas.height = Math.ceil(rect.h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform2f(U.uView, window.innerWidth * dpr, window.innerHeight * dpr);
    gl.uniform2f(U.uOrigin, x0 * dpr, y0 * dpr);

    // The halo mask is a blurred copy of the name. It is blurred with a canvas
    // shadow, not ctx.filter: iOS Safari ignores ctx.filter, which left phones
    // with no lime halo. The text itself is drawn far off to the left, so only its
    // shadow lands on the mask.
    const paint = (unit, tex, blurPx) => {
      const mask = document.createElement('canvas');
      mask.width = Math.ceil(rect.w * dpr);
      mask.height = Math.ceil(rect.h * dpr);
      const g = mask.getContext('2d');
      g.scale(dpr, dpr);
      const off = blurPx ? (rect.w + blurPx * 8) : 0;   // CSS px the text is pushed out of view
      if (blurPx) {
        g.shadowColor = '#fff';
        g.shadowBlur = blurPx * 2 * dpr;    // shadowBlur is twice the blur radius, in device px
        g.shadowOffsetX = off * dpr;        // shadow offsets ignore the scale, so device px too
      }
      g.font = `800 ${size}px "Syne"`;
      if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      g.fillStyle = '#fff';
      for (const { w, r } of words) {
        const met = g.measureText(w.textContent);
        const asc = met.fontBoundingBoxAscent ?? size * 0.9;
        const desc = met.fontBoundingBoxDescent ?? size * 0.25;
        g.fillText(w.textContent, r.left - x0 - off, r.top - y0 + (lineH - (asc + desc)) / 2 + asc);
      }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    };
    paint(0, blurTex, blur);
    paint(1, textTex, 0);
  }

  function draw() {
    gl.uniform1f(U.uTime, still ? 0 : (Date.now() - t0) / 1000);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let drawn = 0;
  function loop(now) {
    if (!running || still || !visible || document.hidden) {
      running = false;
      return;
    }
    if (now - drawn >= FRAME_MS) { drawn = now; draw(); }
    requestAnimationFrame(loop);
  }
  function kick() {
    if (!rect) return;
    if (still) { draw(); return; }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(intro);
  document.addEventListener('visibilitychange', kick);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (rect) { build(); kick(); } }, 150);
  });

  return {
    start() { build(); kick(); },
  };
}
