// Animate the colored contours already present in each sample image.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cache = new Map();
const MAX_PX = 3.2e6;

function analyse(img) {
  const src = img.currentSrc || img.src;
  if (cache.has(src)) return cache.get(src);
  const w = img.naturalWidth, h = img.naturalHeight;
  let out = null;
  if (w && h && w * h <= MAX_PX) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    let data; try { data = cx.getImageData(0, 0, w, h); } catch { data = null; }
    if (data) out = extract(data, w, h);
  }
  cache.set(src, out);
  return out;
}

function extract(data, w, h) {
  const p = data.data, N = w * h, mask = new Uint8Array(N);
  let hits = 0;
  for (let i = 0, j = 0; j < N; i += 4, j++) {
    const r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn > 30 && mx > 44) { mask[j] = 1; hits++; }
  }
  if (hits < 60) return null;
  const lab = new Int32Array(N), stack = new Int32Array(N), comps = [];
  for (let s = 0; s < N; s++) {
    if (!mask[s] || lab[s]) continue;
    const id = comps.length + 1, px = [];
    let top = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
    stack[top++] = s; lab[s] = id;
    while (top) {
      const q = stack[--top], qx = q % w, qy = (q / w) | 0;
      px.push(q); sx += qx; sy += qy;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (mask[k] && !lab[k]) { lab[k] = id; stack[top++] = k; }
      }
    }
    if (px.length < 8) { for (const q of px) { mask[q] = 0; lab[q] = -1; } continue; }
    comps.push({ px, x0, y0, x1, y1, cx: sx / px.length, cy: sy / px.length });
  }
  if (comps.length < 3) return null;
  // one-pixel halo around each outline catches JPEG colour bleed, so the cleaned copy has no ghost lines
  for (let ci = 0; ci < comps.length; ci++) {
    const c = comps[ci], id = ci + 1, ring = [];
    for (const q of c.px) {
      const qx = q % w, qy = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (lab[k] === 0) { lab[k] = id; mask[k] = 2; ring.push(k); }
      }
    }
    for (const k of ring) c.px.push(k);
    c.x0 = Math.max(0, c.x0 - 1); c.y0 = Math.max(0, c.y0 - 1); c.x1 = Math.min(w - 1, c.x1 + 1); c.y1 = Math.min(h - 1, c.y1 + 1);
  }
  // cleaned base: each outline pixel becomes the mask-weighted local mean (two separable box passes, O(N))
  const clean = new ImageData(new Uint8ClampedArray(p), w, h), cp = clean.data;
  const ch = [new Float32Array(N), new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let j = 0; j < N; j++) { if (mask[j]) continue; const o = j * 4; ch[0][j] = p[o]; ch[1][j] = p[o + 1]; ch[2][j] = p[o + 2]; ch[3][j] = 1; }
  const R = 4, tmp = new Float32Array(N);
  for (const a of ch) {
    for (let y = 0; y < h; y++) { let acc = 0; const row = y * w;
      for (let x = -R; x < w; x++) { if (x + R < w) acc += a[row + x + R]; if (x - R - 1 >= 0) acc -= a[row + x - R - 1]; if (x >= 0) tmp[row + x] = acc; } }
    for (let x = 0; x < w; x++) { let acc = 0;
      for (let y = -R; y < h; y++) { if (y + R < h) acc += tmp[(y + R) * w + x]; if (y - R - 1 >= 0) acc -= tmp[(y - R - 1) * w + x]; if (y >= 0) a[y * w + x] = acc; } }
  }
  for (let j = 0; j < N; j++) {
    if (!mask[j]) continue;
    const o = j * 4, wt = ch[3][j];
    if (wt > 0) { cp[o] = ch[0][j] / wt; cp[o + 1] = ch[1][j] / wt; cp[o + 2] = ch[2][j] / wt; } else { cp[o] = cp[o + 1] = cp[o + 2] = 0; }
  }
  const base = document.createElement('canvas'); base.width = w; base.height = h;
  base.getContext('2d').putImageData(clean, 0, 0);
  // each outline as its own small bitmap with its exact original pixels
  const cx0 = w / 2, cy0 = h / 2;
  const sprites = comps.map(c => {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, s = document.createElement('canvas');
    s.width = bw; s.height = bh;
    const sx = s.getContext('2d'), id = sx.createImageData(bw, bh), d = id.data;
    for (const q of c.px) {
      const qx = q % w - c.x0, qy = ((q / w) | 0) - c.y0, o = (qy * bw + qx) * 4, so = q * 4;
      d[o] = p[so]; d[o + 1] = p[so + 1]; d[o + 2] = p[so + 2]; d[o + 3] = 255;
    }
    sx.putImageData(id, 0, 0);
    return { s, x: c.x0, y: c.y0, cx: c.cx, cy: c.cy, r: Math.hypot(c.cx - cx0, c.cy - cy0) };
  }).sort((a, b) => a.r - b.r);
  return { w, h, base, sprites };
}

