'use strict';

// Sopa de metros is a monthly challenge: one materialized board per calendar
// month (MONTHLY_PUZZLES, keyed 'YYYY-MM'), solvable once, with months that
// have no config showing a "sin reto" state. These drive the page with
// ?date= to pin the active month regardless of the real clock. Firebase is
// unreachable in this sandbox (the harness 404s the vendored SDK), so the
// leaderboard submit degrades silently - these cover the board/behavior, not
// the write.

const assert = require('assert');
const { chromium } = require('playwright');
const { startServer, test, runAll } = require('../lib/harness');

// The 10 stations hidden in every grid; the solver finds each in the DOM grid
// and taps its cells (same path a player takes).
const WORDS = ['ACULCO', 'COYOACAN', 'CULHUACAN', 'MIXCOAC', 'MIXIUHCA', 'PANTITLAN', 'POPOTLA', 'TACUBA', 'TLATELOLCO', 'ZAPOTITLAN'];

function solveBoard() {
  var N = 12, grid = [];
  for (var r = 0; r < N; r++) { grid.push([]); for (var c = 0; c < N; c++) grid[r].push(null); }
  document.querySelectorAll('.cell').forEach(function (el) { grid[+el.dataset.r][+el.dataset.c] = el.textContent; });
  function cellEl(r, c) { return document.querySelector('.cell[data-r="' + r + '"][data-c="' + c + '"]'); }
  var DIRS = [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]];
  var W = ['ACULCO', 'COYOACAN', 'CULHUACAN', 'MIXCOAC', 'MIXIUHCA', 'PANTITLAN', 'POPOTLA', 'TACUBA', 'TLATELOLCO', 'ZAPOTITLAN'];
  function find(w) {
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) for (var d = 0; d < DIRS.length; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1], ok = true, p = [];
      for (var k = 0; k < w.length; k++) { var rr = r + dr * k, cc = c + dc * k; if (rr < 0 || rr >= N || cc < 0 || cc >= N || grid[rr][cc] !== w.charAt(k)) { ok = false; break; } p.push([rr, cc]); }
      if (ok) return p;
    }
    return null;
  }
  var missing = [];
  W.forEach(function (w) { var p = find(w); if (!p) { missing.push(w); return; } p.forEach(function (x) { cellEl(x[0], x[1]).dispatchEvent(new MouseEvent('click', { bubbles: true })); }); });
  return missing;
}

// January's board uses a different word set (people, not toponyms); same
// solver, parameterized by the word list.
const JAN_WORDS = ['CUAUHTEMOC', 'HIDALGO', 'EUGENIA', 'ISABEL', 'MOLINA', 'MUZQUIZ', 'PINOSUAREZ', 'ZARAGOZA', 'SERVANDO', 'TEZOZOMOC'];

