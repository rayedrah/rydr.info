// Smoke-grain background.
//
// How it works:
//  1. A smooth gradient-noise field drifts slowly across the screen.
//  2. It is domain-warped (sampled at coordinates bent by itself twice),
//     which folds plain noise into curling smoke.
//  3. Every pixel reads the smoke from its own small random offset. Most
//     offsets are tiny, a few are large, so smoke edges dissolve into speckle.
//     Offsets grow toward the screen edges so the corners are mostly grain.
//  4. Each pixel's offset slowly orbits at its own speed ("boil"), so the grain
//     churns gently instead of flickering.
//  5. A steep contrast curve keeps most of the screen near-black with thin,
//     bright grey wisps.
//  6. The smoke streams in from the left and right edges toward the middle
//     (inflow), instead of drifting diagonally across.

export const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// shared with intro.js: uniforms, tuning constants and the smoke noise
export const GRAIN_LIB = `
precision highp float;

uniform vec2  uRes;     // drawing-buffer size in device pixels
uniform float uTime;    // seconds
uniform float uSeed;    // picks a region of the infinite noise field
uniform float uGain;    // auto-exposure so the screen is never empty or blown out
uniform float uPx;      // device pixel ratio

const float TAU       = 6.28318530718;
const float ZOOM      = 0.8;    // smoke feature size (higher = smaller shapes)
const float DRIFT     = 0.065;  // how fast the smoke travels
const float FOLD      = 3.5;    // warp strength
const float JITTER    = 0.35;   // max per-pixel sample offset
const float EDGE_JIT  = 0.3;    // extra offset toward the corners
const float SPECK     = 1.0;    // speck size in buffer pixels (one buffer pixel = SPECK_PX device pixels)
const float CHURN     = 0.3;    // orbit speed of each speck's offset
const float CONTRAST  = 6.0;    // higher = darker field, thinner wisps
const vec3  FLOOR_COL = vec3(0.03);
const vec3  PEAK_COL  = vec3(0.22);

// sine-free 2D -> 2D hash, stable for large inputs
vec2 rnd2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

// gradient noise with random unit gradients, roughly in [-1, 1]
float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);   // quintic fade

  vec2 g00 = vec2(cos(TAU * rnd2(i).x),               sin(TAU * rnd2(i).x));
  vec2 g10 = vec2(cos(TAU * rnd2(i + vec2(1, 0)).x),  sin(TAU * rnd2(i + vec2(1, 0)).x));
  vec2 g01 = vec2(cos(TAU * rnd2(i + vec2(0, 1)).x),  sin(TAU * rnd2(i + vec2(0, 1)).x));
  vec2 g11 = vec2(cos(TAU * rnd2(i + vec2(1, 1)).x),  sin(TAU * rnd2(i + vec2(1, 1)).x));

  float a = dot(g00, f);
  float b = dot(g10, f - vec2(1, 0));
  float c = dot(g01, f - vec2(0, 1));
  float d = dot(g11, f - vec2(1, 1));
  return 1.414 * mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

// two soft octaves with a slow upward drift, mapped to [0, 1]
// (the main motion, streaming in from the sides, comes from inflow() below)
float layer(vec2 p) {
  p += uTime * DRIFT * vec2(0.0, -0.35);
  float v = 0.7 * gnoise(p) + 0.3 * gnoise(p * 2.03 + 11.7);
  return clamp(0.5 + 0.75 * v, 0.0, 1.0);
}

float smoke(vec2 p) {
  vec2 a = vec2(layer(p), layer(p + vec2(5.2, 1.3)));
  vec2 b = vec2(layer(p + FOLD * a + vec2(1.7, 9.2)),
                layer(p + FOLD * a + vec2(8.3, 2.8)));
  return layer(p + b);
}

// Smoke streaming in from both sides of the screen toward the centre line.
// c is the centred position, off the seed and per-speck offsets, pick a random
// 0..1 per speck. Each half reads the field by distance from the centre plus
// time, so its shapes travel inward. The halves read different parts of the
// field; near the centre each speck randomly takes one side or the other, so
// they dissolve into each other as grain. The smoke is sampled once per pixel,
// the same cost as a plain drift.
const float FLOW = 0.075;   // inward speed
const float SEAM = 0.18;    // width of the dissolve between the two sides
float inflow(vec2 c, vec2 off, float pick) {
  float right = step(pick, smoothstep(-SEAM, SEAM, c.x));
  return smoke(vec2(abs(c.x) + uTime * FLOW, c.y) + off + vec2(0.0, 37.0) * right);
}

`;

