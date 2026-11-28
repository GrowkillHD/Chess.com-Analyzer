/* Coach - turns Stockfish numbers + the board into short, friendly explanations (like chess.com's Game Review coach).
 * Everything is derived locally from the analysis, no network needed.
 *   Coach.say(i, ctx)      -> {title, text, kind, best, eval}   explanation of move i (0-based)
 *   Coach.summary(ctx)     -> {title, text}                     opening remark at the start of the game
 *   Coach.keyMoments(ctx)  -> [i, ...]                          moves worth a look (brilliant/great/mistakes)
 * ctx = {hist, fens, info, stats, hdr, me:'w'|'b'|null, acc:{w,b}, spent:[sec|null], clk:[sec|null]} */
(function (root) {
  'use strict';
  var NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  var VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  var MATE = 100000;
  var LABEL = { brill: 'brilliant', great: 'a great move', best: 'the best move', exc: 'excellent', good: 'a good move', book: 'a book move', inacc: 'an inaccuracy', mist: 'a mistake', miss: 'a miss', blun: 'a blunder' };

  /* ---------- opening book: a trie over OPEN_DATA ---------- */
  var trie = null;
  var strip = function (s) { return s.replace(/[+#!?]/g, ''); };
  function build() {
    if (trie) return trie;
    trie = { k: {} };
    (root.OPEN_DATA || []).forEach(function (o) {
      var node = trie, mv = o[2].split(' ');
      mv.forEach(function (m, i) {
        m = strip(m); node = node.k[m] = node.k[m] || { k: {} };
        if (i === mv.length - 1) { node.name = o[1]; node.eco = o[0]; }
      });
    });
    return trie;
  }
  function size(n) { if (n.n) return n.n; var s = 1; for (var k in n.k) s += size(n.k[k]); return (n.n = s); }
  function walk(hist, upto) {                 // first upto+1 plies -> {inBook, name, eco, node}
    var node = build(), name = null, eco = null;
    for (var i = 0; i <= upto && i < hist.length; i++) {
      node = node.k[strip(hist[i].san)];
      if (!node) return { inBook: false, name: name, eco: eco, node: null };
      if (node.name) { name = node.name; eco = node.eco; }
    }
    return { inBook: true, name: name, eco: eco, node: node };
  }
  function bookMoves(node, n) {
    if (!node) return [];
    return Object.keys(node.k).sort(function (a, b) { return size(node.k[b]) - size(node.k[a]); }).slice(0, n || 3);
  }

  /* ---------- tiny helpers ---------- */
  var wp = function (cp) { return root.Review ? root.Review.wp(cp) : 50; };
  function mateIn(score) { return Math.abs(score) > MATE - 200 ? Math.ceil((MATE - Math.abs(score)) / 2) : 0; }
  function level(w) { return w >= 78 ? 'winning' : w >= 62 ? 'better' : w >= 40 ? 'equal' : w >= 24 ? 'worse' : 'losing'; }
  var LV = { winning: 'a winning position', better: 'a better position', equal: 'an equal position', worse: 'a worse position', losing: 'a losing position' };
  function pick(arr, i) { return arr[(i * 7 + 3) % arr.length]; }
  function who(ctx, color) { return ctx.me ? (color === ctx.me ? 'You' : 'Your opponent') : (color === 'w' ? 'White' : 'Black'); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function an(w) { return /^[aeiou]/i.test(w) ? 'an ' + w : 'a ' + w; }
  function tryMove(fen, from, to, promo) { var g = new Chess(fen), m = g.move({ from: from, to: to, promotion: promo || 'q' }); return m ? { g: g, m: m } : null; }

  /* what does the moved piece attack after the move? (used to spot forks) */
  function attackTargets(fen, from, to) {
    var r = tryMove(fen, from, to); if (!r) return [];
    var p = r.g.fen().split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
    var h; try { h = new Chess(p.join(' ')); } catch (e) { return []; }
    return h.moves({ square: to, verbose: true }).filter(function (c) { return c.captured; }).map(function (c) { return { sq: c.to, type: c.captured }; });
  }
  function forkText(fen, bm) {
    var t = attackTargets(fen, bm.from, bm.to), k = t.filter(function (x) { return x.type === 'k'; }).length, big = t.filter(function (x) { return x.type !== 'k' && VAL[x.type] >= 3; });
    if (k && big.length) return 'a fork — it attacks the king and the ' + NAMES[big[0].type];
    if (big.length >= 2) return 'a fork — it attacks the ' + NAMES[big[0].type] + ' and the ' + NAMES[big[1].type] + ' at once';
    return '';
  }
  /* would the side to move on `fen` win material for free by playing from-to? */
  function freeCapture(fen, from, to) {
    var r = tryMove(fen, from, to); if (!r || !r.m.captured) return null;
    var rec = r.g.moves({ verbose: true }).some(function (m) { return m.to === to && m.captured; });
    return { san: r.m.san, captured: r.m.captured, by: r.m.piece, recapture: rec, net: VAL[r.m.captured] - (rec ? VAL[r.m.piece] : 0), to: to };
  }
  function replyFacts(ctx, i) {
    var inf = ctx.info[i + 1]; if (!inf || !inf.best) return null;
    var fc = freeCapture(ctx.fens[i + 1], inf.best.from, inf.best.to);
    return { san: inf.best.san, score: inf.score, cap: fc, to: inf.best.to };
  }
  function flavor(ctx, i) {
    var m = ctx.hist[i], san = m.san;
    if (/#/.test(san)) return 'That is checkmate.';
    if (/=/.test(san)) return 'Promoting the pawn is a big step.';
    if (/[kq]/.test(m.flags)) return 'Castling tucks the king away and connects the rooks.';
    if (m.captured) {
      var prev = ctx.hist[i - 1];
      if (prev && prev.to === m.to) return 'Recapturing the ' + NAMES[m.captured] + ' keeps the material balanced.';
      return 'It wins a ' + NAMES[m.captured] + '.';
    }
    if (/\+/.test(san)) return 'It gives check and keeps the initiative.';
    if (i < 16 && (m.piece === 'n' || m.piece === 'b')) return 'It develops a piece toward the centre.';
    if (m.piece === 'p' && /^[cdef][45]$/.test(m.to) && i < 20) return 'It fights for the centre.';
    if (m.piece === 'r' && /^[a-h][18]$/.test(m.to) === false && i > 14) return 'It activates the rook.';
    return '';
  }
  function missedIdea(ctx, i) {                 // what the best move would have achieved
    var inf = ctx.info[i], m = ctx.hist[i]; if (!inf || !inf.best) return '';
    var sg = m.color === 'w' ? 1 : -1, mine = sg * inf.score, bm = inf.best;
    var r = tryMove(ctx.fens[i], bm.from, bm.to); if (!r) return '';
    if (/#/.test(r.m.san)) return bm.san + ' was checkmate.';
    if (mine > MATE - 200) return 'There was a forced checkmate in ' + mateIn(mine) + ', starting with ' + bm.san + '.';
    var fc = freeCapture(ctx.fens[i], bm.from, bm.to);
    if (fc && fc.net >= 2 && !m.captured) return bm.san + ' would have won a ' + NAMES[fc.captured] + '.';
    var fk = forkText(ctx.fens[i], bm); if (fk) return bm.san + ' was ' + fk + '.';
    if (/\+/.test(r.m.san)) return bm.san + ' (check) was the stronger idea.';
    return '';
  }
  function timeNote(ctx, i) {
    var t = ctx.spent && ctx.spent[i], left = ctx.clk && ctx.clk[i];
    if (t != null && t < 2.5) return ' It was played in just ' + t.toFixed(1) + 's — a quick look for threats might have caught it.';
    if (left != null && left < 20) return ' Only ' + Math.round(left) + 's were left on the clock, which makes slips more likely.';
    return '';
  }
  function swingText(st) { return 'The position went from ' + LV[level(st.before)] + ' to ' + LV[level(st.after)] + '.'; }

  /* ---------- per-move explanation ---------- */
  function say(i, ctx) {
    var m = ctx.hist[i], st = ctx.stats[i], inf = ctx.info[i], san = m.san, col = m.color;
    if (!st || !inf) return { title: san, text: 'Analyse the game and I will explain every move.', kind: 'none', best: null };
    var best = inf.best, playedBest = !best || (best.from === m.from && best.to === m.to), W = who(ctx, col);
    var k = st.k, sg = col === 'w' ? 1 : -1, fl = flavor(ctx, i), rf = replyFacts(ctx, i), t = '', title;
    var out = { kind: k, best: playedBest ? null : best, eval: ctx.info[i + 1] ? ctx.info[i + 1].score : null };
    var bestTxt = best && !playedBest ? 'Best was ' + best.san + '.' : '';
    var wk = walk(ctx.hist, i), pwk = i > 0 ? walk(ctx.hist, i - 1) : { inBook: true, node: build() };
    var leftBook = i > 0 && !wk.inBook && pwk.inBook && bookMoves(pwk.node).length;
    var prevSt = i > 0 ? ctx.stats[i - 1] : null, punish = prevSt && prevSt.loss >= 8;

    if (/#/.test(san)) { out.title = san + ' is checkmate!'; out.text = 'That ends the game. ' + (k === 'brill' || k === 'great' ? 'A fitting finish.' : 'Well played.'); return out; }
    title = san + ' is ' + LABEL[k];
    switch (k) {
      case 'book': {
        var nm = wk.name && (i === 0 || pwk.name !== wk.name) ? ' This is the ' + wk.name + (wk.eco ? ' (' + wk.eco + ')' : '') + '.' : ' You are still following opening theory.';
        var nxt = bookMoves(wk.node); t = san + ' is a well-known theory move.' + nm + (nxt.length ? ' Common continuations: ' + nxt.join(', ') + '.' : ''); break;
      }
      case 'brill':
        t = W + ' gave up the ' + NAMES[m.piece] + ' for a strong initiative — and the engine confirms the position is still ' + LV[level(st.after)].replace('a ', '') + '. Sacrifices like this are hard to find.'; break;
      case 'great': {
        var altWp = inf.alt ? wp(sg * inf.alt.score) : null, only = altWp !== null && st.before - altWp >= 15;
        t = (only ? 'It is the only move that holds the position together — the next best one drops the evaluation a lot. ' : punish ? 'It punishes the last move precisely. ' : pick(['It is the move that matters most in this position. ', 'Few moves hold the balance like this one. '], i)) + fl; break;
      }
      case 'best': t = (fl || pick(['It keeps you on the right track.', 'The engine agrees completely.', 'Exactly what the position asks for.'], i)); break;
      case 'exc': t = (fl ? fl + ' ' : '') + (best && !playedBest ? best.san + ' was only slightly stronger.' : ''); break;
      case 'good': t = (fl ? fl + ' ' : '') + (best && !playedBest ? best.san + ' was a little better.' : ''); break;
      case 'inacc': {
        var ms = missedIdea(ctx, i);
        t = (best && !playedBest ? 'A more accurate move was ' + best.san + '. ' : '') + (ms ? ms : swingText(st)); break;
      }
      case 'miss': {
        var ms3 = missedIdea(ctx, i);
        t = (prevSt ? who(ctx, col === 'w' ? 'b' : 'w') + ' just slipped, but this move lets them off the hook. ' : 'This lets the opponent off the hook. ') + bestTxt + (ms3 ? ' ' + ms3 : ' ' + swingText(st)); break;
      }
      case 'mist': case 'blun': {
        var why = '', mt2 = rf && mateIn(rf.score) && (sg * rf.score) < 0 ? mateIn(rf.score) : 0;
        if (mt2) why = 'It allows checkmate in ' + mt2 + ' (' + rf.san + '). ';
        else if (rf && rf.cap && rf.cap.net >= 2) {
          var pcn = NAMES[rf.cap.captured];
          why = rf.to === m.to ? 'The ' + pcn + ' lands where it can be taken for free (' + rf.san + '). ' : 'It leaves the ' + pcn + ' hanging — ' + rf.san + ' wins it. ';
        }
        else if (rf && rf.cap && rf.cap.net === 1 && st.loss > 10) why = 'It drops a pawn (' + rf.san + '). ';
        else why = swingText(st) + ' ';
        var msx = (!mt2 && !(rf && rf.cap && rf.cap.net >= 2)) ? missedIdea(ctx, i) : '';
        t = why + bestTxt + (msx ? ' ' + msx : '') + timeNote(ctx, i); break;
      }
      default: t = '';
    }
    if (leftBook) t += (t ? ' ' : '') + 'You left the book here — theory continues with ' + bookMoves(pwk.node).join(' or ') + '.';
    out.title = title; out.text = t.trim() || '';
    return out;
  }

  /* ---------- opening remark ---------- */
  function summary(ctx) {
    var hdr = ctx.hdr || {}, wN = hdr.White && hdr.White !== '?' ? hdr.White : 'White', bN = hdr.Black && hdr.Black !== '?' ? hdr.Black : 'Black';
    var term = hdr.Termination && hdr.Termination !== '?' ? hdr.Termination : '', cnt = { w: {}, b: {} }, worst = 0, worstI = -1;
    ctx.stats.forEach(function (s, i) {
      var c = ctx.hist[i].color; cnt[c][s.k] = (cnt[c][s.k] || 0) + 1;
      if (s.loss > worst) { worst = s.loss; worstI = i; }
    });
    var res = hdr.Result, result = null;
    if (ctx.me) result = res === '1/2-1/2' ? 'draw' : (res === '1-0' && ctx.me === 'w') || (res === '0-1' && ctx.me === 'b') ? 'win' : (res === '1-0' || res === '0-1') ? 'loss' : null;
    var me = ctx.me || 'w', mine = cnt[me], bad = (mine.blun || 0) + (mine.mist || 0), good = (mine.brill || 0) + (mine.great || 0), t;
    if (ctx.me) {
      if (result === 'win' && good) t = 'You saw your chance with a nice tactic and took it — well played!';
      else if (result === 'win' && !bad) t = 'A clean, controlled win. You hardly gave your opponent a chance.';
      else if (result === 'win') t = 'You won, but ' + bad + ' slip' + (bad > 1 ? 's' : '') + ' along the way could have cost you the game. Let us see which ones.';
      else if (result === 'loss' && worst >= 20) t = 'One big moment decided this game. Let us step through it together.';
      else if (result === 'loss') t = 'A close fight! Small inaccuracies added up. Step through the moves and I will explain each one.';
      else if (result === 'draw') t = 'A hard-fought draw. Let us see where the balance could have tipped your way.';
      else t = 'Step through the game and I will comment on every move.';
    } else {
      t = wN + ' vs ' + bN + '.' + (term ? ' ' + term.replace(/^.*? won/, function (x) { return x; }) + '.' : '');
    }
    var a = ctx.acc;
    if (a && a.w != null && a.b != null) t += ' ' + (ctx.me ? 'Your accuracy was ' + a[ctx.me].toFixed(1) + '% against ' + a[ctx.me === 'w' ? 'b' : 'w'].toFixed(1) + '%.' : wN + ' played at ' + a.w.toFixed(1) + '% accuracy and ' + bN + ' at ' + a.b.toFixed(1) + '%.');
    if (worstI >= 0 && worst >= 15) t += ' The turning point was ' + ctx.hist[worstI].san + ' on move ' + (Math.floor(worstI / 2) + 1) + '.';
    return { title: ctx.me ? 'Game review' : 'Game review', text: t, worstI: worstI };
  }
  function keyMoments(ctx) {
    var out = []; ctx.stats.forEach(function (s, i) { if (s && (s.k === 'brill' || s.k === 'great' || s.k === 'mist' || s.k === 'miss' || s.k === 'blun')) out.push(i); }); return out;
  }

  /* ---------- the coach's face (original artwork) ---------- */
  var avatar = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<rect width="64" height="64" fill="#4a4743"/><path d="M4 64c2-15 14-21 28-21s26 6 28 21z" fill="#5d8a3a"/><path d="M26 43l6 8 6-8z" fill="#f2d4b0"/>' +
    '<rect x="27" y="36" width="10" height="9" rx="3" fill="#e9c39b"/><circle cx="32" cy="27" r="14.5" fill="#f2d4b0"/>' +
    '<path d="M17 27c-1-13 8-18 16-18 9 0 15 6 14 18-3-7-8-10-15-10-6 0-12 3-15 10z" fill="#4a3a2a"/>' +
    '<path d="M19 33c1 9 6 13 13 13s12-4 13-13c-3 3-6 4-13 4s-10-1-13-4z" fill="#4a3a2a"/>' +
    '<circle cx="26" cy="29" r="4.6" fill="#fff" stroke="#2b2b2b" stroke-width="1.6"/><circle cx="38" cy="29" r="4.6" fill="#fff" stroke="#2b2b2b" stroke-width="1.6"/>' +
    '<path d="M30.6 28.6h2.8" stroke="#2b2b2b" stroke-width="1.6"/><circle cx="26" cy="29.5" r="1.4" fill="#2b2b2b"/><circle cx="38" cy="29.5" r="1.4" fill="#2b2b2b"/>' +
    '<path d="M27.5 39.5c3 2.4 6 2.4 9 0" fill="none" stroke="#f2d4b0" stroke-width="1.8" stroke-linecap="round"/></svg>';

  root.Coach = {
    say: say, summary: summary, keyMoments: keyMoments, avatar: avatar, walk: walk, build: build, bookMoves: bookMoves,
    inBook: function (hist, i) { return walk(hist, i).inBook; },
    opening: function (hist, i) { var w = walk(hist, i); return { name: w.name, eco: w.eco }; }
  };
})(typeof self !== 'undefined' ? self : this);
