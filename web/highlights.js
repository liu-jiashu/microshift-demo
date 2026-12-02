import { revealContours, prepareContours } from './trace.js';
import { mountOutlines } from './outlines.js';

const samples = [
  { images: ['bio_F22_s6_v1.jpg', 'bio_F22_s6_cand.jpg'], f1: ['0.000', '0.876'], matched: ['0', '110'], ref: 129 },
  { images: ['bio_E05_s2_v1.jpg', 'bio_E05_s2_cand.jpg'], f1: ['0.118', '0.723'], matched: ['12', '98'], ref: 150 }
];
const root = document.querySelector('#hl');
const outlines = mountOutlines(root);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tabs = [...root.querySelectorAll('[role=tab]')];
const tabThumb = root.querySelector('.hl-tabs-thumb');
const chapters = [...root.querySelectorAll('[role=tabpanel]')];
let ch = 0;

function placeTabThumb(animate) {
  const t = tabs[ch], n = t.parentElement.getBoundingClientRect(), r = t.getBoundingClientRect();
  if (!animate) tabThumb.style.transition = 'none';
  tabThumb.style.width = `${r.width}px`; tabThumb.style.transform = `translateX(${r.left - n.left}px)`;
  if (!animate) { tabThumb.getBoundingClientRect(); tabThumb.style.transition = ''; }
}
const easeQ = p => 1 - Math.pow(1 - p, 4);   // matches CSS cubic-bezier(.25,1,.5,1)
let runId = 0;
/* odometer: each digit is a column that rolls into place, right-hand digits travel further and land later */
function countTo(node, id) {
  const dec = +node.dataset.dec, to = (+node.dataset.to).toFixed(dec), from = (+node.dataset.from).toFixed(dec);
  const wrap = node.closest('.hl-number');
  wrap.classList.remove('done', 'warming');
  clearTimeout(node._t1); clearTimeout(node._t2);
  if (reduce) { node.textContent = to; wrap.classList.add('done'); return; }
  node.textContent = '';
  const cols = [];
  [...to].forEach((ch, k) => {
    if (!/\d/.test(ch)) { const sep = document.createElement('span'); sep.className = 'hl-od-sep'; sep.textContent = ch; node.append(sep); return; }
    const col = document.createElement('span'); col.className = 'hl-od'; col.setAttribute('aria-hidden', 'true');
    const strip = document.createElement('span'); strip.className = 'hl-od-strip';
    strip.innerHTML = Array.from({ length: 20 }, (_, n) => `<span>${n % 10}</span>`).join('');
    col.append(strip); node.append(col);
    const a = /\d/.test(from[k]) ? +from[k] : 0, z = +ch, spin = k === 0 && a === z ? 0 : 10;
    strip.style.transform = `translateY(${-a * 5}%)`;
    cols.push({ strip, end: (z + spin) * 5, k });
  });
  node.setAttribute('aria-label', to);
  const startDelay = 260, base = 950, step = 110;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (id !== runId) return;
    cols.forEach(({ strip, end, k }) => {
      strip.style.transition = `transform ${base + k * step}ms cubic-bezier(.2,.8,.2,1) ${startDelay + k * 30}ms`;
      strip.style.transform = `translateY(${-end}%)`;
    });
  }));
  const total = startDelay + base + (to.length - 1) * (step + 30);
  node._t1 = setTimeout(() => id === runId && wrap.classList.add('warming'), startDelay);
  node._t2 = setTimeout(() => { if (id !== runId) return; wrap.classList.remove('warming'); wrap.classList.add('done'); }, total - 250);
}

function activate(i) {
  ch = i;
  tabs.forEach((tab, k) => {
    tab.setAttribute('aria-selected', String(k === i));
    tab.tabIndex = k === i ? 0 : -1;
  });
  chapters.forEach((chapter, k) => {
    chapter.hidden = k !== i;
    chapter.setAttribute('aria-hidden', String(k !== i));
    chapter.classList.toggle('is-current', k === i);
    chapter.classList.remove('is-in');
  });
  const chapter = chapters[i];
  void chapter.offsetWidth;
  chapter.classList.add('is-in');
  placeTabThumb(!reduce);
  const id = ++runId;
  chapter.querySelectorAll('.hl-to').forEach(n => countTo(n, id));
  if (i === 1) { sample(cur); countStats(id); }
  if (i === 2) outlines.enter();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => activate(i));
  tab.addEventListener('keydown', event => {
    const next = { ArrowLeft: (i + 2) % 3, ArrowRight: (i + 1) % 3, Home: 0, End: 2 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activate(next);
    tabs[next].focus();
  });
});
new ResizeObserver(() => placeTabThumb(false)).observe(tabs[0].parentElement);

