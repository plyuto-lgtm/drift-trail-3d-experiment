// The best laps. Every browser keeps its own in localStorage; the page's shared table adds those of everybody where it can be read. No DOM in here.
// The shared table (documents records/<id>) is read by everyone who is signed in and written by the owner only: for all others a lap stays in their browser, and nobody is told. What comes out of it is never trusted: valid() decides.
import { RECORDS } from './config.js';
export const PLACES = 20, NAME = 12;
const KEY = 'lastlight.records.v1', WAIT = 10000, FRESH = 60000; // ms: longest wait for the shared table, and how long what was read stays good
/* A name while it is typed: letters of any script, digits, space . _ - ; no letters that show nothing (Hangul fillers), and never a tower of accents over the next row. */
export const typed = s => [...String(s).normalize('NFC').replace(/[\u115f\u1160\u3164\uffa0]|[^\p{L}\p{M}\p{Nd} ._-]/gu, '').replace(/^[\s\p{M}]+/u, '').replace(/ {2,}/g, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1')].slice(0, NAME).join('');
export const named = s => typed(s).trim();
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b, int = (v, a, b) => num(v, a, b) && Number.isInteger(v);
/* A clean copy of a record, or null. The fields that are shown must fit; the others are only put right. */
export function valid(r, id = r?.id) {
  if (!r || typeof r !== 'object' || typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || !int(r.score, 0, 200000) || !num(r.time, 60, 7200) || typeof r.name !== 'string' || typeof r.c !== 'string' || !/^([A-Z]{2})?$/.test(r.c)) return null;
  return { id, name: named(r.name.slice(0, 200)), c: r.c, score: r.score, time: Math.round(r.time * 100) / 100, drifts: int(r.drifts, 0, 9999) ? r.drifts : 0, ...(int(r.drift, 0, 200000) && { drift: r.drift }), t: int(r.t, 0, 1e14) ? r.t : 0, build: typeof r.build === 'string' ? r.build.replace(/[^\w.-]/g, '').slice(0, 12) : '' };
}
export const order = (a, b) => b.score - a.score || a.time - b.time || a.t - b.t || (a.id < b.id ? -1 : 1); // more points, then the faster lap, then the older one
/* Several lists as one table. The same lap in two of them is one lap, and the later list is right about it. */
export const merge = (...lists) => [...new Map(lists.flat().map(r => [r.id, r])).values()].sort(order).slice(0, PLACES);
const clean = a => Array.isArray(a) ? a.map(r => valid(r)).filter(Boolean) : [];

export class Records {
  #laps = []; #far = []; #read = null; #at = -Infinity; #shut = false; #sent = ''; #line = Promise.resolve(); #me = ''; #mine = new Set(); #ticket = null; #world = false;
  /* url: the records server (server/worker.js). There the table holds one lap of everybody, the best. */
  constructor(url = RECORDS) { this.url = url; this.name = ''; this.last = ''; this.#load(); if (url && !this.#me) { this.#me = globalThis.crypto.randomUUID(); this.#save(); } }
  /* what another window of the game has stored in the meantime counts too; blocked storage: the laps live as long as the page */
  #load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (!o) return; this.#laps = merge(this.#laps, clean(o.laps)); if (typeof o.name === 'string') this.name = named(o.name); if (typeof o.last === 'string') this.last = o.last; if (/^[\w-]{16,40}$/.test(o.me)) this.#me = o.me; } catch { } }
  #save() { try { localStorage.setItem(KEY, JSON.stringify({ name: this.name, last: this.last, laps: this.#laps, ...(this.#me && { me: this.#me }) })); } catch { } }
  get best() { return this.#laps[0]?.score || 0; }                       // of this browser
  get top() { if (!this.#world) return merge(this.#far, this.#laps); const own = this.#laps[0], far = this.#far.filter(r => !this.mine(r.id)), sent = this.#far.find(r => this.mine(r.id)); return merge(far, [sent, own].filter(Boolean).sort(order).slice(0, 1)); }
  mine(id) { return this.#mine.has(id) || this.#laps.some(r => r.id === id); }
  place(id) { return this.top.findIndex(r => r.id === id) + 1; }         // 0: not in the table
  /* A lap begins: the server gives it a number, by which it knows later how long the lap can have taken. */
  begin() { if (!this.url) return; const k = this.#ticket = { id: '' }; this.#ask('/start', {}).then(o => { if (typeof o?.id === 'string') k.id = o.id; }, () => { }); }
  async #ask(path, body) { const r = await fetch(this.url + path, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(WAIT) }); if (!r.ok) throw new Error('records ' + r.status); return r.json(); }
  /* A finished lap {score, time, drifts, c, build}: its id. It is the newest lap even where it is not one of the best. */
  add(lap) {
    const r = valid({ name: '', c: '', t: Date.now(), ...lap, id: this.#ticket?.id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) }); if (r && this.#ticket?.id) this.#mine.add(r.id); this.#ticket = null; if (!r || !r.score) return '';
    this.#load(); r.name = this.name; this.last = r.id; this.#laps = merge(this.#laps, [r]); this.#save(); return r.id;
  }
  /* The player's name, and the name on this lap. The laps before keep theirs. */
  rename(id, s) { const name = named(s); this.#load(); this.name = name; this.#laps = this.#laps.map(r => r.id === id ? { ...r, name } : r); this.#save(); }

  /* ---- shared ---- */
  async #db() { try { return await globalThis.claude?.use?.('db') || null; } catch { return null; } }
  /* Reads the shared table; true when it is there. Never rejects and never takes longer than ten seconds, whatever the page around the game does. */
  read() {
    if (performance.now() - this.#at < FRESH) return Promise.resolve(true);
    return this.#read ||= new Promise(done => { let over = false; const end = v => { if (over) return; over = true; clearTimeout(w); this.#read = null; done(v); }, w = setTimeout(end, WAIT, false);
      if (this.url) return this.#ask('').then(o => { if (over) return; this.#far = clean(o.laps); this.#world = true; this.#at = performance.now(); end(true); }).catch(() => end(false));
      this.#db().then(db => db?.collection('records').orderBy('score', 'desc').limit(50).get()).then(s => { if (over || !s) return end(false); this.#far = s.docs.map(d => { try { return valid(d.data(), d.id); } catch { return null; } }).filter(Boolean); this.#at = performance.now(); end(true); }).catch(() => end(false)); });
  }
  /* Writes a lap of the table to the shared one: once, and once more only if it got another name. After a refusal nothing is tried again in this visit. */
  share(id) {
    const r = this.#laps.find(r => r.id === id), k = id + r?.name; if (!r || this.#shut || k === this.#sent || !this.place(id)) return this.#line; this.#sent = k;
    return this.#line = this.#line.then(async () => { if (this.#shut) return; if (this.url) { if (this.#mine.has(id)) try { const o = await this.#ask('', { id, player: this.#me, name: r.name, time: r.time, drift: r.drift, drifts: r.drifts, build: r.build }); this.#at = -Infinity; return o; } catch { } return; } try { await (await this.#db()).doc('records/' + id).set(r); this.#far = merge(this.#far, [r]); } catch { this.#shut = true; } });
  }
}
