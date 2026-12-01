'use strict';

// Covers /tablero/, the read-only cross-game leaderboard browser: the same
// prev/next date-nav each game's own ?debug=true mode uses (see
// index.html's #date-debug), gated behind that same param - hidden by
// default, shown only under ?debug=true. Each board's title links to its
// game (deep-linking to the shown date under ?debug=true only). Plus one leaderboard section per game
// (metrordle-leaderboard, laberinto-leaderboard, memoria-leaderboard,
// metroguessr-leaderboard, clasificador-leaderboard), each reusing that
// game's own collection/orderBySpecs/score-formatting - see
// tablero/index.html's GAMES array - plus the shared
// MetroShared.buildStreakBadge() (shared.js) 🔥 × N badge (N > 1 only)
// every one of those five games' rows gets - also used by Metrordle/
// Laberinto/Memoria's own in-page leaderboards (see
// tests/metrordle|laberinto|memoria/leaderboard.test.js). Metro Crush's
// own section isn't covered by this file yet - it does have the same
// streak concept (see AGENTS.md), just not exercised here. Also covers
// the two .stat-grid/.stat-box tiles above the boards (unique aliases,
// total entries that day) - these are NOT debug-gated, unlike the
// date-nav.
//
// This sandboxed test environment can't reach Firestore at all
// (gstatic.com is unreachable), so the "real data" checks stub
// MetroShared.getTopLeaderboardScores() via a route-intercepted,
// patched shared.js (same trick used to produce the leaderboard
// screenshots during development) rather than exercising a real query -
// see tests/shared/leaderboard-query.test.js for coverage of that
// function's own real query-construction/extraFields logic instead.

const assert = require('assert');
const { chromium } = require('playwright');
const { startServer, test, runAll } = require('../lib/harness');

const SAMPLE_DATA = {
  'metrordle-leaderboard': [
    { id: 'fer', alias: 'Fer', attempts: 2, hardMode: true, streak: 5 },
    // streak: 1 ("played today" but not yet a streak worth calling
    // out) and no streak field at all (predates the field) should both
    // render nothing - see buildStreakBadge()'s own N > 1 threshold.
    { id: 'eduardo', alias: 'Eduardo', attempts: 2, hardMode: false, streak: 1 },
    // A loss (lost: true) should render "-" instead of a number,
    // already placed last here since this stub returns entries as-is,
    // unsorted - the real sort itself is covered by
    // tests/shared/leaderboard-query.test.js instead.
    { id: 'carla', alias: 'Carla', attempts: 5, hardMode: false, lost: true, streak: 0 },
  ],
  'laberinto-leaderboard': [
    { id: 'karla', alias: 'Karla', stations: 9, transfers: 1 },
  ],
  'memoria-leaderboard': [
    { id: 'pao', alias: 'Pao', score: 7, streak: 0 },
  ],
  'metroguessr-leaderboard': [
    { id: 'oscar', alias: 'Oscar', attempts: 1, hardMode: true, streak: 12 },
    { id: 'diego', alias: 'Diego', attempts: 5, hardMode: false, lost: true, streak: 0 },
  ],
  'clasificador-leaderboard': [
    { id: 'valeria', alias: 'Valeria', score: 23, hardMode: true, streak: 3 },
  ],
  // Monthly board: ranked by solve time (submittedAt, ms), no score field.
  'sopa-de-metros-leaderboard': [
    { id: 'lupita', alias: 'Lupita', submittedAt: Date.UTC(2026, 11, 1, 8, 0) },
    { id: 'memo', alias: 'Memo', submittedAt: Date.UTC(2026, 11, 2, 9, 30) },
  ],
};