const wipe = root.querySelector('.hl-wipe'), base = wipe.querySelector('.hl-w-base'), over = wipe.querySelector('.hl-w-over');
const stats = root.querySelector('.hl-wipe-stats');
let wv = 50;
function setWipe(v) {
  wv = Math.max(0, Math.min(100, v));
  wipe.style.setProperty('--w', `${wv}%`);
  wipe.setAttribute('aria-valuenow', String(Math.round(wv)));
  wipe.setAttribute('aria-valuetext', `左侧 v1 占 ${Math.round(wv)}%`);
}
let cur = 0;
function sample(i) {
  const s = samples[i]; cur = i;
  [base, over].forEach((img, j) => {
    const url = new URL('./assets/' + s.images[j], import.meta.url).href;
    if (img.src !== url) img.src = url;
    if (!reduce) prepareContours(img);
  });
  root.querySelectorAll('[data-sample]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.sample === i)));
  const cell = (label, pair, extra = '') => `<div><span>${label}</span><b><s>${pair[0]}</s><u data-a="${pair[0]}" data-b="${pair[1]}">${pair[1]}</u>${extra}</b></div>`;
  stats.innerHTML = cell('F1', s.f1) + cell('找到的细胞核', s.matched, `<small> / ${s.ref}</small>`);
  wipe.classList.remove('hl-opening'); void wipe.offsetWidth; if (!reduce) wipe.classList.add('hl-opening');
  bloom();
}
function bloom() {
  setWipe(50);
  for (const im of [base, over]) {
    const go = () => ch === 1 && revealContours(im, { delay: 160 });
    if (im.complete && im.naturalWidth) go(); else im.addEventListener('load', go, { once: true });
  }
}
function countStats(id) {
  const cells = [...stats.querySelectorAll('u')];
  if (reduce) return;
  const t0 = performance.now() + 320, dur = 1000;
  cells.forEach(u => { u.textContent = u.dataset.a; u.parentElement.parentElement.classList.remove('settled'); });
  const tick = now => {
    if (id !== runId) { cells.forEach(u => u.textContent = u.dataset.b); return; }
    const p = Math.max(0, Math.min(1, (now - t0) / dur)), e = easeQ(p);
    for (const u of cells) {
      const a = parseFloat(u.dataset.a), b = parseFloat(u.dataset.b), dec = (u.dataset.b.split('.')[1] || '').length;
      u.textContent = (a + (b - a) * e).toFixed(dec);
    }
    if (p < 1 && ch === 1) requestAnimationFrame(tick);
    else cells.forEach(u => { u.textContent = u.dataset.b; u.parentElement.parentElement.classList.add('settled'); });
  };
  requestAnimationFrame(tick);
}
const fromEvent = e => { const r = wipe.getBoundingClientRect(); setWipe((e.clientX - r.left) / r.width * 100); };
wipe.addEventListener('pointerdown', e => { wipe.setPointerCapture(e.pointerId); wipe.classList.add('drag'); fromEvent(e); });
wipe.addEventListener('pointermove', e => { if (wipe.hasPointerCapture(e.pointerId)) fromEvent(e); });
wipe.addEventListener('pointerup', () => wipe.classList.remove('drag'));
wipe.addEventListener('keydown', e => {
  const step = e.shiftKey ? 10 : 2;
  if (e.key === 'ArrowLeft') { e.preventDefault(); setWipe(wv - step); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); setWipe(wv + step); }
  else if (e.key === 'Home') { e.preventDefault(); setWipe(0); }
  else if (e.key === 'End') { e.preventDefault(); setWipe(100); }
});
root.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => { if (+b.dataset.sample === cur) return; sample(+b.dataset.sample); countStats(runId); }));
wipe.addEventListener('lostpointercapture', () => wipe.classList.remove('drag'));
activate(0);