/* where the image content actually sits inside its box (object-fit contain / cover / fill) */
function contentBox(img) {
  const cs = getComputedStyle(img), bw = img.clientWidth, bh = img.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
  const fit = cs.objectFit;
  if (fit === 'contain' || fit === 'cover' || fit === 'scale-down') {
    const k = (fit === 'cover' ? Math.max : Math.min)(bw / iw, bh / ih), w = iw * k, h = ih * k;
    return { x: (bw - w) / 2, y: (bh - h) / 2, w, h };
  }
  return { x: 0, y: 0, w: bw, h: bh };
}

const live = new WeakMap();
const ease = t => 1 - Math.pow(1 - t, 3);


/** Analyse an image ahead of time so the first reveal starts instantly. */
export function prepareContours(img) {
  const run = () => { try { analyse(img); } catch {} };
  if (img.complete && img.naturalWidth) run(); else img.addEventListener('load', run, { once: true });
}

/** Play the outline reveal on an <img> that is already loaded. Returns true if it played. */
export function revealContours(img, { delay = 120 } = {}) {
  if (reduce || !img?.complete || !img.naturalWidth || !img.offsetParent) return false;
  const a = analyse(img);
  if (!a) return false;
  live.get(img)?.();                       // stop a previous run on this image
  const holder = document.createElement('div');
  holder.className = 'ks-trace'; holder.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas');
  cv.width = a.w; cv.height = a.h;
  holder.append(cv);
  const cs = getComputedStyle(img);
  const place = () => {
    const b = contentBox(img);
    Object.assign(holder.style, {
      position: 'absolute', left: `${img.offsetLeft}px`, top: `${img.offsetTop}px`,
      width: `${img.clientWidth}px`, height: `${img.clientHeight}px`, overflow: 'hidden', pointerEvents: 'none',
      borderRadius: cs.borderRadius, clipPath: getComputedStyle(img).clipPath, zIndex: cs.zIndex === 'auto' ? '' : cs.zIndex,
    });
    Object.assign(cv.style, { position: 'absolute', left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  };
  place();
  const g = cv.getContext('2d');
  g.drawImage(a.base, 0, 0);            // cleaned base is on screen before the overlay is inserted: no flash of outlines
  img.after(holder);
  const n = a.sprites.length, spread = Math.min(900, 260 + n * 5.5), dur = 540;
  const onResize = () => place(); addEventListener('resize', onResize);
  const src = img.currentSrc || img.src;
  let raf = 0, done = false;
  const stop = () => { if (done) return; done = true; cancelAnimationFrame(raf); removeEventListener('resize', onResize); holder.remove(); live.delete(img); };
  live.set(img, stop);
  const t0 = performance.now() + delay;
  const frame = now => {
    if ((img.currentSrc || img.src) !== src || !img.isConnected) return stop();
    if (img.closest('.hl-wipe') || img.classList.contains('overlay')) holder.style.clipPath = getComputedStyle(img).clipPath;
    g.clearRect(0, 0, a.w, a.h);
    g.drawImage(a.base, 0, 0);
    let busy = false;
    for (let i = 0; i < n; i++) {
      const sp = a.sprites[i], t = (now - t0 - (i / n) * spread) / dur;
      if (t <= 0) { busy = true; continue; }
      const e = ease(Math.min(1, t)), k = 0.4 + 0.6 * e;
      g.globalAlpha = e;
      g.setTransform(k, 0, 0, k, sp.cx * (1 - k), sp.cy * (1 - k));
      g.drawImage(sp.s, sp.x, sp.y);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (t < 1) busy = true;
    }
    g.globalAlpha = 1;
    if (busy) raf = requestAnimationFrame(frame); else stop();
  };
  raf = requestAnimationFrame(frame);
  return true;
}