function solveBoardWith(W) {
  var N = 12, grid = [];
  for (var r = 0; r < N; r++) { grid.push([]); for (var c = 0; c < N; c++) grid[r].push(null); }
  document.querySelectorAll('.cell').forEach(function (el) { grid[+el.dataset.r][+el.dataset.c] = el.textContent; });
  function cellEl(r, c) { return document.querySelector('.cell[data-r="' + r + '"][data-c="' + c + '"]'); }
  var DIRS = [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]];
  function find(w) {
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) for (var d = 0; d < DIRS.length; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1], ok = true, p = [];
      for (var k = 0; k < w.length; k++) { var rr = r + dr * k, cc = c + dc * k; if (rr < 0 || rr >= N || cc < 0 || cc >= N || grid[rr][cc] !== w.charAt(k)) { ok = false; break; } p.push([rr, cc]); }
      if (ok) return p;
    }
    return null;
  }
  var missing = [];
  W.forEach(function (w) { var p = find(w); if (!p) { missing.push(w); return; } p.forEach(function (x) { cellEl(x[0], x[1]).dispatchEvent(new MouseEvent('click', { bubbles: true })); }); });
  return missing;
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch();

  async function open(url) {
    const context = await browser.newContext({ viewport: { width: 420, height: 1000 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/www.gstatic.com/**', (r) => r.abort());
    await page.goto(server.baseUrl + url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    return { context, page, errors };
  }

  test("a month with a config renders a solvable board titled for that month", async () => {
    const { context, page, errors } = await open('/sopa-de-metros/?date=2026-12-15');
    try {
      assert.strictEqual(await page.locator('#game-title').textContent(), 'Sopa de metros: diciembre');
      assert.strictEqual(await page.locator('#sign-sub').textContent(), 'Topónimos del náhuatl', 'subtitle from the month config');
      assert.strictEqual(await page.locator('.cell').count(), 144, 'a 12x12 grid');
      assert.strictEqual(await page.locator('#clues .clue').count(), 10, 'all 10 clues in Pistas');
      assert.strictEqual(await page.locator('.board').evaluate((el) => el.hidden), false, 'board visible');
      const missing = await page.evaluate(solveBoard);
      assert.deepStrictEqual(missing, [], 'every word is locatable in the stored grid');
      await page.waitForTimeout(150);
      assert.strictEqual(await page.locator('#progress-count').textContent(), '10 / 10');
      assert.strictEqual(await page.locator('#win-notice').evaluate((el) => el.hidden), false, 'win banner shows');
      assert.strictEqual(await page.locator('.print-url').evaluate((el) => getComputedStyle(el).display), 'none', 'the URL footer is hidden off-print');
      // The "Imprimir" link downloads the committed PDF (shown off-print).
      assert.strictEqual(await page.locator('.print-link').evaluate((el) => getComputedStyle(el).display), 'block', 'the Imprimir link is shown off-print');
      assert.strictEqual(await page.locator('.print-link a').textContent(), 'Versión para imprimir', 'the link label');
      assert.strictEqual(await page.locator('.print-link a').getAttribute('href'), '/sopa-de-metros.pdf', 'links to the committed PDF');
      assert.strictEqual(await page.locator('.print-link a').getAttribute('download'), 'sopa-de-metros.pdf', 'prompts a download, not an in-tab open');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("January's clue model: era badges and hints in Pistas; names + citations revealed only once solved", async () => {
    // January ships `disabled` until its clues are finalized, so its board
    // only renders under ?debug - which is where this exercises the model.
    const { context, page, errors } = await open('/sopa-de-metros/?date=2027-01-15&debug=true');
    try {
      assert.strictEqual(await page.locator('#sign-sub').textContent(), 'Personajes de la historia de México', 'January subtitle');
      assert.strictEqual(await page.locator('#clues .clue').count(), 10, '10 clues in Pistas');
      // Gray era badges on 9 of 10 (Pino Suárez has none). A full name or a
      // citation in Pistas would reveal an unfound answer, so neither appears.
      assert.strictEqual(await page.locator('#clues .clue__era').count(), 9, 'era badges in Pistas');
      assert.strictEqual(await page.locator('#clues .clue__name').count(), 0, 'no full names in Pistas');
      assert.strictEqual(await page.locator('#clues .clue__ref').count(), 0, 'no citations in Pistas');

      const missing = await page.evaluate(solveBoardWith, JAN_WORDS);
      assert.deepStrictEqual(missing, [], 'every January word is locatable in the grid');
      await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('#progress-count').textContent(), '10 / 10');

      // Resolved: 6 full names, 9 era badges, 5 [n] citations (Eugenia has 2),
      // and 5 Referencias listed.
      assert.strictEqual(await page.locator('#answers .clue__name').count(), 6, 'full names in Respuestas');
      assert.strictEqual(await page.locator('#answers .clue__era').count(), 9, 'era badges in Respuestas');
      assert.strictEqual(await page.locator('#answers .clue__ref').count(), 5, 'citation markers');
      assert.strictEqual(await page.locator('#refs-list li').count(), 5, 'Referencias listed for solved answers');
      // The full name leads the clue (before the hint) where present.
      const servando = page.locator('#answers .clue--answer', { hasText: 'SERVANDO' });
      assert.ok((await servando.locator('.clue__name').textContent()).indexOf('José Servando') === 0, 'full name shown before the hint');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("a `disabled` month hides the board for players but still previews under ?debug", async () => {
    // January is configured but ships `disabled: true` until its clues are
    // finalized. Update/remove this test when January goes live (disabled off).
    let r = await open('/sopa-de-metros/?date=2027-01-15');
    try {
      assert.strictEqual(await r.page.locator('.board').evaluate((el) => el.hidden), true, 'board hidden for players');
      assert.ok((await r.page.locator('#win-notice').textContent()).indexOf('Reto no disponible') !== -1, 'sin-reto notice');
    } finally { await r.context.close(); }

    r = await open('/sopa-de-metros/?date=2027-01-15&debug=true');
    try {
      assert.strictEqual(await r.page.locator('.board').evaluate((el) => el.hidden), false, 'board shown under ?debug');
      assert.strictEqual(await r.page.locator('.cell').count(), 144, 'a full grid under ?debug');
      assert.strictEqual(await r.page.locator('#game-title').textContent(), 'Sopa de metros: enero');
    } finally { await r.context.close(); }
  });

  test("a solved month stays locked on reload (no replay without debug)", async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 1000 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.route('**/www.gstatic.com/**', (r) => r.abort());
    try {
      await page.goto(server.baseUrl + '/sopa-de-metros/?date=2026-12-15', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);
      await page.evaluate(solveBoard);
      await page.waitForTimeout(150);
      // Reload the same month: restores straight into the solved/won state.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(400);
      assert.strictEqual(await page.locator('#progress-count').textContent(), '10 / 10', 'restored solved');
      assert.strictEqual(await page.locator('#win-notice').evaluate((el) => el.hidden), false, 'win banner on reload');
      assert.strictEqual(await page.locator('.actions').evaluate((el) => el.hidden), true, 'no replay button in normal play');
      // The board is inert once won: tapping a cell changes nothing.
      const before = await page.locator('.cell--sel').count();
      await page.locator('.cell').first().dispatchEvent('click');
      await page.waitForTimeout(80);
      assert.strictEqual(await page.locator('.cell--sel').count(), before, 'taps ignored on a solved board');
    } finally {
      await context.close();
    }
  });

  test("a month with no config shows the 'sin reto' state", async () => {
    const { context, page, errors } = await open('/sopa-de-metros/?date=2099-01-15');
    try {
      assert.strictEqual(await page.locator('#game-title').textContent(), 'Sopa de metros: enero');
      assert.strictEqual(await page.locator('.board').evaluate((el) => el.hidden), true, 'board hidden');
      assert.strictEqual(await page.locator('.progress').evaluate((el) => el.hidden), true, 'progress hidden');
      assert.strictEqual(await page.locator('#pistas-group').evaluate((el) => el.hidden), true, 'pistas hidden');
      assert.strictEqual(await page.locator('#leaderboard').evaluate((el) => el.hidden), true, 'leaderboard hidden');
      assert.strictEqual(await page.locator('.sign__sub').evaluate((el) => el.hidden), true, 'subtitle hidden');
      assert.strictEqual(await page.locator('.dek').first().evaluate((el) => el.hidden), true, 'intro hidden');
      assert.strictEqual(await page.locator('#win-notice').evaluate((el) => el.hidden), false, 'notice shown');
      assert.ok((await page.locator('#win-notice').textContent()).indexOf('Reto no disponible') !== -1, 'sin-reto copy');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("debug mode always shows a board, falling back when the month has no config", async () => {
    // 2099-01 has no config; under ?debug it falls back to the newest
    // configured month (latestConfiguredMonth(), currently 2027-01) so the
    // game is always playable in debug.
    const { context, page, errors } = await open('/sopa-de-metros/?date=2099-01-15&debug=true');
    try {
      assert.strictEqual(await page.locator('.board').evaluate((el) => el.hidden), false, 'board shown in debug');
      assert.strictEqual(await page.locator('.cell').count(), 144, 'a full grid');
      assert.strictEqual(await page.locator('#game-title').textContent(), 'Sopa de metros: enero', 'titled for the fallback month');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("the debug 'Completar reto' button solves the board instantly", async () => {
    const { context, page, errors } = await open('/sopa-de-metros/?date=2026-12-15&debug=true');
    try {
      assert.strictEqual(await page.locator('#solve-btn').isVisible(), true, 'solve button shown in debug');
      await page.locator('#solve-btn').click();
      await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('#progress-count').textContent(), '10 / 10', 'all solved');
      assert.strictEqual(await page.locator('#win-notice').evaluate((el) => el.hidden), false, 'win banner shown');
      assert.ok((await page.locator('.cell--found').count()) > 0, 'found cells colored');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("the Nueva sopa replay button is debug-only", async () => {
    let r = await open('/sopa-de-metros/?date=2026-12-15');
    try {
      assert.strictEqual(await r.page.locator('.actions').evaluate((el) => el.hidden), true, 'hidden in normal play');
    } finally { await r.context.close(); }
    r = await open('/sopa-de-metros/?date=2026-12-15&debug=true');
    try {
      assert.strictEqual(await r.page.locator('.actions').evaluate((el) => el.hidden), false, 'shown under ?debug=true');
      assert.strictEqual(await r.page.locator('#restart-btn').isVisible(), true);
    } finally { await r.context.close(); }
  });

  test("the debug month navigator steps whole months (and is debug-only)", async () => {
    // Hidden in normal play.
    let r = await open('/sopa-de-metros/?date=2027-01-15');
    try {
      assert.strictEqual(await r.page.locator('#date-debug').evaluate((el) => el.hidden), true, 'nav hidden without debug');
    } finally { await r.context.close(); }

    r = await open('/sopa-de-metros/?date=2027-01-15&debug=true');
    try {
      assert.strictEqual(await r.page.locator('#date-debug').evaluate((el) => el.hidden), false, 'nav shown under ?debug');
      assert.strictEqual(await r.page.locator('#game-title').textContent(), 'Sopa de metros: enero');
      assert.strictEqual(await r.page.locator('#sign-sub').textContent(), 'Personajes de la historia de México', 'enero subtitle from config');
      // Prev steps a whole month back to December's configured board.
      await r.page.locator('#date-prev').click();
      await r.page.waitForTimeout(150);
      assert.strictEqual(await r.page.locator('#game-title').textContent(), 'Sopa de metros: diciembre', 'prev -> previous month');
      assert.strictEqual(await r.page.locator('#sign-sub').textContent(), 'Topónimos del náhuatl', 'subtitle follows the navigated month');
      assert.strictEqual(await r.page.locator('.board').evaluate((el) => el.hidden), false, 'December board shown');
      assert.strictEqual(await r.page.locator('.cell').count(), 144, 'full grid after nav');
      // Two months forward from December lands on an unconfigured February -> sin reto.
      await r.page.locator('#date-next').click();
      await r.page.waitForTimeout(100);
      await r.page.locator('#date-next').click();
      await r.page.waitForTimeout(150);
      assert.strictEqual(await r.page.locator('#game-title').textContent(), 'Sopa de metros: febrero', 'stepped two months on');
      assert.strictEqual(await r.page.locator('.board').evaluate((el) => el.hidden), true, 'unconfigured month hides the board');
      assert.ok((await r.page.locator('#win-notice').textContent()).indexOf('Reto no disponible') !== -1, 'sin-reto notice');
      // Back to a configured month restores the board.
      await r.page.locator('#date-prev').click();
      await r.page.waitForTimeout(150);
      assert.strictEqual(await r.page.locator('#game-title').textContent(), 'Sopa de metros: enero', 'board returns on a configured month');
      assert.strictEqual(await r.page.locator('.cell').count(), 144);
      assert.strictEqual(r.errors.length, 0, 'no page errors: ' + r.errors.join('; '));
    } finally { await r.context.close(); }
  });

  test("the leaderboard shows the empty state, then prompts for an alias after a solve", async () => {
    const { context, page, errors } = await open('/sopa-de-metros/?date=2026-12-15');
    try {
      // Firebase is unreachable in the sandbox, so the standings read empty.
      assert.strictEqual(await page.locator('#leaderboard').evaluate((el) => el.hidden), false, 'leaderboard visible');
      assert.strictEqual(await page.locator('#leaderboard-alias-row').evaluate((el) => el.hidden), true, 'no alias row before solving');
      assert.strictEqual(await page.locator('#leaderboard-status').evaluate((el) => el.hidden), false, 'empty-state status shown');
      assert.ok((await page.locator('#leaderboard-status').textContent()).indexOf('Sé el primero') !== -1, 'empty-state copy');
      await page.evaluate(solveBoard);
      await page.waitForTimeout(150);
      // No site-wide alias in a fresh context -> the claim-your-spot input appears.
      assert.strictEqual(await page.locator('#leaderboard-alias-row').evaluate((el) => el.hidden), false, 'alias row shown after solving');
      assert.strictEqual(await page.locator('#leaderboard-alias-row input').count(), 1, 'alias input present');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  test("?print hides the chrome/progress/intro/leaderboard and moves the clues to the right column", async () => {
    const { context, page, errors } = await open('/sopa-de-metros/?print&date=2026-12-15');
    try {
      const displayNone = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).display === 'none');
      assert.strictEqual(await displayNone('.toolbar-tools'), true, 'right-hand toolbar icons hidden');
      // The top-left branding stays.
      assert.strictEqual(await displayNone('.brand'), false, 'branding bar kept');
      assert.strictEqual(await displayNone('.brand__text'), false, 'branding name kept');
      assert.strictEqual(await displayNone('.progress'), true, 'progress hidden');
      assert.strictEqual(await displayNone('.dek'), true, 'intro paragraphs hidden');
      assert.strictEqual(await displayNone('#leaderboard'), true, 'leaderboard hidden');
      // The puzzle itself still renders, with the clues in the right column.
      assert.strictEqual(await page.locator('.board').evaluate((el) => el.hidden), false, 'board still shown');
      assert.strictEqual(await page.locator('.cell').count(), 144, 'full grid');
      assert.strictEqual(await page.locator('#pistas-group').evaluate((el) => getComputedStyle(el).gridColumnStart), '2', 'clues in the right column');
      assert.strictEqual(await displayNone('.print-url'), false, 'the game URL footer is shown in print');
      assert.ok((await page.locator('.print-url').textContent()).indexOf('metrordle.com/sopa-de-metros') !== -1, 'URL footer reads the game URL');
      assert.strictEqual(await displayNone('.print-link'), true, 'the Imprimir link is hidden in print');
      assert.strictEqual(errors.length, 0, 'no page errors: ' + errors.join('; '));
    } finally {
      await context.close();
    }
  });

  const failed = await runAll();
  await browser.close();
  server.stop();
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
