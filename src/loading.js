// The loading list on the start page: the whole on the line of "Drive", the parts on the lines of the rows below it. When all is ready the words change in place and the line stays.
import { load } from './load.js';
import { chromium, POSTER } from './gate.js';
// the start of the drive as a picture, 16:10. The camera widens its view by the power .45 of the shape of the window (camera.js), so the picture has to be this much of the width to lie on the live view
const wide = a => (Math.max(.64, Math.min(2.56, a / 1.6)) ** -.45).toFixed(4);
const MB = n => (n / 1e6).toFixed(1);
export class Loading {
  constructor(root, L = load) { this.L = L; const menu = root.querySelector('.menu'), rows = root.querySelector('.rows.start'); this.bar = root.querySelector('.load');
    rows.insertAdjacentHTML('beforeend', `<div class="boot" aria-hidden="true"><p><b></b><small></small><i></i></p><ul>${L.parts.map(q => `<li>${q.name}<i></i></li>`).join('')}</ul></div>`);
    root.insertAdjacentHTML('afterbegin', `<div class="poster" aria-hidden="true"><img src="${POSTER}" alt=""><img src="${POSTER}" alt=""></div>`); const back = this.back = root.firstElementChild; this.size = () => back.style.setProperty('--k', wide(innerWidth / innerHeight)); this.size(); addEventListener('resize', this.size);
    back.lastElementChild.decode().then(() => back.classList.add('in'), () => back.remove()); // it comes when it comes; nothing waits for it
    if (!chromium()) menu.insertAdjacentHTML('beforeend', '<small class="note">Best in Chrome</small>');
    const $ = q => rows.querySelector('.boot ' + q); this.el = { p: $('b'), mb: $('small'), line: $('p i') }; this.li = [...rows.querySelectorAll('.boot li')].map(e => ({ e, line: e.lastElementChild }));
    this.draw(); this.timer = setInterval(() => this.draw(), 100); } // ten times a second at most, and only what has changed: a transform or a text
  draw() { const L = this.L, put = (o, k, v, f) => { if (o[k] !== v) { o[k] = v; f(v); } }, bar = p => `scaleX(${p.toFixed(3)})`, E = this.el, all = L.bytes >= L.total;
    put(E, 'v', Math.floor(L.p * 100 + 1e-6), v => { E.p.textContent = v + '\u202f%'; this.bar.setAttribute('aria-valuenow', v); }); put(E, 'b', all ? `${MB(L.total)} MB` : `${MB(L.bytes)} of ${MB(L.total)} MB`, v => E.mb.textContent = v); put(E, 't', bar(L.p), v => E.line.style.transform = v);
    L.parts.forEach((q, i) => { const o = this.li[i]; put(o, 's', q.p >= 1 ? 'done' : q.on ? 'on' : '', v => o.e.className = v); put(o, 't', bar(q.p), v => o.line.style.transform = v); }); }
  stop() { clearInterval(this.timer); }
  end() { this.stop(); this.L.finish(); this.draw(); const back = this.back, gone = () => { back.remove(); this.back = null; removeEventListener('resize', this.size); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return requestAnimationFrame(() => requestAnimationFrame(gone));
    requestAnimationFrame(() => requestAnimationFrame(() => { back.classList.remove('in'); setTimeout(gone, 900); })); } // two frames: the live view is there before the picture goes
}
