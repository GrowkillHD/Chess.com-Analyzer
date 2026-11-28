/* core.js - helpers shared by every view (loaded before the views). */
const $ = id => document.getElementById(id);
const GL = { p: '♟︎', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }, MATE = 100000;
const CLS = { brill: ['Brilliant', '', '#07aca6'], great: ['Great Move', '', '#4d8db1'], best: ['Best Move', '', '#93c437'], exc: ['Excellent', '', '#94bd39'], good: ['Good', '', '#8db086'], book: ['Book', '', '#a88865'], inacc: ['Inaccuracy', '', '#f7c00d'], mist: ['Mistake', '', '#f48a02'], miss: ['Miss', '', '#f9644e'], blun: ['Blunder', '', '#de2221'] };
const RES = { win: ['Winner', 'win'], resign: ['Resigned', 'resign'], abandon: ['Abandoned', 'resign'], time: ['Lost on time', 'time'], mate: ['Checkmated', 'mate'], draw: ['Draw', 'draw'] };
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const mk = m => ({ from: m.from, to: m.to, promotion: m.promotion });
const wp = Review.wp;
const ico = (k, cls) => `<svg class="ci ${cls || ''}" viewBox="0 0 24 24" role="img" aria-label="${CLS[k][0]}"><use href="#i-${k}"/></svg>`;
const rb = k => `<svg class="ci" viewBox="0 0 24 24" role="img" aria-label="${RES[k][0]}"><use href="#i-${RES[k][1]}"/></svg>`;
function fmt(cp) {
  if (Math.abs(cp) > MATE - 200) { const n = Math.ceil((MATE - Math.abs(cp)) / 2); return (cp > 0 ? '' : '-') + 'M' + Math.max(n, 0); }
  const v = (cp / 100).toFixed(2); return cp > 0 ? '+' + v : v;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  json(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
};
const PIECE_FIG = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
/* "Nf3" -> <figurine>f3 (chess.com shows piece pictures instead of letters) */
function figSan(san, color) {
  const m = /^([KQRBN])(.*)$/.exec(san);
  return m ? `<span class="fg ${color === 'w' ? 'w' : 'k'}">${window.Pieces ? Pieces.html(color === 'w' ? 'w' : 'b', m[1].toLowerCase()) : PIECE_FIG[m[1]]}</span>${esc(m[2])}` : esc(san);
}

/* ---------- sounds (synthesised with Web Audio) ---------- */
let AC = null, muted = store.get('cc_mute', '0') === '1', noiseBuf = null;
function audioCtx() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (AC.state === 'suspended') AC.resume(); return AC;
}
function thock(c, out, t, vol, freq, dur, low) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) { const n = Math.floor(c.sampleRate * .25); noiseBuf = c.createBuffer(1, n, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = .9;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + .002); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(bp); bp.connect(g); g.connect(out); s.start(t); s.stop(t + dur + .03);
  const o = c.createOscillator(), og = c.createGain(); o.type = 'sine';
  o.frequency.setValueAtTime(low, t); o.frequency.exponentialRampToValueAtTime(low * .5, t + dur);
  og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(vol * .8, t + .003); og.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(og); og.connect(out); o.start(t); o.stop(t + dur + .03);
}
function tone(c, out, t, f, vol, dur, type) {
  const o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .03);
}
function synth(c, out, kind, t) {
  if (kind === 'capture' || kind === 'check') { thock(c, out, t, .95, 1700, .09, 170); thock(c, out, t + .03, .5, 900, .06, 120); }
  else if (kind === 'castle') { thock(c, out, t, .6, 1100, .07, 210); thock(c, out, t + .12, .6, 1000, .07, 190); }
  else if (kind === 'end') { tone(c, out, t, 392, .22, .7); tone(c, out, t, 587, .15, .7); tone(c, out, t + .14, 784, .1, .55); }
  else if (kind === 'good') { tone(c, out, t, 660, .16, .16); tone(c, out, t + .1, 880, .16, .22); }
  else if (kind === 'bad') { tone(c, out, t, 300, .2, .22, 'triangle'); tone(c, out, t + .12, 220, .2, .3, 'triangle'); }
  else thock(c, out, t, .6, 1100, .07, 210);
  if (kind === 'check') tone(c, out, t + .05, 1318, .1, .25, 'triangle');
  if (kind === 'promote') { thock(c, out, t, .6, 1100, .07, 210); tone(c, out, t + .06, 660, .12, .16); tone(c, out, t + .14, 990, .12, .2); }
}
function playSound(kind) {
  if (muted) return; const c = audioCtx(); if (!c) return;
  const out = c.createGain(); out.gain.value = .8; out.connect(c.destination);
  synth(c, out, kind, c.currentTime + .005);
}
function moveKind(m) {
  if (/[#+]$/.test(m.san)) return 'check';
  if (m.flags.includes('p')) return 'promote';
  if (/[kq]/.test(m.flags)) return 'castle';
  if (/[ce]/.test(m.flags)) return 'capture';
  return 'move';
}
function setMuted(v) {
  muted = v; store.set('cc_mute', v ? '1' : '0');
  document.querySelectorAll('[data-mute]').forEach(b => { b.innerHTML = window.UIIcons ? (muted ? UIIcons.soundOff : UIIcons.sound) : (muted ? '🔇' : '🔊'); b.classList.toggle('is-muted', !!muted); b.title = muted ? 'Sound off (click to turn on)' : 'Sound on (click to turn off)'; });
  if (!muted) playSound('move');
}
window.playSound = playSound; window.moveKind = moveKind;

/* ---------- chess.com profile pictures ---------- */
window.AV = {};
const noPic = u => !u || /noavatar/i.test(u);
function avatarOf(name) {                    // -> Promise<url or ''> (cached, never throws)
  if (!name || !/^[\w-]{3,25}$/.test(name)) return Promise.resolve('');
  const k = name.toLowerCase(); if (k in AV) return Promise.resolve(AV[k]);
  AV[k] = '';
  return fetch('https://api.chess.com/pub/player/' + encodeURIComponent(k)).then(r => r.ok ? r.json() : {}).then(j => (AV[k] = j.avatar || '')).catch(() => '');
}

/* ---------- views ---------- */
const Views = {};
let curView = null;
function showView(name) {
  if (!Views[name]) return;
  if (curView && curView !== name && Views[curView].onHide) Views[curView].onHide();
  curView = name;
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + name);
  document.querySelectorAll('.ni').forEach(b => b.classList.toggle('on', b.dataset.v === name));
  store.set('cc_view', name);
  if (Views[name].onShow) Views[name].onShow();
}
