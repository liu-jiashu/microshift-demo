import { images } from './outlines-data.js';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';

export function mountOutlines(root) {
  /* outline stage */
  const sec = root.querySelector('#hl-ol'); if (!sec) return { enter() {} };
  const img = sec.querySelector('.ol-stage img'), svg = sec.querySelector('.ol-svg');
  const statsEl = sec.querySelector('#ol-stats'), f1El = sec.querySelector('#ol-f1'), tagEl = sec.querySelector('#ol-f1-tag');
  let mode = 'ref1', idx = 0, layers = null;

  function build() {
    const im = images[idx];
    img.src = im.src;
    svg.setAttribute('viewBox', `0 0 ${im.w} ${im.h}`);
    svg.replaceChildren();
    const cx = im.w / 2, cy = im.h / 2;
    const mk = (tag, cls) => { const g = document.createElementNS(NS, tag); g.setAttribute('class', cls); svg.append(g); return g; };
    layers = { v1: mk('g', 'ol-l v1'), v2: mk('g', 'ol-l v2'), m1: mk('g', 'ol-l m1'), m2: mk('g', 'ol-l m2') };
    const all = [];
    for (const v of ['v1', 'v2']) for (const o of im[v]) {
      const p = document.createElementNS(NS, 'path'); p.setAttribute('d', o.d); p._o = o;
      layers[v].append(p); all.push([p, Math.hypot(o.x - cx, o.y - cy)]);
    }
    for (const v of ['1', '2']) for (const n of im['miss_v' + v]) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', n.x); c.setAttribute('cy', n.y); c.setAttribute('r', Math.max(5, n.r));
      const t = document.createElementNS(NS, 'title'); t.textContent = `漏检 · ${n.c}`; c.append(t);
      layers['m' + v].append(c); all.push([c, Math.hypot(n.x - cx, n.y - cy)]);
    }
    // outward wave, like the reference's staggered ellipses
    all.sort((a, b) => a[1] - b[1]);
    const span = Math.min(1000, 240 + all.length * 3.2);
    all.forEach(([el], i) => el.style.setProperty('--d', `${reduce ? 0 : 220 + Math.round(i / all.length * span)}ms`));
    svg.classList.remove('bloom'); void svg.getBoundingClientRect(); svg.classList.add('bloom');
    paint(true);
  }

  function paint(first) {
    const im = images[idx];
    const ver = mode === 'ref1' ? 'v1' : 'v2';
    svg.dataset.mode = mode;
    for (const v of ['v1', 'v2']) for (const p of layers[v].children) {
      const o = p._o; let cls;
      if (mode === 'diff') cls = v === 'v2' ? (o.ch === 'added' ? 'c-add' : 'c-keep') : (o.ch === 'removed' ? 'c-rem' : 'c-off');
      else cls = v !== ver ? 'c-off' : o.st === 'matched' ? 'c-match' : 'c-false';
      p.setAttribute('class', cls);
    }
    layers.m1.setAttribute('class', `ol-l m1${mode === 'ref1' ? '' : ' off'}`);
    layers.m2.setAttribute('class', `ol-l m2${mode === 'ref2' ? '' : ' off'}`);
    // numbers for the visible version
    const objs = im[ver], M = objs.filter(o => o.st === 'matched').length, F = objs.length - M, Ms = im['miss_' + ver].length;
    const f1 = 2 * M / (2 * M + F + Ms);
    tween(f1El, f1, v => v.toFixed(3)); tagEl.textContent = ver;
    let cells;
    if (mode === 'diff') {
      const kept = im.v2.filter(o => o.ch === 'kept').length, rem = im.v1.filter(o => o.ch === 'removed').length, add = im.v2.filter(o => o.ch === 'added').length;
      cells = [['keep', '保留', kept], ['rem', '移除', rem], ['add', '新增', add]];
    } else cells = [['match', '与标注匹配', M], ['false', '误检', F], ['miss', '漏检', Ms]];
    if (first || statsEl.dataset.kind !== (mode === 'diff' ? 'diff' : 'ref')) {
      statsEl.dataset.kind = mode === 'diff' ? 'diff' : 'ref';
      statsEl.innerHTML = cells.map(([k, l]) => `<div class="ol-st ${k}"><i></i><span>${l}</span><b>0</b></div>`).join('');
    }
    [...statsEl.querySelectorAll('b')].forEach((b, i) => tween(b, cells[i][2], v => String(Math.round(v))));
  }

  function tween(el, to, fmt) {
    cancelAnimationFrame(el._raf);
    const from = parseFloat(el.textContent) || 0;
    if (reduce) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), dur = 700;
    const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(from + (to - from) * e); if (p < 1) el._raf = requestAnimationFrame(step); };
    el._raf = requestAnimationFrame(step);
  }

  sec.querySelectorAll('button[data-mode]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    sec.querySelectorAll('button[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    paint(false);
  }));
  sec.querySelectorAll('[data-img]').forEach(b => b.addEventListener('click', () => {
    if (+b.dataset.img === idx) return;
    idx = +b.dataset.img;
    sec.querySelectorAll('[data-img]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    build();
  }));
  return { enter: build };
}