async function stubLeaderboardData(page, dataByCollection) {
  await page.route('**/shared.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const patched = body + `
      (function () {
        var DATA = ${JSON.stringify(dataByCollection)};
        window.MetroShared.getTopLeaderboardScores = function (collectionName) {
          return Promise.resolve(DATA[collectionName] || []);
        };
      })();
    `;
    await route.fulfill({ response, body: patched });
  });
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch();

  test('hides the date picker and links each title to its game by default, and degrades gracefully with no reachable Firebase', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      assert.strictEqual(await page.locator('#date-debug').isVisible(), false, 'the date picker should be hidden without ?debug=true');
      assert.strictEqual(await page.$eval('#metrordle-link', (el) => el.getAttribute('href')), '/', 'the title should link to the game with no date/debug params');
      assert.strictEqual(await page.$eval('#laberinto-link', (el) => el.getAttribute('href')), '/laberinto/', 'the title should link to the game with no date/debug params');
      assert.strictEqual(await page.locator('.admin-board__link').count(), 0, 'the old "Ver este día en ___" links should be gone');

      // The stat tiles are NOT debug-gated - they should still show
      // (as 0/0, with no reachable Firebase) regardless.
      assert.strictEqual(await page.locator('#admin-stats').isVisible(), true, 'the stat tiles should render even with no reachable Firebase');
      assert.strictEqual(await page.locator('#admin-stat-users').textContent(), '0');
      assert.strictEqual(await page.locator('#admin-stat-games').textContent(), '0');

      for (const key of ['metrordle', 'laberinto', 'memoria']) {
        const statusVisible = await page.locator('#' + key + '-status').isVisible();
        assert.strictEqual(statusVisible, true, key + ' should show the empty-state message when Firebase is unreachable');
        const rowCount = await page.locator('#' + key + '-list .leaderboard__row').count();
        assert.strictEqual(rowCount, 0, key + ' should render no rows');
      }

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('?debug=true shows the date picker, defaulting to today', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(server.baseUrl + '/tablero/?debug=true', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      assert.strictEqual(await page.locator('#date-debug').isVisible(), true, 'the date picker should be visible under ?debug=true');

      const labelText = await page.locator('#date-debug-label').textContent();
      assert.ok(/^\d{4}-\d{2}-\d{2}( \(hoy\))?$/.test(labelText), 'expected a YYYY-MM-DD date label, got: ' + labelText);
      assert.ok(labelText.endsWith('(hoy)'), 'the initial date should be today\'s, got: ' + labelText);

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('under ?debug=true, the date picker moves across dates, and each title\'s deep link tracks the shown date', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(server.baseUrl + '/tablero/?debug=true', { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);

      const initialLabel = await page.locator('#date-debug-label').textContent();
      const initialDateKey = initialLabel.replace(' (hoy)', '');

      await page.click('#date-prev');
      await page.waitForTimeout(200);
      const prevLabel = await page.locator('#date-debug-label').textContent();
      assert.notStrictEqual(prevLabel, initialLabel, 'the label should change after clicking the previous-day chevron');

      const prevDateKey = prevLabel.replace(' (hoy)', '');
      // Local date components throughout, not toISOString() (which
      // converts to UTC and could land on the wrong calendar day
      // depending on the test runner's timezone) - matches how the app
      // itself builds a date key (see shared.js's getDateKey()).
      const expectedPrev = new Date(initialDateKey + 'T00:00:00');
      expectedPrev.setDate(expectedPrev.getDate() - 1);
      const pad2 = (n) => String(n).padStart(2, '0');
      const expectedPrevKey = expectedPrev.getFullYear() + '-' + pad2(expectedPrev.getMonth() + 1) + '-' + pad2(expectedPrev.getDate());
      assert.strictEqual(prevDateKey, expectedPrevKey, 'expected the previous calendar day');

      const metrordleHref = await page.$eval('#metrordle-link', (el) => el.getAttribute('href'));
      assert.strictEqual(metrordleHref, '/?debug=true&date=' + prevDateKey, 'the deep link should point at the currently shown date');

      await page.click('#date-next');
      await page.waitForTimeout(200);
      const backLabel = await page.locator('#date-debug-label').textContent();
      assert.strictEqual(backLabel, initialLabel, 'clicking next should return to the original date');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('renders each game\'s sample leaderboard data with that game\'s own ranking and score formatting', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await stubLeaderboardData(page, SAMPLE_DATA);
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      // Metrordle: badge (left) + fixed-width number (right), per row -
      // see index.html's own leaderboard for the same two-slot layout.
      const metrordleRows = page.locator('#metrordle-list .leaderboard__row');
      assert.strictEqual(await metrordleRows.count(), 3);
      assert.strictEqual(await metrordleRows.nth(0).locator('.leaderboard__alias-name').textContent(), 'Fer');
      assert.strictEqual(await metrordleRows.nth(0).locator('.leaderboard__score-badge').textContent(), '🧠');
      assert.strictEqual(await metrordleRows.nth(0).locator('.leaderboard__score-number').textContent(), '2');
      assert.strictEqual(await metrordleRows.nth(0).locator('.leaderboard__streak').textContent(), '🔥 × 5', 'a streak of 5 (>1) should show');
      assert.strictEqual(await metrordleRows.nth(1).locator('.leaderboard__alias-name').textContent(), 'Eduardo');
      assert.strictEqual(await metrordleRows.nth(1).locator('.leaderboard__score-badge').textContent(), '');
      assert.strictEqual(await metrordleRows.nth(1).locator('.leaderboard__streak').textContent(), '', 'a streak of 1 (not > 1) should show nothing');
      // A lost entry (Carla) renders "-" instead of a number.
      assert.strictEqual(await metrordleRows.nth(2).locator('.leaderboard__alias-name').textContent(), 'Carla');
      assert.strictEqual(await metrordleRows.nth(2).locator('.leaderboard__score-number').textContent(), '-', 'a lost entry should show "-", not a number');

      // Laberinto: "stations±transfers" single cell. The board renders at
      // the real "today", which is past the sum-scoring cutover
      // (2026-10-23), so the separator is "+" ("9+1"). No streak field on
      // this one entry at all (predates the feature) - same nothing-shown
      // outcome as Eduardo's streak: 1 above.
      const laberintoScore = await page.$eval('#laberinto-list .leaderboard__score--plain', (el) => el.textContent);
      assert.strictEqual(laberintoScore, '9+1');
      const laberintoStreak = await page.$eval('#laberinto-list .leaderboard__streak', (el) => el.textContent);
      assert.strictEqual(laberintoStreak, '', 'a missing streak field should show nothing, not "undefined" or an error');

      // Memoria: badge + fixed-width score number (same two-slot layout as
      // Metrordle's). streak: 0 (a real, valid value - Memoria submits on a
      // loss too) is still not > 1, so nothing shows.
      const memoriaScore = await page.$eval('#memoria-list .leaderboard__score-number', (el) => el.textContent);
      assert.strictEqual(memoriaScore, '7');
      const memoriaStreak = await page.$eval('#memoria-list .leaderboard__streak', (el) => el.textContent);
      assert.strictEqual(memoriaStreak, '', 'a streak of 0 should show nothing');

      // Metroguessr: same badge (left) + fixed-width number (right)
      // layout as Metrordle's, added once Metroguessr grew its own
      // normal/hard mode split.
      const metroguessrRows = page.locator('#metroguessr-list .leaderboard__row');
      assert.strictEqual(await metroguessrRows.count(), 2);
      assert.strictEqual(await metroguessrRows.nth(0).locator('.leaderboard__alias-name').textContent(), 'Oscar');
      assert.strictEqual(await metroguessrRows.nth(0).locator('.leaderboard__score-badge').textContent(), '🧠');
      assert.strictEqual(await metroguessrRows.nth(0).locator('.leaderboard__score-number').textContent(), '1');
      assert.strictEqual(await metroguessrRows.nth(0).locator('.leaderboard__streak').textContent(), '🔥 × 12', 'a double-digit streak should still render correctly');
      // A lost entry (Diego) renders "-" instead of a number.
      assert.strictEqual(await metroguessrRows.nth(1).locator('.leaderboard__alias-name').textContent(), 'Diego');
      assert.strictEqual(await metroguessrRows.nth(1).locator('.leaderboard__score-number').textContent(), '-', 'a lost entry should show "-", not a number');

      // Clasificador: same badge (left) + number (right) layout as
      // Metrordle's/Metro Crush's own, added once this game grew its
      // own normal/hard mode split.
      const clasificadorBadge = await page.$eval('#clasificador-list .leaderboard__score-badge', (el) => el.textContent);
      assert.strictEqual(clasificadorBadge, '🧠');
      const clasificadorScore = await page.$eval('#clasificador-list .leaderboard__score-number', (el) => el.textContent);
      assert.strictEqual(clasificadorScore, '23');
      const clasificadorStreak = await page.$eval('#clasificador-list .leaderboard__streak', (el) => el.textContent);
      assert.strictEqual(clasificadorStreak, '🔥 × 3', 'a streak of 3 (>1) should show');

      // No empty-state message should show once real entries render.
      for (const key of ['metrordle', 'laberinto', 'memoria', 'clasificador']) {
        const statusVisible = await page.locator('#' + key + '-status').isVisible();
        assert.strictEqual(statusVisible, false, key + ' should hide the empty-state message once it has entries');
      }

      // 8 unique aliases (fer, eduardo, carla, karla, pao, oscar, diego,
      // valeria - none overlap) across 8 total entries (3+1+1+2+1,
      // Metro Crush's own collection isn't in SAMPLE_DATA so
      // contributes 0).
      assert.strictEqual(await page.locator('#admin-stat-users').textContent(), '8');
      assert.strictEqual(await page.locator('#admin-stat-games').textContent(), '8');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('an entry with no computed .rank (e.g. a hand-written fixture, or a stale cached shared.js) still renders a sane "#N", never the literal "#undefined"', async () => {
    // SAMPLE_DATA above never sets .rank on any of its entries - it's a
    // hand-authored fixture standing in for a real getTopLeaderboardScores()
    // response the way every "real data" test in this repo builds one -
    // exactly the shape that shipped "#undefined" once already (see
    // shared.js's own formatRank() comment). This test locks in the fix:
    // MetroShared.formatRank() falls back to the entry's own array
    // position instead of rendering the literal string "undefined".
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    const warnings = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => { if (msg.type() === 'warning') warnings.push(msg.text()); });
    try {
      await stubLeaderboardData(page, SAMPLE_DATA);
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const metrordleRows = page.locator('#metrordle-list .leaderboard__row');
      const ranks = await metrordleRows.locator('.leaderboard__rank').allTextContents();
      assert.deepStrictEqual(ranks, ['#1', '#2', '#3'], 'a missing .rank should fall back to the entry\'s own array position, not render "#undefined"');

      assert.ok(warnings.some((w) => w.indexOf('missing its own .rank') !== -1), 'a missing .rank should be logged, not silently papered over - got warnings: ' + JSON.stringify(warnings));

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('shows Memoria\'s, Metro Crush\'s, and Clasificador\'s own all-time high score next to their sections, fed by MetroShared.getHighScoreRecord() - and stays hidden when there is no record yet', async () => {
    // Unlike every other section on this page, the record isn't scoped
    // to the shown date at all (records/{gameKey} has no date dimension
    // - see shared.js's own getHighScoreRecord()), so it's stubbed
    // independently of stubLeaderboardData()/SAMPLE_DATA above.
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.route('**/shared.js', async (route) => {
        const response = await route.fetch();
        const body = await response.text();
        const patched = body + `
          (function () {
            var RECORDS = {
              memoria: { score: 39, alias: '🐱', dateKey: '2026-09-20', gameNumber: 30 },
              metrocrush: null,
              clasificador: { score: 59, alias: 'Tío Leo', dateKey: '2026-10-10', gameNumber: 1 },
            };
            window.MetroShared.getHighScoreRecord = function (gameKey) {
              return Promise.resolve(RECORDS[gameKey] || null);
            };
          })();
        `;
        await route.fulfill({ response, body: patched, headers: { 'content-type': 'application/javascript', 'cache-control': 'no-store' } });
      });
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      assert.strictEqual(await page.locator('#memoria-record').isVisible(), true, 'Memoria has a real record - should show');
      assert.strictEqual(await page.locator('#memoria-record').textContent(), '🏆 39 por 🐱 · #30 · 20 sep 2026');

      assert.strictEqual(await page.locator('#metrocrush-record').isVisible(), false, 'no Metro Crush record yet - should stay hidden, not show "undefined"');

      assert.strictEqual(await page.locator('#clasificador-record').isVisible(), true, 'Clasificador has a real record - should show');
      assert.strictEqual(await page.locator('#clasificador-record').textContent(), '🏆 59 por Tío Leo · #1 · 10 oct 2026');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('renders the monthly Sopa de metros board: solve-date cells (no score), a month-name title, and kept out of the day tallies', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await stubLeaderboardData(page, SAMPLE_DATA);
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const rows = page.locator('#sopa-de-metros-list .leaderboard__row');
      assert.strictEqual(await rows.count(), 2, 'both monthly solvers render');
      assert.strictEqual(await rows.nth(0).locator('.leaderboard__alias-name').textContent(), 'Lupita');
      // Solve date, not a score: a plain cell with text, and no numeric score.
      const dateCell = await rows.nth(0).locator('.leaderboard__score--plain').textContent();
      assert.ok(dateCell && dateCell.trim().length > 0, 'the solve date renders in the score column, got: ' + JSON.stringify(dateCell));
      assert.strictEqual(await rows.nth(0).locator('.leaderboard__score-number').count(), 0, 'no numeric score column for a monthly board');
      // No streak concept for Sopa - the badge slot stays empty.
      assert.strictEqual(await rows.nth(0).locator('.leaderboard__streak').textContent(), '', 'no streak badge for Sopa');

      // The title shows a month name, not a "#N" puzzle number.
      const num = await page.locator('#sopa-de-metros-num').textContent();
      assert.ok(num && num.charAt(0) !== '#' && num.trim().length > 0, 'the title shows a month name, not #N, got: ' + JSON.stringify(num));

      // Still 8/8: a monthly board must not inflate the single-day tallies.
      assert.strictEqual(await page.locator('#admin-stat-users').textContent(), '8', 'Sopa de metros is excluded from the day tally');
      assert.strictEqual(await page.locator('#admin-stat-games').textContent(), '8');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('a Sopa de metros entry with a missing or unparseable timestamp renders a blank cell, never "Invalid Date"', async () => {
    const DATA = {
      'sopa-de-metros-leaderboard': [
        { id: 'ok', alias: 'Ok', submittedAt: Date.UTC(2026, 11, 3, 10, 0) },
        { id: 'missing', alias: 'Missing' },                 // no submittedAt at all
        { id: 'garbage', alias: 'Garbage', submittedAt: 'oops' }, // unparseable
      ],
    };
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await stubLeaderboardData(page, DATA);
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const cells = (await page.locator('#sopa-de-metros-list .leaderboard__score--plain').allTextContents()).map((c) => c.trim());
      assert.strictEqual(cells.length, 3, 'all three rows still render');
      assert.ok(cells.every((c) => c.indexOf('Invalid') === -1), 'no cell should show "Invalid Date", got: ' + JSON.stringify(cells));
      assert.strictEqual(cells.filter((c) => c.length > 0).length, 1, 'only the valid timestamp renders a date; the missing/unparseable ones are blank');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  const failed = await runAll();
  await browser.close();
  server.stop();
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
