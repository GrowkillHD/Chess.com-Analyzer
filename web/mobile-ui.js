/*
 * Mobile UI controller (phones, width < 900px).
 *
 * It only re-arranges the DOM that the screens already build, so all game / engine / analysis logic is untouched.
 *
 *   Analyze : commentator · player · board · player · [⏮ ◀ ▶ ⏭] · [PGN | Analysis | Moves] · status · nav
 *   Play / Play Bots : setup is a popup sheet; while playing the board is centred with Exit on top and the
 *                      transport + Resign / Draw / Takeback buttons at the bottom
 *   Openings : full-screen list → board + bottom dock (name, Learn / Practice, then hint / restart / side)
 *   Puzzles : rating + stats on top, board, fixed (non-scrolling) button bar
 */
(function () {
  'use strict';
  const query = (selector, root) => (root || document).querySelector(selector);
  const queryAll = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  if (!(window.matchMedia && window.matchMedia('(max-width: 899px)').matches)) return;
  const ICON = window.UIIcons || {};
  const icon = name => ICON[name] || '';

  const make = (tag, className, html) => { const node = document.createElement(tag); if (className) node.className = className; if (html != null) node.innerHTML = html; return node; };
  const mountedOnce = el => { if (el.dataset.mobileReady) return false; el.dataset.mobileReady = '1'; return true; };

  /* ---------- small confirm dialog (WebView confirm() is unreliable) ---------- */
  let modal = null;
  function askConfirm(title, text, yesLabel, onYes) {
    if (!modal) {
      modal = make('div', 'm-modal', '<div class="m-modal-card" role="dialog" aria-modal="true"><b class="m-modal-title"></b><p class="m-modal-text"></p><div class="m-modal-actions"><button type="button" data-x="no">Keep playing</button><button type="button" data-x="yes" class="danger"></button></div></div>');
      document.body.appendChild(modal);
      modal.addEventListener('click', event => { if (event.target === modal) modal.classList.remove('open'); });
    }
    query('.m-modal-title', modal).textContent = title;
    query('.m-modal-text', modal).textContent = text;
    const yes = query('[data-x="yes"]', modal), no = query('[data-x="no"]', modal);
    yes.textContent = yesLabel;
    yes.onclick = () => { modal.classList.remove('open'); onYes(); };
    no.onclick = () => modal.classList.remove('open');
    modal.classList.add('open');
  }

  /* ---------- transport icons for any .ctrl row ---------- */
  function iconifyControls(root) {
    const byAction = { first: 'first', prev: 'prev', next: 'next', last: 'last', flip: 'flip' };
    queryAll('.ctrl button[data-a]', root).forEach(button => {
      const key = byAction[button.dataset.a];
      if (key && !button.querySelector('svg')) { button.innerHTML = icon(key); button.setAttribute('aria-label', button.title || key); }
    });
  }

  /* ---------- drag-down-to-close for sheets ---------- */
  function enableSwipeClose(panel, handle, close) {
    let startY = null, dy = 0;
    handle.addEventListener('touchstart', e => { startY = e.touches[0].clientY; dy = 0; panel.style.transition = 'none'; }, { passive: true });
    handle.addEventListener('touchmove', e => {
      if (startY == null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      panel.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    const end = () => {
      if (startY == null) return;
      panel.style.transition = ''; panel.style.transform = '';
      if (dy > 90) close();
      startY = null; dy = 0;
    };
    handle.addEventListener('touchend', end);
    handle.addEventListener('touchcancel', end);
  }

  /* ======================================================================== */
  /* Analyze                                                                  */
  /* ======================================================================== */
  function setupAnalyze() {
    const shell = query('.shell');
    const view = query('#v-analyze');
    const stage = query('#v-analyze .left');
    const panel = query('#aright');
    if (!shell || !view || !stage || !panel || !mountedOnce(view)) return;
    shell.classList.add('mobile-analysis-screen');

    /* 1. commentator card on top: the coach bubble + opening line / best-move buttons */
    const commentator = make('section', 'mobile-commentator');
    commentator.setAttribute('aria-label', 'Commentator');
    const coach = query('#aright .coach'), opening = query('#aright .opn');
    if (coach) commentator.appendChild(coach);
    if (opening) commentator.appendChild(opening);
    stage.insertBefore(commentator, stage.firstChild);

    /* 2. the Analysis pane = game graph, then ratings (old Review pane), then openings played */
    const coachPane = query('#p-coach');
    const review = query('#p-rv .rv');
    const empty = make('div', 'an-empty', '<b>No game analyzed yet</b><span>Open <em>PGN</em>, load a game and press Analyze. The game graph, ratings and the openings both sides played will appear here.</span>');
    if (coachPane) {
      coachPane.insertBefore(empty, coachPane.firstChild);
      const graph = query('#graph', coachPane), openings = query('#aopen', coachPane);
      if (review) coachPane.insertBefore(review, openings);
      if (graph) graph.classList.add('an-graph');
    }

    /* 3. transport buttons keep their handlers, glyphs become icons */
    const controls = query('#aright .ctrl');
    const flipButton = query('#bf'), soundButton = query('#bm');
    const setIcon = (id, name, label) => { const b = query('#' + id); if (b) { b.innerHTML = icon(name); b.setAttribute('aria-label', label); } };
    setIcon('b0', 'first', 'Go to start'); setIcon('b1', 'prev', 'Previous move');
    setIcon('b2', 'next', 'Next move'); setIcon('b3', 'last', 'Go to end');
    if (flipButton) { flipButton.innerHTML = icon('flip'); flipButton.setAttribute('aria-label', 'Flip board'); }
    if (soundButton) soundButton.setAttribute('aria-label', 'Toggle sound');
    const tools = make('div', 'mas-tools');
    if (flipButton) tools.appendChild(flipButton);
    if (soundButton) tools.appendChild(soundButton);
    if (controls) stage.appendChild(controls);

    /* 4. tool dock: PGN | Analysis | Moves */
    const dock = make('nav', 'mobile-analysis-dock');
    dock.setAttribute('aria-label', 'Analysis tools');
    const toolList = [
      { key: 'pg', icon: icon('pgn'), label: 'PGN' },
      { key: 'coach', icon: icon('coach'), label: 'Analysis' },
      { key: 'an', icon: icon('an'), label: 'Moves' }
    ];
    stage.appendChild(dock);

    /* 5. status line: engine message + progress bar, flip / sound on the right */
    const message = query('#aright .msg'), progress = query('#aright .pb');
    const status = make('div', 'mobile-analysis-status');
    status.setAttribute('aria-live', 'polite');
    const text = make('div', 'mas-text');
    if (message) text.appendChild(message);
    if (progress) text.appendChild(progress);
    status.appendChild(text); status.appendChild(tools);
    stage.appendChild(status);

    /* 6. bottom sheet hosting the original panes */
    const backdrop = make('div', 'mobile-analysis-backdrop');
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdrop);
    const heading = make('div', 'mobile-sheet-head', '<span id="mobile-sheet-title">Analysis</span><button type="button" aria-label="Close panel"></button>');
    heading.querySelector('button').innerHTML = icon('close');
    panel.insertBefore(heading, panel.firstChild);

    let activeKey = '';
    function closePanel() {
      panel.classList.remove('tools-open'); backdrop.classList.remove('open');
      queryAll('button', dock).forEach(button => { button.classList.remove('active'); button.setAttribute('aria-expanded', 'false'); });
      activeKey = '';
      if (document.activeElement && panel.contains(document.activeElement)) document.activeElement.blur();
    }
    function openPanel(tool, button) {
      const originalTab = query('.tab[data-t="' + tool.key + '"]', panel);
      if (originalTab) originalTab.click();
      panel.classList.add('tools-open'); backdrop.classList.add('open');
      query('#mobile-sheet-title').textContent = tool.label;
      queryAll('button', dock).forEach(item => { const on = item === button; item.classList.toggle('active', on); item.setAttribute('aria-expanded', on ? 'true' : 'false'); });
      activeKey = tool.key;
      const pane = query('#p-' + tool.key, panel);
      if (pane) pane.scrollTop = 0;
    }
    toolList.forEach(tool => {
      const button = make('button', '', '<span class="dock-icon" aria-hidden="true">' + tool.icon + '</span><span class="dock-label"></span>');
      button.type = 'button'; button.dataset.tab = tool.key;
      button.setAttribute('aria-label', 'Open ' + tool.label); button.setAttribute('aria-expanded', 'false');
      button.querySelector('.dock-label').textContent = tool.label;
      button.addEventListener('click', () => { if (activeKey === tool.key && panel.classList.contains('tools-open')) closePanel(); else openPanel(tool, button); });
      dock.appendChild(button);
    });
    heading.querySelector('button').addEventListener('click', closePanel);
    backdrop.addEventListener('click', closePanel);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
    enableSwipeClose(panel, heading, closePanel);

    const loadButton = query('#go');
    if (loadButton) loadButton.addEventListener('click', closePanel);
    const gameList = query('#glist');
    if (gameList) gameList.addEventListener('click', event => { if (event.target.closest('button')) window.setTimeout(closePanel, 60); });
    const pgn = query('#pgn');
    if (pgn) { pgn.placeholder = 'Paste PGN here, or paste a chess.com game link…'; pgn.setAttribute('aria-label', 'Paste a PGN or chess.com game link'); pgn.setAttribute('autocapitalize', 'off'); pgn.setAttribute('spellcheck', 'false'); }

    new MutationObserver(() => { const on = !view.hidden; shell.classList.toggle('mobile-analysis-screen', on); if (!on) closePanel(); })
      .observe(view, { attributes: true, attributeFilter: ['hidden'] });
  }

  /* ======================================================================== */
  /* Play and Play Bots                                                       */
  /* ======================================================================== */
  function setupPlay(el, game) {
    if (!el || !game || !mountedOnce(el)) return;
    const left = query('.left', el), sheet = query('.right', el);
    const setup = query('[data-r="setup"]', el), gameBody = query('[data-r="game"]', el);
    const banner = query('[data-r="banner"]', el), analysis = query('[data-r="an"]', el);
    const controls = query('.ctrl', gameBody), actions = query('[data-r="acts"]', el);
    const subtitle = query('.psub', el), head = query('.phead', el);

    /* top bar: Exit (top-left) + status subtitle */
    const exit = make('button', 'm-exit', icon('back') + '<span>Exit</span>');
    exit.type = 'button'; exit.setAttribute('aria-label', 'Exit');
    const top = make('div', 'mtop'); top.appendChild(exit);
    if (subtitle) { subtitle.classList.add('mtitle'); top.appendChild(subtitle); }
    el.insertBefore(top, left);

    /* bottom bar: engine strip, message, transport, actions */
    const bar = make('div', 'pgbar');
    if (analysis) bar.appendChild(analysis);
    if (banner) bar.appendChild(banner);
    if (controls) bar.appendChild(controls);
    if (actions) bar.appendChild(actions);
    el.appendChild(bar);
    iconifyControls(bar);

    /* idle state (no game running, sheet dismissed): one clear way back into setup */
    const idle = make('div', 'pgidle', '<button type="button" class="m-primary">' + icon('arrow') + '<span>New game</span></button>');
    el.appendChild(idle);

    /* setup popup sheet */
    const backdrop = make('div', 'mobile-analysis-backdrop');
    el.appendChild(backdrop);
    const close = make('button', 'm-sheet-close', icon('close')); close.type = 'button'; close.setAttribute('aria-label', 'Close');
    if (head) head.appendChild(close);

    let wasInGame = !setup.hidden;
    const sync = () => {
      const inGame = setup.hidden;
      if (wasInGame && !inGame) delete el.dataset.sheetClosed;       // back from a game: show setup again
      wasInGame = inGame;
      el.classList.toggle('in-game', inGame);
      el.classList.toggle('an-on', !!analysis && !analysis.hidden);
      el.classList.toggle('sheet-open', !inGame && !el.dataset.sheetClosed);
    };
    const closeSheet = () => { el.dataset.sheetClosed = '1'; sync(); };
    const openSheet = () => { delete el.dataset.sheetClosed; sync(); };
    close.addEventListener('click', closeSheet);
    backdrop.addEventListener('click', closeSheet);
    query('button', idle).addEventListener('click', openSheet);
    enableSwipeClose(sheet, head, closeSheet);

    exit.addEventListener('click', () => {
      const inGame = setup.hidden;
      if (inGame && !game.over) askConfirm('Leave this game?', 'The game in progress will end and you will return to the game setup.', 'Leave game', () => game.newGame());
      else if (inGame) game.newGame();
      else window.showView('analyze');
    });

    new MutationObserver(sync).observe(setup, { attributes: true, attributeFilter: ['hidden'] });
    if (analysis) new MutationObserver(sync).observe(analysis, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => { if (!el.hidden) { delete el.dataset.sheetClosed; sync(); } }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }

  /* ======================================================================== */
  /* Openings                                                                 */
  /* ======================================================================== */
  function setupOpenings(el, openings) {
    if (!el || !openings || !mountedOnce(el)) return;
    const left = query('.left', el);
    const exit = make('button', 'm-exit', icon('back') + '<span>All openings</span>');
    exit.type = 'button'; exit.setAttribute('aria-label', 'Back to all openings');
    const top = make('div', 'mtop'); top.appendChild(exit);
    el.insertBefore(top, left);
    exit.addEventListener('click', () => openings.back());
  }

  /* ======================================================================== */
  /* Puzzles                                                                  */
  /* ======================================================================== */
  function setupPuzzles(el) {
    if (!el || !mountedOnce(el)) return;
    const left = query('.left', el);
    const rate = query('.pz-rate', el), stats = query('.pz-stats', el), status = query('.pz-status', el);
    const buttons = query('.pz-btns', el), subtitle = query('.psub', el);
    const head = make('div', 'pzhead');
    if (rate) head.appendChild(rate);
    if (subtitle) { subtitle.classList.add('pzsub'); head.appendChild(subtitle); }
    if (stats) head.appendChild(stats);
    el.insertBefore(head, left);
    if (status) el.insertBefore(status, left);
    const bar = make('div', 'pzbar'); if (buttons) bar.appendChild(buttons);
    el.appendChild(bar);
  }

  /* ---------- run ---------- */
  setupAnalyze();
  const run = () => {
    const views = (typeof Views !== 'undefined') ? Views : {};
    setupPlay(query('#v-play'), views.play);
    setupPlay(query('#v-bot'), views.bot);
    setupOpenings(query('#v-openings'), views.openings);
    setupPuzzles(query('#v-puzzles'));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
