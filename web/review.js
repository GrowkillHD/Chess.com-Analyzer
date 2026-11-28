/* Game-review scoring: win-chance, move classification, accuracy and estimated rating.
 * Pure functions (no DOM) so they can be unit-tested in Node as well as used by index.html.
 *
 * Calibration notes
 *  - Win chance comes from the engine centipawn score through a logistic curve (K below).
 *  - Per-move accuracy uses the published Lichess curve; the game accuracy is the average of a
 *    volatility-weighted mean and a harmonic mean (so one big blunder drags the score down the way
 *    it does on chess.com, instead of being averaged away).
 *  - K was tuned so a real chess.com review (74.8 / 81.6) is reproduced. chess.com's own
 *    "CAPS" formula is not public, so treat results as a close match, not an exact copy.
 */
(function (root) {
  'use strict';
  var MATE = 100000;
  var CAL = { K: 0.0058, CLAMP: 1000 };

  function wp(cp) { // win chance (0-100) for the side whose centipawn score is `cp`
    cp = Math.max(-CAL.CLAMP, Math.min(CAL.CLAMP, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-CAL.K * cp)) - 1);
  }

  function moveAcc(loss) { // loss = win-chance points lost by the move
    var a = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1; // +1 = Lichess "uncertainty bonus"
    return Math.max(0, Math.min(100, a));
  }

  function stdev(a) {
    var m = a.reduce(function (x, y) { return x + y; }, 0) / a.length;
    return Math.sqrt(a.reduce(function (x, y) { return x + (y - m) * (y - m); }, 0) / a.length);
  }

  /* Game accuracy for one colour. `seq` = win chance of White after every position, `idx` = indexes of
   * that colour's moves, `accs` = their per-move accuracies. */
  function gameAcc(seq, idx, accs) {
    if (!accs.length) return null;
    var size = Math.max(2, Math.min(8, Math.round(seq.length / 10))), wins = [], i;
    for (i = 0; i < size - 2; i++) wins.push(seq.slice(0, size));
    for (i = 0; i + size <= seq.length; i++) wins.push(seq.slice(i, i + size));
    if (!wins.length) wins.push(seq);
    var sw = 0, s = 0, inv = 0;
    accs.forEach(function (a, j) {
      var w = Math.max(0.5, Math.min(12, stdev(wins[Math.min(idx[j], wins.length - 1)])));
      s += a * w; sw += w; inv += 1 / Math.max(a, 1);
    });
    return (s / sw + accs.length / inv) / 2;
  }

  /* Rough "game rating" from accuracy. Anchors follow chess.com's typical accuracy -> rating pairing. */
  var ANCH = [[0, 100], [30, 200], [45, 400], [60, 650], [70, 900], [75, 1050], [80, 1250], [85, 1550],
    [90, 2000], [93, 2350], [95, 2650], [97, 2950], [100, 3200]];
  function eloFromAcc(a) {
    if (a == null) return null;
    for (var i = 1; i < ANCH.length; i++) {
      if (a <= ANCH[i][0]) {
        var p = ANCH[i - 1], q = ANCH[i];
        return Math.round((p[1] + (q[1] - p[1]) * (a - p[0]) / (q[0] - p[0])) / 50) * 50;
      }
    }
    return ANCH[ANCH.length - 1][1];
  }

  var same = function (m, u) { return !!(m && u && m.from === u.from && m.to === u.to); };

  /* hist[i]  : chess.js verbose move i (color, from, to)
   * info[i]  : {score (White-POV cp), best:{from,to}|null, alt:{score,from,to}|null} for the position BEFORE move i
   *            (info has hist.length+1 entries; the last one is the final position)
   * opts.sacrifice(i) : optional callback, true if move i is a real piece sacrifice
   * opts.isBook(i)    : optional callback, true if move i is still opening theory */
  function scoreGame(hist, info, opts) {
    opts = opts || {};
    var stats = [], accs = { w: [], b: [] }, idx = { w: [], b: [] }, cnt = { w: {}, b: {} }, seq = [], i;
    for (i = 0; i < info.length; i++) seq.push(wp(info[i].score));
    for (i = 0; i < hist.length; i++) {
      var m = hist[i], col = m.color, sg = col === 'w' ? 1 : -1;
      var before = wp(sg * info[i].score), best = info[i].best, alt = info[i].alt;
      var isBest = same(best, m), isAlt = !isBest && same(alt, m);
      // Same-search comparison when we can (engine's best / 2nd best), otherwise compare the two positions.
      var after = isBest ? before : isAlt ? Math.min(before, wp(sg * alt.score)) : wp(sg * info[i + 1].score);
      var loss = Math.max(0, before - after);
      var k = isBest ? 'best' : loss < 2 ? 'exc' : loss < 5 ? 'good' : loss < 10 ? 'inacc' : loss < 20 ? 'mist' : 'blun';
      if (isBest || loss < 2) {
        var altWp = alt ? wp(sg * alt.score) : null;
        if (opts.sacrifice && opts.sacrifice(i) && after > 35 && before < 90) k = 'brill';
        else if (isBest && altWp !== null && before - altWp >= 15 && after > 30) k = 'great';
      }
      // Book: the move is opening theory (opts.isBook(i) looks it up in the opening list; falls back to "first 4 moves each").
      if (k !== 'brill' && k !== 'great' && (opts.isBook ? opts.isBook(i) && loss < 10 : i < 8 && loss < 5)) k = 'book';
      // Miss: the opponent just erred and this move failed to cash in.
      var prev = stats[i - 1];
      if (prev && prev.loss >= 8 && loss >= 8 && (k === 'inacc' || k === 'mist' || k === 'blun') && after >= 30) k = 'miss';
      stats[i] = { k: k, loss: loss, before: before, after: after };
      accs[col].push(moveAcc(loss)); idx[col].push(i);
      cnt[col][k] = (cnt[col][k] || 0) + 1;
    }
    var aw = gameAcc(seq, idx.w, accs.w), ab = gameAcc(seq, idx.b, accs.b);
    return { stats: stats, cnt: cnt, acc: { w: aw, b: ab }, elo: { w: eloFromAcc(aw), b: eloFromAcc(ab) } };
  }

  var api = { MATE: MATE, CAL: CAL, wp: wp, moveAcc: moveAcc, gameAcc: gameAcc, eloFromAcc: eloFromAcc, scoreGame: scoreGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Review = api;
})(typeof self !== 'undefined' ? self : this);
