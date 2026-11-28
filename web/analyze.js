/* analyze.js - the Analyze view: load a game, run Stockfish 19 on every position, score it, and coach it. */
(function () {
  'use strict';
  let hist = [], fens = [new Chess().fen()], info = [], stats = [], cur = 0, flip = false, hdr = {}, clk = [], spent = [], base = null;
  let R = null, preview = false, keys = [], jmp = null, running = false;
  const board = new CCBoard($('aboard'), {});
  const DOTS = { brill: 1, great: 1, book: 1, inacc: 1, mist: 1, miss: 1, blun: 1 };
  const ERR = { inacc: 1, mist: 1, miss: 1, blun: 1 };

  const msg = (t, bad) => { const m = $('msg'); m.textContent = t; m.classList.toggle('bad', !!bad); };
  const ft = v => { v = Math.max(0, v); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), x = v % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(x)).padStart(2, '0')}` : v < 10 ? `${m}:0${x.toFixed(1)}` : `${m}:${String(Math.floor(x)).padStart(2, '0')}`; };
  const fs = v => v < 60 ? v.toFixed(1) + 's' : Math.floor(v / 60) + 'm' + String(Math.round(v % 60)).padStart(2, '0') + 's';
  const prog = n => { const N = fens.length; msg('Analyzing position ' + n + ' of ' + N + '…'); $('pbar').style.width = (n / N * 100) + '%'; if (n === 1 || n % 4 === 0) render(); };
  const ctx = () => ({ hist, fens, info, stats, hdr, me: meColor(), acc: R ? R.acc : null, spent, clk });
  function meColor() {
    const u = (store.get('cc_user', '') || '').toLowerCase(); if (!u) return null;
    const w = (hdr.White || '').toLowerCase(), b = (hdr.Black || '').toLowerCase();
    return w === u ? 'w' : b === u ? 'b' : null;
  }

  /* ---------- sacrifice detector (for Brilliant) ---------- */
  function sacrifice(i) {
    const m = hist[i]; if (m.piece === 'p' || m.piece === 'k') return false;
    const mine = VAL[m.piece], gain = m.captured ? VAL[m.captured] : 0; if (mine < 300 || gain >= mine) return false;
    const g = new Chess(fens[i + 1]);
    return g.moves({ verbose: true }).filter(x => x.to === m.to).some(c => { g.move(mk(c)); const rec = g.moves({ verbose: true }).some(x => x.to === m.to); g.undo(); return mine - gain - (rec ? VAL[c.piece] : 0) >= 200; });
  }

  /* ---------- Stockfish, fixed depth on every position (no weaker fallback engine) ---------- */
  function sfAll(d) {
    return new Promise(resolve => {
      if (location.protocol === 'file:') { resolve({ ok: false, err: 'The page was opened as a plain file, so the browser blocks Stockfish. Start it with start.bat (Windows) or start.sh (Mac/Linux) and use http://localhost:8000.' }); return; }
      const N = fens.length, hc = navigator.hardwareConcurrency || 2, nW = Math.max(1, Math.min(6, hc >= 4 ? hc - 1 : hc, N));
      const cap = d <= 12 ? 3000 : d <= 16 ? 8000 : 20000;
      let ws = [], next = 0, done = 0, finished = false, boot = 0;
      const finish = r => { if (finished) return; finished = true; clearTimeout(boot); ws.forEach(w => { clearTimeout(w.t1); clearTimeout(w.t2); try { w.terminate(); } catch (e) { } }); resolve(r); };
      try { ws = Array.from({ length: nW }, () => new Worker('stockfish-19-lite-single.js')); }
      catch (e) { finish({ ok: false, err: 'Could not start the Stockfish worker (' + (e && e.message || e) + '). Open the page through http://localhost:8000, not by double-clicking index.html.' }); return; }
      boot = setTimeout(() => { if (done === 0) finish({ ok: false, err: 'Stockfish did not answer within 40 seconds. Check that stockfish-19-lite-single.js and stockfish-19-lite-single.wasm are in the same folder as index.html, then reload with Ctrl+F5.' }); }, 40000);
      const toW = (l, sg) => sg * (l.t === 'cp' ? l.v : (l.v > 0 ? 1 : -1) * (MATE - 2 * Math.abs(l.v)));
      ws.forEach(w => {
        let cu = -1, lines = {}, ready = false;
        const feed = () => {
          while (next < N && !finished) {
            const i = next++, g = new Chess(fens[i]), sg = g.turn() === 'w' ? 1 : -1;
            if (!g.moves().length) { info[i] = { score: g.in_check() ? -sg * MATE : 0, best: null, alt: null }; prog(++done); if (done === N) { finish({ ok: true, threads: nW }); return; } continue; }
            cu = i; lines = {};
            w.postMessage('position fen ' + fens[i]); w.postMessage('go depth ' + d);
            w.t1 = setTimeout(() => w.postMessage('stop'), cap);
            w.t2 = setTimeout(() => finish({ ok: false, err: 'Stockfish stopped responding on position ' + (i + 1) + '.' }), cap + 10000);
            return;
          }
        };
        w.onerror = e => finish({ ok: false, err: 'Stockfish failed to load' + (e && e.message ? ' (' + e.message + ')' : '') + '. Make sure the page is opened through http://localhost:8000 and the .js and .wasm files sit next to index.html.' });
        w.onmessage = e => {
          const s = typeof e.data === 'string' ? e.data : '';
          if (s === 'uciok') { w.postMessage('setoption name Hash value 16'); w.postMessage('setoption name MultiPV value 2'); w.postMessage('isready'); }
          else if (s === 'readyok') { if (!ready) { ready = true; feed(); } }
          else if (s.startsWith('info') && s.includes(' pv ') && !/ (lower|upper)bound/.test(s)) {
            const sc = /score (cp|mate) (-?\d+)/.exec(s), mp = /multipv (\d+)/.exec(s), pv = / pv (\S+)/.exec(s);
            if (sc) lines[mp ? +mp[1] : 1] = { t: sc[1], v: +sc[2], mv: pv ? pv[1] : null };
          } else if (s.startsWith('bestmove') && cu >= 0 && !finished) {
            clearTimeout(w.t1); clearTimeout(w.t2);
            const g = new Chess(fens[cu]), sg = g.turn() === 'w' ? 1 : -1, u = s.split(' ')[1];
            if (!lines[1] || !u || u === '(none)') { finish({ ok: false, err: 'Stockfish returned no evaluation for position ' + (cu + 1) + '.' }); return; }
            const mv = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), l2 = lines[2];
            info[cu] = { score: toW(lines[1], sg), best: mv ? { from: mv.from, to: mv.to, san: mv.san } : null, alt: l2 && l2.mv ? { score: toW(l2, sg), from: l2.mv.slice(0, 2), to: l2.mv.slice(2, 4) } : null };
            prog(++done);
            if (done === N) finish({ ok: true, threads: nW }); else feed();
          }
        };
        w.postMessage('uci');
      });
    });
  }

  /* ---------- loading ---------- */
  function parse() {
    const c = new Chess();
    if (!c.load_pgn($('pgn').value.trim(), { sloppy: true })) { msg('Could not read that PGN.', true); return false; }
    hdr = c.header(); const fen = hdr.FEN, h = c.history({ verbose: true }), r = fen ? new Chess(fen) : new Chess();
    fens = [r.fen()]; for (const m of h) { r.move(mk(m)); fens.push(r.fen()); }
    hist = h; info = []; stats = []; R = null; cur = 0; preview = false; keys = []; jmp = null; parseClk(); return true;
  }
  function parseClk() {
    const t = $('pgn').value, a = [], re = /\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]/g; let m;
    while ((m = re.exec(t))) a.push((+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]);
    const mm = /^(\d+)(?:\+(\d+))?$/.exec(String(hdr.TimeControl || ''));
    base = mm ? +mm[1] : null; const inc = mm && mm[2] ? +mm[2] : 0;
    clk = hist.length ? a.slice(0, hist.length) : [];
    spent = clk.map((c, i) => { const prev = i >= 2 ? clk[i - 2] : base; return prev == null ? null : Math.max(0, prev - c + inc); });
  }
  async function fetchGamePgn(kind, id) {
    const J = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); };
    const find = async urls => { for (const u of urls) { try { const g = ((await J(u)).games || []).find(x => x.url && x.url.endsWith('/' + id)); if (g && g.pgn) return g.pgn; } catch (e) { } } return null; };
    let names = [], months = [];
    try {
      const d = await J('https://www.chess.com/callback/' + kind + '/game/' + id), h = (d.game && d.game.pgnHeaders) || {};
      names = [h.White, h.Black].filter(Boolean);
      const dt = String(h.Date || '').split('.').map(Number);
      if (dt.length >= 2 && dt[0]) { const [y, m] = dt; months = [[y, m], [m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1], [m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1]].map(([a, b]) => a + '/' + String(b).padStart(2, '0')); }
    } catch (e) { }
    const u = $('cu').value.trim(); if (u) names.push(u);
    for (const n of [...new Set(names.map(x => x.toLowerCase()))]) {
      const b = 'https://api.chess.com/pub/player/' + encodeURIComponent(n) + '/games/';
      let p = await find(months.map(m => b + m)); if (p) return p;
      try { const ar = (await J(b + 'archives')).archives || []; p = await find(ar.slice(-36).reverse()); if (p) return p; } catch (e) { }
    }
    return null;
  }
  async function resolveInput() {
    const v = $('pgn').value.trim();
    if (!v) { msg('Paste a chess.com game link or a PGN first.'); return false; }
    const m = /^https?:\/\/\S+$/.test(v) && /chess\.com\/(?:game\/)?(live|daily)\/(?:game\/)?(\d+)/i.exec(v);
    if (/^https?:\/\//.test(v) && !m) { msg('That link is not a chess.com game link.', true); return false; }
    if (!m) return true;
    msg('Finding the game on chess.com…');
    try {
      const pgn = await fetchGamePgn(m[1].toLowerCase(), m[2]);
      if (!pgn) { msg('Could not find that game. Type your chess.com username in the box above, then press Analyze again.', true); return false; }
      $('pgn').value = pgn;
      const bl = (/\[Black "([^"]+)"/.exec(pgn) || [])[1], u = $('cu').value.trim().toLowerCase();
      flip = !!(u && bl && bl.toLowerCase() === u);
      return true;
    } catch (e) { msg('Could not reach chess.com. Links work in the downloadable version (run through localhost), not on the hosted page.', true); return false; }
  }

  async function analyze() {
    if (running) return;
    if (!(await resolveInput())) return;
    if (!parse()) return;
    const u = (store.get('cc_user', '') || '').toLowerCase(); if (u && (hdr.Black || '').toLowerCase() === u) flip = true; else if (u && (hdr.White || '').toLowerCase() === u) flip = false;
    { const mn = [hdr.White, hdr.Black].find(n => n && u && n.toLowerCase() === u); if (mn && window.setMeUser && $('mname').textContent !== mn) setMeUser(mn); }
    for (const w of [true, false]) { const n = hdr[w ? 'White' : 'Black']; if (noPic(hdr[w ? 'WhiteUrl' : 'BlackUrl'])) avatarOf(n).then(() => players()); }
    running = true; setNavLock(true);
    const d = +$('depth').value; $('go').disabled = true; $('pbar').style.width = '0'; msg('Starting Stockfish 19…');
    info = []; stats = []; tab('coach'); render();
    const r = await sfAll(d);
    running = false; setNavLock(false); $('go').disabled = false;
    if (!r.ok) { info = []; stats = []; ['accw', 'accb', 'elw', 'elb'].forEach(x => $(x).textContent = '–'); $('cnt').innerHTML = ''; $('pbar').style.width = '0'; msg('Analysis stopped. ' + r.err, true); render(); return; }
    R = Review.scoreGame(hist, info, { sacrifice, isBook: i => Coach.inBook(hist, i) });
    stats = R.stats; keys = Coach.keyMoments(ctx());
    const f1 = v => v == null ? '–' : v.toFixed(1);
    $('accw').textContent = f1(R.acc.w); $('accb').textContent = f1(R.acc.b);
    $('elw').textContent = R.elo.w ?? '–'; $('elb').textContent = R.elo.b ?? '–';
    $('cnt').innerHTML = ['brill', 'great', 'best', 'exc', 'good', 'book', 'inacc', 'mist', 'miss', 'blun'].map(k => { const nw = R.cnt.w[k] || 0, nb = R.cnt.b[k] || 0, c = CLS[k][2]; return `<div class="gr cr${nw + nb ? '' : ' z'}" data-k="${k}" title="Click to jump to each ${CLS[k][0]}"><span class="lb" data-side="a">${CLS[k][0]}</span><b data-side="w" class="${nw ? '' : 'z'}" style="color:${c}">${nw}</b>${ico(k, 'bi')}<b data-side="b" class="${nb ? '' : 'z'}" style="color:${c}">${nb}</b></div>`; }).join('');
    $('engname').textContent = 'Stockfish 19 · depth ' + d + ' · ' + r.threads + (r.threads > 1 ? ' threads' : ' thread');
    $('pbar').style.width = '100%';
    msg('Analysis complete' + (clk.length ? ' · clock times loaded' : ' · no clock times in this PGN') + '.');
    tab('coach'); render(); playSound('end');
  }

  /* ---------- rendering ---------- */
  const avatarHtml = (w, pawn) => { const n = hdr[w ? 'White' : 'Black'], u = hdr[w ? 'WhiteUrl' : 'BlackUrl'], pic = !noPic(u) ? u : (n ? AV[n.toLowerCase()] || '' : ''); return (pic ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '') + `<span style="color:${pawn}">♟︎</span>`; };
  function clockFor(w) {
    if (!clk.length) return '–';
    let v = base; for (let i = cur - 1; i >= 0; i--) if ((hist[i].color === 'w') === w && clk[i] != null) { v = clk[i]; break; }
    return v == null ? '–' : ft(v);
  }
  function players() {
    const turn = new Chess(fens[cur]).turn();
    const row = c => {
      const w = c === 'w', n = hdr[w ? 'White' : 'Black'], e = hdr[w ? 'WhiteElo' : 'BlackElo'], t = hdr[w ? 'WhiteTitle' : 'BlackTitle'];
      const named = n && n !== '?', fresh = !named && !hist.length;
      const name = named ? n : fresh ? (w ? 'You' : 'Opponent') : (w ? 'White' : 'Black');
      return `<span class="av">${avatarHtml(w, w ? '#fff' : '#1d1d1d')}</span><span class="nm">${t ? `<u>${esc(t)}</u>` : ''}${esc(name)}${e && e !== '?' ? ` <span class="rt">(${esc(e)})</span>` : fresh ? ` <span class="rt">(${w ? 'White' : 'Black'})</span>` : ''}</span><span class="clk${turn === c && cur < fens.length - 1 ? ' run' : ''}" title="Time remaining">${clockFor(w)}</span>`;
    };
    $('ptop').innerHTML = row(flip ? 'w' : 'b'); $('pbot').innerHTML = row(flip ? 'b' : 'w');
    const pn = w => { const n = hdr[w ? 'White' : 'Black']; return n && n !== '?' ? n : (w ? 'White' : 'Black'); };
    $('nw').textContent = pn(true); $('nb').textContent = pn(false); $('avw').innerHTML = avatarHtml(true, '#fff'); $('avb').innerHTML = avatarHtml(false, '#1d1d1d');
  }
  function gameResult() {
    const r = hdr.Result, t = String(hdr.Termination || '').toLowerCase();
    if (!hist.length || !r || r === '*') return null;
    if (r === '1/2-1/2' || r === '½-½') return { w: 'draw', b: 'draw' };
    const win = r === '1-0' ? 'w' : r === '0-1' ? 'b' : null; if (!win) return null;
    const why = /#$/.test(hist[hist.length - 1].san) || /checkmate/.test(t) ? 'mate' : /time|clock/.test(t) ? 'time' : /abandon/.test(t) ? 'abandon' : 'resign';
    return { [win]: 'win', [win === 'w' ? 'b' : 'w']: why };
  }
  function kingSq(bd, c) { for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const p = bd[r][f]; if (p && p.type === 'k' && p.color === c) return 'abcdefgh'[f] + (8 - r); } return null; }

  function paintBar(score) {
    const bar = $('bar'), w = wp(score); $('barw').style.height = w + '%';
    bar.style.flexDirection = flip ? 'column-reverse' : 'column';
    const lab = $('barlab'); lab.textContent = fmt(score);
    const atBottom = (score >= 0) !== flip;
    lab.style.cssText = (atBottom ? 'bottom:0' : 'top:0') + ';color:' + (score >= 0 ? '#222' : '#fff');
  }
  function render() {
    players();
    const pv = preview && cur > 0, showIdx = pv ? cur - 1 : cur, fen = fens[showIdx];
    const lm = showIdx > 0 ? hist[showIdx - 1] : null, st = !pv && cur > 0 && stats[cur - 1];
    const badges = {};
    if (st && lm) badges[lm.to] = { html: ico(st.k) };
    const rs = !pv && cur === fens.length - 1 ? gameResult() : null;
    if (rs) { const bd = new Chess(fen).board(); for (const c of ['w', 'b']) { const sq = rs[c] && kingSq(bd, c); if (sq) badges[sq] = { html: rb(rs[c]), cls: 'res' }; } }
    const inf = pv ? info[cur - 1] : info[cur], arrows = [];
    if (inf && inf.best) arrows.push({ from: inf.best.from, to: inf.best.to, color: '#81b64c' });
    board.set(fen, { last: lm ? [lm.from, lm.to] : null, flip, badges, arrows });
    if (inf) { $('ev').textContent = fmt(inf.score); $('ev').className = 'evbox' + (inf.score < 0 ? ' neg' : ''); paintBar(inf.score); $('best').textContent = inf.best ? 'Best: ' + inf.best.san : (cur === fens.length - 1 && hist.length ? 'Game over' : '–'); }
    else { $('best').textContent = running ? 'Analyzing…' : 'Load a game to start'; }
    const op = Coach.opening(hist, Math.max(-1, showIdx - 1));
    $('opn').innerHTML = showIdx === 0 ? 'Starting position' : op.name ? `<span class="eco">${op.eco || ''}</span><b>${esc(op.name)}</b>` : (Coach.inBook(hist, showIdx - 1) ? 'Opening theory' : 'Out of book');
    paintCoach(rs);
    $('p-coach').classList.toggle('has-data', stats.length > 0); renderOpenings();
    document.querySelectorAll('#cnt .cr').forEach(r => r.classList.toggle('on', !!st && r.dataset.k === st.k));
    renderMoves(); renderGraph();
  }
  function paintCoach(rs) {
    let title = '', text = '', kind = null, ev = null, best = null;
    if (!hist.length) { title = 'Welcome!'; text = window.matchMedia && window.matchMedia('(max-width: 899px)').matches ? 'Tap PGN, load a game or paste one, then press Analyze. I’ll walk you through every move.' : 'Open the Load game tab, pick one of your chess.com games (or paste a PGN) and press Analyze. I will walk you through every move.'; }
    else if (!stats.length) { title = running ? 'Analyzing…' : 'Ready'; text = running ? 'Stockfish is checking every position. This only takes a moment.' : 'Press Analyze and I will explain the game.'; }
    else if (preview && cur > 0) { const i = info[cur - 1]; title = (i && i.best ? i.best.san : 'That') + ' was the best move'; text = 'This is the position before your move. Press “Back to game” to continue.'; kind = 'best'; }
    else if (cur === 0) { const s = Coach.summary(ctx()); title = s.title; text = s.text; }
    else { const c = Coach.say(cur - 1, ctx()); title = c.title; text = c.text; kind = c.kind; ev = c.eval; best = c.best; }
    if (rs && !preview && cur === fens.length - 1 && stats.length) { const t = hdr.Termination; text += ' Game over — ' + (t && t !== '?' ? t : rs.w === 'draw' ? 'a draw' : (rs.w === 'win' ? 'White' : 'Black') + ' won') + '.'; }
    $('cico').innerHTML = kind && CLS[kind] ? ico(kind) : '';
    $('chead').textContent = title; $('ctext').textContent = text;
    const e = $('cev'); if (ev != null && stats.length) { e.hidden = false; e.textContent = fmt(ev); e.className = 'cev' + (ev >= 0 ? ' pos' : ''); } else e.hidden = true;
    const showBest = stats.length && cur > 0 && (ERR[stats[cur - 1] && stats[cur - 1].k] || preview) && info[cur - 1] && info[cur - 1].best;
    $('cbtns').hidden = !stats.length; const opnRow = document.querySelector('.opn'); if (opnRow) opnRow.classList.toggle('noact', !stats.length);
    $('cBest').hidden = !showBest; $('cBest').innerHTML = window.UIIcons ? UIIcons.label(preview ? 'undo' : 'bulb', preview ? 'Back to game' : 'Best move') : (preview ? 'Back to game' : 'Best move'); $('cBest').classList.toggle('on', preview);
  }
  /* Which opening each side reached: the last named opening position that appeared after one of that side's moves. */
  function renderOpenings() {
    const box = $('aopen'); if (!box) return;
    const key = hist.map(m => m.san).join(' ') + '|' + stats.length;
    if (box.dataset.k === key) return; box.dataset.k = key;
    if (!hist.length) { box.innerHTML = ''; return; }
    const upTo = n => { let s = ''; for (let i = 0; i <= n; i++) s += (hist[i].color === 'w' ? (Math.floor(i / 2) + 1) + '. ' : (i === 0 ? '1… ' : '')) + hist[i].san + ' '; return s.trim(); };
    const card = color => {
      let last = null, at = -1, first = -1;
      hist.forEach((m, i) => { if (m.color !== color) return; const o = Coach.opening(hist, i); if (o.name) { if (!last || last.name !== o.name) first = i; last = o; at = i; } });
      const who = hdr[color === 'w' ? 'White' : 'Black']; const nm = who && who !== '?' ? who : '';
      const book = stats.filter((s, i) => s && s.k === 'book' && hist[i].color === color).length;
      let body;
      if (!last) body = '<div class="op-meta">No named opening was reached.</div>';
      else body = `<div class="op-name"><span class="eco">${esc(last.eco || '')}</span><b>${esc(last.name)}</b></div>` +
        `<div class="op-meta">First reached on move ${Math.floor(first / 2) + 1}${stats.length ? ' · ' + book + ' book move' + (book === 1 ? '' : 's') : ''}</div>` +
        `<div class="op-line">${esc(upTo(first))}</div>`;
      return `<div class="op-card"><div class="op-who"><i class="dot ${color}"></i><span>${color === 'w' ? 'White' : 'Black'}</span>${nm ? `<small>${esc(nm)}</small>` : ''}</div>${body}</div>`;
    };
    box.innerHTML = '<div class="sec-title">Openings played</div>' + card('w') + card('b');
  }
  function renderMoves() {
    let h = '';
    for (let i = 0; i < hist.length; i += 2) {
      h += `<div class="n">${i / 2 + 1}.</div>`;
      for (let j = i; j < i + 2; j++) {
        if (!hist[j]) { h += '<div></div>'; continue; }
        const s = stats[j], c = s && CLS[s.k];
        h += `<button class="${cur === j + 1 ? 'on' : ''}" data-i="${j + 1}">${c ? ico(s.k, 'ic') : ''}${figSan(hist[j].san, hist[j].color)}${spent[j] != null ? `<span class="tm">${fs(spent[j])}</span>` : ''}</button>`;
      }
    }
    const el = $('moves'); el.innerHTML = h || '<div class="empty">No game loaded yet.</div>';
    const on = el.querySelector('.on'); if (on) { const top = on.offsetTop, bottom = top + on.offsetHeight; if (top < el.scrollTop) el.scrollTop = top; else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight; }
  }
  function renderGraph() {
    const svg = $('graph'), done = info.filter(Boolean).length;
    svg.toggleAttribute('hidden', done < 2); if (done < 2) return;
    const W = Math.max(100, svg.clientWidth || 400), H = Math.max(30, svg.clientHeight || 64), n = fens.length - 1;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const X = i => n ? i / n * W : 0, Y = s => H - wp(s) / 100 * H;
    const pts = info.map((x, i) => x ? [X(i), Y(x.score)] : null).filter(Boolean);
    const line = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    let dots = '', ring = '';
    stats.forEach((s, i) => {
      if (!DOTS[s.k] || !info[i + 1]) return;
      const cx = Math.min(W - 5, Math.max(5, X(i + 1))), cy = Math.min(H - 5, Math.max(5, Y(info[i + 1].score))), on = cur === i + 1;
      dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${on ? 5.2 : 3.6}" fill="${CLS[s.k][2]}" stroke="${on ? '#fff' : '#262522'}" stroke-width="${on ? 1.6 : 1.1}"/>`;
    });
    const cx = X(cur);
    svg.innerHTML = `<rect width="${W}" height="${H}" fill="#4a4745" rx="4"/><polygon points="0,${H} ${line} ${pts[pts.length - 1][0].toFixed(1)},${H}" fill="#f2f2f2"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8d8a86" stroke-width=".8"/><line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="0" y2="${H}" stroke="#81b64c" stroke-width="1.6" opacity=".9"/>${dots}`;
  }

  /* ---------- navigation ---------- */
  function stepSound(prev) {
    if (cur > prev && cur > 0) { playSound(moveKind(hist[cur - 1])); if (cur === fens.length - 1 && hist.length) setTimeout(() => playSound('end'), 220); }
    else playSound('move');
  }
  /* While Stockfish is still working the game can't be stepped through: buttons look locked and show a short notice. */
  let waitTimer = null;
  function setNavLock(on) {
    ['b0', 'b1', 'b2', 'b3'].forEach(id => { const b = $(id); if (b) { b.classList.toggle('locked', on); b.setAttribute('aria-disabled', on ? 'true' : 'false'); } });
    if (!on) hideWait();
  }
  function waitToast() {
    let t = document.getElementById('waitToast');
    if (!t) {
      t = document.createElement('div'); t.id = 'waitToast'; t.className = 'wait-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
      t.innerHTML = '<span class="wt-spin" aria-hidden="true"></span><div class="wt-body"><b>Still analyzing your game</b><span id="wtMsg">Please wait…</span></div><i class="wt-bar" aria-hidden="true"></i>';
      document.body.appendChild(t);
    }
    return t;
  }
  function showWait() {
    const t = waitToast(), m = $('msg') ? $('msg').textContent.trim() : '';
    document.getElementById('wtMsg').textContent = (m || 'Please wait…') + ' You can move through the game once it finishes.';
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    clearTimeout(waitTimer); waitTimer = setTimeout(hideWait, 3000);
  }
  function hideWait() { clearTimeout(waitTimer); const t = document.getElementById('waitToast'); if (t) t.classList.remove('show'); }
  const guarded = fn => () => { if (running) { showWait(); return; } fn(); };

  function go(i) { const prev = cur; cur = Math.max(0, Math.min(fens.length - 1, i)); if (cur !== prev) preview = false; render(); if (cur !== prev) stepSound(prev); }
  function jumpClass(k, side) {
    const idx = []; hist.forEach((m, i) => { if (stats[i] && stats[i].k === k && (side === 'a' || m.color === side)) idx.push(i + 1); });
    if (!idx.length) return;
    const at = idx.indexOf(cur), t = at >= 0 ? idx[(at + 1) % idx.length] : idx[0];
    go(t); msg(CLS[k][0] + ' ' + (idx.indexOf(t) + 1) + ' of ' + idx.length + (side === 'a' ? '' : side === 'w' ? ' (White)' : ' (Black)') + ' · ' + hist[t - 1].san);
  }
  function nextKey() {
    if (!keys.length) return;
    const n = keys.find(i => i + 1 > cur); go((n != null ? n : keys[0]) + 1);
    const s = stats[cur - 1]; msg('Key moment: ' + hist[cur - 1].san + ' — ' + (s ? CLS[s.k][0] : ''));
  }
  function tab(t) {
    document.querySelectorAll('#aright .tab').forEach(x => x.classList.toggle('on', x.dataset.t === t));
    document.querySelectorAll('#aright .pane').forEach(p => p.hidden = p.id !== 'p-' + t);
    if (t === 'rv' || t === 'an') renderGraph();
  }

  /* ---------- chess.com game list ---------- */
  async function loadGames() {
    const u = $('cu').value.trim().toLowerCase(), box = $('glist'); if (!u) return;
    store.set('cc_user', u); if (window.setMeUser) setMeUser(u);
    box.innerHTML = '<div class="msg" style="padding:10px">Loading games…</div>';
    try {
      const ar = (await (await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(u) + '/games/archives')).json()).archives;
      if (!ar || !ar.length) { box.innerHTML = '<div class="msg" style="padding:10px">No games found for that username.</div>'; return; }
      let games = [];
      for (const url of ar.slice(-4).reverse()) { const d = await (await fetch(url)).json(); games = games.concat((d.games || []).filter(g => g.pgn && g.rules === 'chess').reverse()); if (games.length >= 30) break; }
      games = games.slice(0, 30);
      box.innerHTML = games.map((g, i) => {
        const me = g.white.username.toLowerCase() === u ? g.white : g.black, op = me === g.white ? g.black : g.white;
        const res = me.result === 'win' ? 'win' : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(me.result) ? 'draw' : 'loss';
        const col = { win: '#81b64c', draw: '#9a9893', loss: '#ca3431' }[res];
        return `<button data-i="${i}"><i class="r" style="background:${col}"></i><span>vs <b>${esc(op.username)}</b> (${op.rating})</span><span class="t">${g.time_class} · ${new Date(g.end_time * 1000).toLocaleDateString()}</span></button>`;
      }).join('') || '<div class="msg" style="padding:10px">No standard games in the last months.</div>';
      box.querySelectorAll('button').forEach(b => b.onclick = () => { const g = games[+b.dataset.i]; $('pgn').value = g.pgn; flip = g.black.username.toLowerCase() === u; analyze(); });
    } catch (e) { box.innerHTML = '<div class="msg" style="padding:10px">Could not reach chess.com from here. This works in the downloadable version (run through localhost), not on the hosted page.</div>'; }
  }

  /* ---------- events ---------- */
  $('b0').onclick = guarded(() => go(0)); $('b1').onclick = guarded(() => go(cur - 1)); $('b2').onclick = guarded(() => go(cur + 1)); $('b3').onclick = guarded(() => go(fens.length - 1));
  $('bf').onclick = () => { flip = !flip; render(); };
  $('go').onclick = analyze;
  $('cl').onclick = loadGames; $('cu').addEventListener('keydown', e => { if (e.key === 'Enter') loadGames(); });
  $('cu').value = store.get('cc_user', '');
  $('pgn').placeholder = 'Paste a chess.com game link or a PGN here';
  $('pgn').addEventListener('paste', () => setTimeout(() => { if (/^https?:\/\//.test($('pgn').value.trim())) $('go').click(); }, 60));
  $('graph').onclick = e => { const r = $('graph').getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * (fens.length - 1))); };
  $('moves').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) go(+b.dataset.i); });
  $('cnt').addEventListener('click', e => { const row = e.target.closest('.cr'); if (!row) return; const el = e.target.closest('[data-side]'); if (el) jumpClass(row.dataset.k, el.dataset.side); else if (e.target.closest('.bi')) jumpClass(row.dataset.k, 'a'); });
  $('cBest').onclick = () => { preview = !preview; render(); };
  $('cKey').onclick = nextKey;
  if (window.UIIcons) $('cKey').innerHTML = UIIcons.label('skip', 'Key moment');
  document.querySelectorAll('#aright .tab').forEach(t => t.onclick = () => tab(t.dataset.t));
  $('cav').innerHTML = Coach.avatar;
  if (window.ResizeObserver) new ResizeObserver(() => { if (!$('v-analyze').hidden) renderGraph(); }).observe($('graph'));

  /* ---------- public ---------- */
  window.analyzePgn = (pgn, flipFlag) => { $('pgn').value = pgn; flip = !!flipFlag; showView('analyze'); analyze(); };
  Views.analyze = {
    onShow() { render(); },
    key(e) {
      if (running && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) { showWait(); return; }
      if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowUp') go(0); else if (e.key === 'ArrowDown') go(fens.length - 1);
      else if (e.key === 'f') $('bf').click(); else return false; return true;
    }
  };
  tab(store.get('cc_user', '') ? 'pg' : 'pg'); render();
})();