const FRAG = GRAIN_LIB + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;

  // wide aspect, squashed vertically so the folds run long and horizontal
  vec2 c = (uv - 0.5) * vec2(uRes.x / uRes.y, 2.0) * ZOOM;
  vec2 p = (rnd2(vec2(uSeed, 17.0)) - 0.5) * 200.0;

  float edge = smoothstep(0.2, 1.0, length((uv - 0.5) * 1.6));

  // per-speck random offset, biased small so only a few stray far
  vec2 cell = floor(gl_FragCoord.xy / SPECK);
  vec2 r = rnd2(cell);
  float reach = JITTER * pow(r.x, 1.5) + EDGE_JIT * edge * r.x;
  float orbit = CHURN * (2.0 * rnd2(cell + 71.3).x - 1.0);
  float ang = TAU * r.y + uTime * orbit;
  p += reach * vec2(cos(ang), sin(ang));

  float n = inflow(c, p, rnd2(cell + 5.3).x);
  n = smoothstep(0.0, 1.0, pow(clamp(n * 1.1 * uGain, 0.0, 1.0), CONTRAST));
  n *= 1.0 - 0.5 * edge;

  gl_FragColor = vec4(mix(FLOOR_COL, PEAK_COL, n), 1.0);
}
`;

// The smoke itself is smooth and costs ten noise calls per read, so the screen
// does not compute it per pixel. Pass 1 (FIELD) renders it once into a small
// texture, a few device pixels per texel, covering the screen plus the furthest
// a speck can reach: red is the left side's field, green the right side's.
// Pass 2 (SHOW) runs per pixel exactly like FRAG above, but each speck reads
// its jittered spot from that texture instead of computing the smoke.
const FIELD_FRAG = GRAIN_LIB + `
uniform vec2 uU0;    // field coords of texel (0, 0)
uniform float uD;    // texels per field unit
void main() {
  vec2 u = uU0 + gl_FragCoord.xy / uD
         + (rnd2(vec2(uSeed, 17.0)) - 0.5) * 200.0 + vec2(uTime * FLOW, 0.0);
  gl_FragColor = vec4(smoke(u), smoke(u + vec2(0.0, 37.0)), 0.0, 1.0);
}
`;

const SHOW_FRAG = GRAIN_LIB + `
uniform sampler2D uField;
uniform vec2 uU0;
uniform vec2 uFScale;   // field units -> texture coords
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 c = (uv - 0.5) * vec2(uRes.x / uRes.y, 2.0) * ZOOM;
  float edge = smoothstep(0.2, 1.0, length((uv - 0.5) * 1.6));

  vec2 cell = floor(gl_FragCoord.xy / SPECK);
  vec2 r = rnd2(cell);
  float reach = JITTER * pow(r.x, 1.5) + EDGE_JIT * edge * r.x;
  float orbit = CHURN * (2.0 * rnd2(cell + 71.3).x - 1.0);
  float ang = TAU * r.y + uTime * orbit;
  vec2 u = vec2(abs(c.x), c.y) + reach * vec2(cos(ang), sin(ang));

  vec2 f = texture2D(uField, (u - uU0) * uFScale).rg;
  float right = step(rnd2(cell + 5.3).x, smoothstep(-SEAM, SEAM, c.x));
  float n = mix(f.r, f.g, right);
  n = smoothstep(0.0, 1.0, pow(clamp(n * 1.1 * uGain, 0.0, 1.0), CONTRAST));
  n *= 1.0 - 0.5 * edge;

  gl_FragColor = vec4(mix(FLOOR_COL, PEAK_COL, n), 1.0);
}
`;

export function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('grain shader:', gl.getShaderInfoLog(s));
    return null;
  }
  return s;
}

export const STORE = 'rydr-smoke';
export const FRAME_MS = 30;   // least time between two draws: about 30 fps, the grain moves too slowly to need more
const SPECK_PX = 1.5;         // speck size in device pixels: the smoke is computed once per speck, then scaled up

export function initGrain() {
  if (document.getElementById('grain')) return;
  const canvas = document.createElement('canvas');
  canvas.id = 'grain';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.imageRendering = 'pixelated';
  document.body.prepend(canvas);

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return; // the CSS background colour is the fallback

  const NAMES = ['uRes', 'uTime', 'uSeed', 'uGain', 'uPx', 'uU0', 'uD', 'uFScale', 'uField'];
  function program(src) {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, src);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const u = {};
    for (const n of NAMES) u[n] = gl.getUniformLocation(prog, n);
    return { prog, u };
  }
  // P: the full shader. It draws the tiny coverage probe, and the screen too
  // if the two-pass version (F: field texture, S: screen) is not available.
  const P = program(FRAG);
  if (!P) return;
  let F = program(FIELD_FRAG);
  let S = F && program(SHOW_FRAG);
  if (!S) F = null;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // set a uniform on each of the given programs
  function set(list, name, ...v) {
    for (const g of list) {
      if (!g || g.u[name] === null) continue;
      gl.useProgram(g.prog);
      if (v.length === 2) gl.uniform2f(g.u[name], v[0], v[1]);
      else gl.uniform1f(g.u[name], v[0]);
    }
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  set([P, S], 'uPx', dpr);

  // keep the same smoke while moving between pages in one visit
  let visit = null;
  try { visit = JSON.parse(sessionStorage.getItem(STORE)); } catch {}
  const t0 = Number.isFinite(visit?.start) ? visit.start : Date.now();
  // set once this device proves too slow: the moment the smoke stopped, kept for the whole visit
  let frozen = Number.isFinite(visit?.frozen) ? visit.frozen : null;
  const time = () => frozen ?? (Date.now() - t0) / 1000;

  // ---- coverage probe: render a tiny 64 x h copy and measure how much smoke is visible ----
  const PW = 64;
  let probe = null;
  function makeProbe() {
    const ph = Math.max(4, Math.round(PW * window.innerHeight / window.innerWidth));
    if (probe && probe.h === ph) return probe;
    if (probe) { gl.deleteFramebuffer(probe.fb); gl.deleteTexture(probe.tex); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PW, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    probe = { h: ph, fb, tex, px: new Uint8Array(PW * ph * 4) };
    return probe;
  }
  // share of 4x4 blocks whose brightness is clearly above the floor
  function coverage(seed, gain) {
    const pr = makeProbe();
    gl.useProgram(P.prog);
    gl.uniform1f(P.u.uSeed, seed);
    gl.uniform1f(P.u.uGain, gain);
    gl.uniform1f(P.u.uTime, time());
    gl.uniform2f(P.u.uRes, PW, pr.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pr.fb);
    gl.viewport(0, 0, PW, pr.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, PW, pr.h, gl.RGBA, gl.UNSIGNED_BYTE, pr.px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.uniform2f(P.u.uRes, canvas.width, canvas.height);
    const limit = 0.04 * 255 * 16;
    let lit = 0, total = 0;
    for (let y = 0; y + 4 <= pr.h; y += 4) {
      for (let x = 0; x + 4 <= PW; x += 4) {
        let sum = 0;
        for (let j = y; j < y + 4; j++) for (let i = x; i < x + 4; i++) sum += pr.px[4 * (PW * j + i)];
        if (sum > limit) lit++;
        total++;
      }
    }
    return lit / total;
  }

  const LOW = 0.3, HIGH = 0.55;
  let gain = 1, targetGain = 1;
  function nudge(c, step) {
    if (c > HIGH) targetGain -= Math.min(step, 0.5 * (c - HIGH));
    else if (c < LOW) targetGain += Math.min(step, 0.5 * (LOW - c));
    targetGain = Math.min(1.1, Math.max(0.7, targetGain));
  }

  // ---- the field texture ----
  // It covers |x| from -reach to the screen's half width + reach, and y from
  // -(half height + reach) to +(half height + reach), in the shader's c units
  // (the screen is 1.6 units tall). FIELD_PX buffer pixels per texel.
  const FIELD_PX = 4;
  const REACH = 0.35 + 0.3 + 0.02;   // JITTER + EDGE_JIT, plus a little room for filtering
  const field = { tex: null, fb: null, w: 0, h: 0, d: 0, x0: 0, y0: 0 };
  function sizeField(w, h) {
    if (!F) return;
    const d = h / 1.6 / FIELD_PX;                       // texels per unit
    const hx = 0.5 * (w / h) * 0.8, hy = 0.8;            // screen half size in units (ZOOM 0.8)
    field.x0 = -REACH; field.y0 = -(hy + REACH);
    field.w = Math.ceil((hx + 2 * REACH) * d) + 1;
    field.h = Math.ceil((2 * hy + 2 * REACH) * d) + 1;
    field.d = d;
    if (!field.tex) {
      field.tex = gl.createTexture();
      field.fb = gl.createFramebuffer();
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, field.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, field.w, field.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, field.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { F = S = null; return; }                   // fall back to the full shader
    set([F, S], 'uU0', field.x0, field.y0);
    set([F], 'uD', d);
    set([S], 'uFScale', d / field.w, d / field.h);
    gl.useProgram(S.prog);
    gl.uniform1i(S.u.uField, 0);
  }

  // sized from the canvas's own box: CSS gives it 100lvh, which does not change
  // when a phone's URL bar slides in and out, so the buffer is not reallocated
  // (and the screen does not flicker) on every scroll
  function resize() {
    const w = Math.round((canvas.clientWidth || window.innerWidth) * dpr / SPECK_PX);
    const h = Math.round((canvas.clientHeight || window.innerHeight) * dpr / SPECK_PX);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      set([P, S], 'uRes', w, h);
      sizeField(w, h);
    }
  }
  resize();
  window.addEventListener('resize', resize);

  // Every coverage() reads pixels back from the GPU, which stalls it, so keep
  // them few: the seed and exposure are found once per visit and remembered
  // across pages, and while running the exposure is re-checked every 2.5 s.
  // pick a seed: reuse this visit's, or try a few and keep one with a pleasant amount of smoke
  let seed = Number.isFinite(visit?.seed) ? visit.seed : null;
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify({ seed, start: t0, gain: targetGain, frozen })); } catch {} };
  if (seed === null) {
    let best = { seed: 0, miss: Infinity };
    for (let k = 0; k < 4; k++) {
      const s = Math.floor(Math.random() * 10000);
      const c = coverage(s, 1);
      if (c >= LOW && c <= HIGH) { best = { seed: s, miss: 0 }; break; }
      const miss = Math.abs(c - (LOW + HIGH) / 2);
      if (miss < best.miss) best = { seed: s, miss };
    }
    seed = best.seed;
  }
  set([P, F], 'uSeed', seed);
  if (Number.isFinite(visit?.gain)) targetGain = visit.gain;
  else for (let k = 0; k < 3; k++) nudge(coverage(seed, targetGain), 0.1);
  gain = targetGain;
  save();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let lastProbe = Date.now();   // the startup checks just ran: the next one is due in 2.5 s

  function frame() {
    resize();
    const now = Date.now();
    const t = time();
    if (now - lastProbe > 2500) { nudge(coverage(seed, gain), 0.05); lastProbe = now; save(); }
    gain += 0.1 * (targetGain - gain);
    if (F) {
      // pass 1: the smoke into the small field texture
      gl.useProgram(F.prog);
      gl.uniform1f(F.u.uTime, t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, field.fb);
      gl.viewport(0, 0, field.w, field.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // pass 2: every speck reads it
      gl.useProgram(S.prog);
      gl.bindTexture(gl.TEXTURE_2D, field.tex);   // the coverage probe binds its own texture when it is made
      gl.uniform1f(S.u.uTime, t);
      gl.uniform1f(S.u.uGain, gain);
    } else {
      gl.useProgram(P.prog);
      gl.uniform1f(P.u.uTime, t);
      gl.uniform1f(P.u.uGain, gain);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Slow devices: if the page spends over a quarter of its time in frames longer
  // than 40 ms, for two seconds in a row, stop on the current picture. An even
  // 30 fps (a phone's low power mode) does not count as slow.
  let last = 0, checked = 0, slow = 0, bad = 0;
  function tooSlow(now) {
    if (!last) { last = now; checked = now + 1000; return false; }   // let the page settle for a second first
    const dt = now - last;
    last = now;
    if (now < checked) return false;
    if (dt > 40) slow += dt;
    if (now - checked < 1000) return false;
    bad = slow > 0.25 * (now - checked) ? bad + 1 : 0;
    slow = 0;
    checked = now;
    return bad >= 2;
  }
  function freeze() {
    frozen = time();
    save();
    hold();
  }
  // a still picture: drawn once, and again only when the window changes size
  function hold() {
    frame();
    window.addEventListener('resize', frame);
  }

  let drawn = 0;
  function loop(now) {
    if (tooSlow(now)) { freeze(); return; }
    if (now - drawn >= FRAME_MS) { drawn = now; frame(); }
    raf = requestAnimationFrame(loop);
  }

  if (reduced || frozen !== null) { hold(); return; }
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    last = slow = bad = 0;
    if (!document.hidden && frozen === null) raf = requestAnimationFrame(loop);
  });
  raf = requestAnimationFrame(loop);
}
