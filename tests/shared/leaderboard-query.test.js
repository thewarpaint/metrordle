'use strict';

// Covers MetroShared.getTopLeaderboardScores()'s real Firestore
// query-construction logic (shared.js), using tests/lib/firestore-stub.js
// to fake just enough of the Firestore compat SDK's query surface to
// reproduce a real Firestore behavior no other test here exercises:
// .orderBy(field) EXCLUDES a document missing that field entirely from
// the results, rather than erroring or treating it as a default value.
// That's exactly what silently broke /tablero/'s Metroguessr leaderboard
// in production once hardMode was added to its orderBySpecs - every
// entry submitted before that (with no hardMode field at all) vanished
// from every query that ordered by it, with no error anywhere.
//
// Also covers the related options.extraFields parameter - which fields
// beyond orderBySpecs actually get copied from the Firestore document
// into the entry object a caller receives. This one isn't a Firestore
// quirk, it's this function's OWN behavior: only orderBySpecs fields
// were ever copied over until extraFields existed, which silently kept
// Metroguessr's own hintsUsed field (submitted correctly, but never
// requested via extraFields until this same change added it) from ever
// reaching that page's own renderLeaderboard() in production.
//
// Also covers the `lost` field Metrordle/Metroguessr now submit on a
// loss (see AGENTS.md's "Losses" section): a real Firestore query
// against realistic data proves a loss sorts after every win at the
// same attempts count, and - the same missing-field exclusion risk as
// hardMode above, avoided the same way - an entry predating this
// feature (no `lost` field at all) still appears in the results,
// ranked as a win, because orderBySpecs[0] deliberately stayed
// `attempts` (present on every entry ever written) rather than
// becoming `lost` itself.
//
// Every OTHER leaderboard test in this suite only reaches
// getTopLeaderboardScores()'s "Firebase unreachable, degrade
// gracefully" early return (this sandboxed environment can't reach a
// real Firestore project at all) - useful coverage in its own right,
// but it says nothing about whether the query itself is correct, which
// is what this file is for.
//
// Loads /tablero/ as the host page purely because it's the simplest
// existing caller of getTopLeaderboardScores() for an arbitrary
// collection/date - nothing here is specific to /tablero/ itself.

const assert = require('assert');
const { chromium } = require('playwright');
const { startServer, test, runAll } = require('../lib/harness');
const { installFirestoreStub } = require('../lib/firestore-stub');

async function main() {
  const server = await startServer();
  const browser = await chromium.launch();

  test('an entry missing a later orderBySpecs field (e.g. hardMode) still appears, ranked as if that field were false', async () => {
    const DATE = '2026-12-18';
    const FIXTURE = {
      'metroguessr-leaderboard': {
        [DATE]: [
          // Fewest attempts wins outright, regardless of hardMode.
          { id: 'dani', data: { alias: 'Dani', attempts: 1, hardMode: false, submittedAt: 4000 } },
          // Tied on attempts=2: hardMode:true beats hardMode:false beats
          // no hardMode field at all (treated as false) - Beto and Caro
          // then tiebreak on submittedAt ascending.
          { id: 'ana', data: { alias: 'Ana', attempts: 2, hardMode: true, submittedAt: 1000 } },
          { id: 'beto', data: { alias: 'Beto', attempts: 2, hardMode: false, submittedAt: 2000 } },
          // No hardMode field at all - simulates an entry submitted
          // before hardMode existed on this collection. The bug: a
          // compound Firestore orderBy('attempts').orderBy('hardMode')
          // query drops this row entirely instead of ranking it last
          // among its attempts=2 peers.
          { id: 'caro', data: { alias: 'Caro', attempts: 2, submittedAt: 3000 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/?date=' + DATE, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const rows = page.locator('#metroguessr-list .leaderboard__row');
      const names = await rows.locator('.leaderboard__alias-name').allTextContents();
      assert.deepStrictEqual(names, ['Dani', 'Ana', 'Beto', 'Caro'], 'expected Caro (no hardMode field) to still appear, ranked last among the attempts=2 tier');

      const badges = await rows.locator('.leaderboard__score-badge').allTextContents();
      assert.deepStrictEqual(badges, ['', '🧠', '', ''], 'expected only Ana (hardMode: true) to show the badge - Caro\'s missing field should NOT render as true');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('options.extraFields copies a display-only field (e.g. streak) into the returned entries - and omitting it leaves the field off, not erroring', async () => {
    const DATE = '2026-12-19';
    const FIXTURE = {
      'metrordle-leaderboard': {
        [DATE]: [
          { id: 'ana', data: { alias: 'Ana', attempts: 1, hardMode: false, streak: 7, submittedAt: 1000 } },
          // No streak field at all - simulates an entry submitted
          // before streak existed on this collection. Since streak is
          // never part of orderBySpecs, this must NOT be excluded from
          // the results the way a missing orderBySpecs field would be
          // (see the other test in this file) - it should just come
          // back with streak: undefined.
          { id: 'beto', data: { alias: 'Beto', attempts: 2, hardMode: false, submittedAt: 2000 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/?date=' + DATE, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const withExtraField = await page.evaluate((dateKey) => {
        return MetroShared.getTopLeaderboardScores('metrordle-leaderboard', dateKey, 5, [['attempts', 'asc'], ['hardMode', 'desc']], { extraFields: ['streak'] });
      }, DATE);
      assert.strictEqual(withExtraField[0].streak, 7, 'requesting streak via extraFields should copy it onto the entry');
      assert.strictEqual(withExtraField[1].streak, undefined, 'an entry missing the field entirely should come back with it undefined, not excluded or defaulted');
      assert.strictEqual(withExtraField.length, 2, 'a field missing from an entry, when it is NOT part of orderBySpecs, must never exclude that entry from the results');

      // The bug this guards against: Metroguessr's own hintsUsed field
      // was rendered by that page's renderLeaderboard() for a full PR
      // before its own getTopLeaderboardScores() call was ever updated
      // to actually request it - every real entry's badge silently
      // stayed empty in production despite the field being correctly
      // submitted, since nothing without extraFields ever copied it
      // from the Firestore document into the returned entry.
      const withoutExtraField = await page.evaluate((dateKey) => {
        return MetroShared.getTopLeaderboardScores('metrordle-leaderboard', dateKey, 5, [['attempts', 'asc'], ['hardMode', 'desc']], {});
      }, DATE);
      assert.strictEqual(withoutExtraField[0].streak, undefined, 'without extraFields, a non-orderBySpecs field should not be copied even when the document has it');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('a loss ranks after every win at the same attempts count, and an entry predating the lost field still appears, ranked as a win', async () => {
    const DATE = '2026-12-24';
    const FIXTURE = {
      'metrordle-leaderboard': {
        [DATE]: [
          { id: 'ana', data: { alias: 'Ana', attempts: 3, hardMode: false, lost: false, submittedAt: 1000 } },
          // Ties Caro's/Diego's own attempts=5 - lost: false (a
          // nail-biter win) must still rank ahead of a real loss at the
          // same count, which is the one case attempts asc alone can't
          // resolve on its own (see AGENTS.md's "Losses" section).
          { id: 'beto', data: { alias: 'Beto', attempts: 5, hardMode: false, lost: false, submittedAt: 2000 } },
          { id: 'caro', data: { alias: 'Caro', attempts: 5, hardMode: false, lost: true, submittedAt: 3000 } },
          // No lost field at all - simulates an entry submitted before
          // this feature shipped. attempts (not lost) stays
          // orderBySpecs[0], so this must NOT be excluded from the
          // results the way a missing orderBySpecs[0] field would be -
          // and must rank as a win (missing lost => false), not last.
          { id: 'diego', data: { alias: 'Diego', attempts: 5, hardMode: false, submittedAt: 500 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/?date=' + DATE, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const rows = page.locator('#metrordle-list .leaderboard__row');
      const names = await rows.locator('.leaderboard__alias-name').allTextContents();
      // Ana (3 attempts) first; then the attempts=5 tier, both wins
      // before the loss - Diego and Beto tiebreak on submittedAt
      // ascending (500 < 2000) - then Caro (the real loss) last.
      assert.deepStrictEqual(names, ['Ana', 'Diego', 'Beto', 'Caro'], 'expected Diego (no lost field) to appear and rank as a win, and Caro (the real loss) to rank last');

      const numbers = await rows.locator('.leaderboard__score-number').allTextContents();
      assert.deepStrictEqual(numbers, ['3', '5', '5', '-'], 'only the real loss should render "-"');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('every entry carries its real board rank, and options.myAliasId guarantees the caller\'s own entry is in the result even when ranked below limitCount', async () => {
    const DATE = '2026-12-25';
    // Seven entries, ranked 1-7 by attempts ascending - unique
    // submittedAt values make the order fully deterministic without
    // needing a tiebreak.
    const FIXTURE = {
      'metrordle-leaderboard': {
        [DATE]: [
          { id: 'p1', data: { alias: 'P1', attempts: 1, hardMode: false, submittedAt: 1000 } },
          { id: 'p2', data: { alias: 'P2', attempts: 2, hardMode: false, submittedAt: 2000 } },
          { id: 'p3', data: { alias: 'P3', attempts: 3, hardMode: false, submittedAt: 3000 } },
          { id: 'p4', data: { alias: 'P4', attempts: 4, hardMode: false, submittedAt: 4000 } },
          { id: 'p5', data: { alias: 'P5', attempts: 5, hardMode: false, submittedAt: 5000 } },
          { id: 'p6', data: { alias: 'P6', attempts: 6, hardMode: false, submittedAt: 6000 } },
          { id: 'p7', data: { alias: 'P7', attempts: 7, hardMode: false, submittedAt: 7000 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/?date=' + DATE, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const query = (myAliasId) => page.evaluate(({ dateKey, myAliasId }) => {
        return MetroShared.getTopLeaderboardScores('metrordle-leaderboard', dateKey, 5, [['attempts', 'asc']], myAliasId ? { myAliasId } : {});
      }, { dateKey: DATE, myAliasId });

      const plain = await query(null);
      assert.deepStrictEqual(plain.map((e) => e.alias), ['P1', 'P2', 'P3', 'P4', 'P5'], 'with no myAliasId, the plain top 5 by rank');
      assert.deepStrictEqual(plain.map((e) => e.rank), [1, 2, 3, 4, 5], 'every entry should carry its own real 1-based board rank');

      const rankedOutside = await query('p7');
      assert.deepStrictEqual(rankedOutside.map((e) => e.alias), ['P1', 'P2', 'P3', 'P4', 'P7'], 'P7 (rank 7, outside the top 5) should replace the last slot, not be left off the board entirely');
      assert.deepStrictEqual(rankedOutside.map((e) => e.rank), [1, 2, 3, 4, 7], 'P7\'s own row must show its REAL rank (7), not its position (5) in the returned list');
      assert.strictEqual(rankedOutside.length, 5, 'the list should never grow past the requested limit just to fit the caller in');

      const alreadyInTop = await query('p3');
      assert.deepStrictEqual(alreadyInTop.map((e) => e.alias), ['P1', 'P2', 'P3', 'P4', 'P5'], 'P3 is already within the top 5 - the list should be completely unchanged, not modified to move P3 anywhere');

      const notPlayingToday = await query('someone-not-on-the-board');
      assert.deepStrictEqual(notPlayingToday.map((e) => e.alias), ['P1', 'P2', 'P3', 'P4', 'P5'], 'an alias with no entry at all today should fall back to the plain top 5, not throw or shrink the list');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('MetroShared.rankAndSelect()/formatRank() are plain, directly-testable functions - no Firestore stub or network needed', async () => {
    // rankAndSelect() is the same sort/rank/myAliasId-substitution logic
    // getTopLeaderboardScores() runs internally (see the test above, via
    // a full Firestore-stub round trip) - pulled out into its own
    // function specifically so a test/fixture author can call it to
    // build already-correctly-ranked data instead of hand-writing a
    // .rank value (or forgetting to), which is exactly what shipped the
    // "#undefined" rendering bug once already (see shared.js's own
    // formatRank() comment, and tests/tablero/tablero.test.js's own
    // regression test for the rendering side of this).
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);

      const selected = await page.evaluate(() => {
        var entries = [
          { id: 'ana', alias: 'Ana', attempts: 1 },
          { id: 'beto', alias: 'Beto', attempts: 2 },
          { id: 'caro', alias: 'Caro', attempts: 3 },
          { id: 'diego', alias: 'Diego', attempts: 4 },
        ];
        return MetroShared.rankAndSelect(entries, [['attempts', 'asc']], 2, 'diego');
      });
      assert.deepStrictEqual(selected.map((e) => e.alias), ['Ana', 'Diego'], 'rankAndSelect() should apply the same top-N-plus-myAliasId substitution getTopLeaderboardScores() uses internally');
      assert.deepStrictEqual(selected.map((e) => e.rank), [1, 4], 'every entry rankAndSelect() returns should carry its own real 1-based rank, computed by the function itself - never left for the caller to set by hand');

      const formatted = await page.evaluate(() => {
        return {
          withRank: MetroShared.formatRank({ rank: 7 }, 0),
          withoutRank: MetroShared.formatRank({}, 2),
        };
      });
      assert.strictEqual(formatted.withRank, 7, 'a numeric .rank should be used as-is');
      assert.strictEqual(formatted.withoutRank, 3, 'a missing .rank should fall back to the given array position (index + 1), not "undefined"');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('Metro Crush\'s own hardMode field needs extraFields too, since (unlike Metrordle/Metroguessr) it is deliberately not part of orderBySpecs', async () => {
    // metrocrush-leaderboard ranks purely by score - hardMode already
    // doubles every point scored (see metrocrush/index.html's own
    // HARD_MODE_MULTIPLIER), so its own renderLeaderboard() never needs
    // it as a ranking tiebreak the way Metrordle/Metroguessr do. That's
    // exactly what let this slip through once already: entry.hardMode
    // was read for the 🧠 badge on both this page's own leaderboard and
    // /tablero/'s, but neither call ever named it in extraFields, so it
    // came back undefined for every real entry and the badge silently
    // never showed.
    const DATE = '2027-01-12';
    const FIXTURE = {
      'metrocrush-leaderboard': {
        [DATE]: [
          { id: 'ana', data: { alias: 'Ana', score: 900, hardMode: true, submittedAt: 1000 } },
          { id: 'beto', data: { alias: 'Beto', score: 500, hardMode: false, submittedAt: 2000 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/?date=' + DATE, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const withExtraField = await page.evaluate((dateKey) => {
        return MetroShared.getTopLeaderboardScores('metrocrush-leaderboard', dateKey, 5, [['score', 'desc']], { extraFields: ['hardMode'] });
      }, DATE);
      assert.strictEqual(withExtraField[0].hardMode, true, 'requesting hardMode via extraFields should copy it onto the entry');
      assert.strictEqual(withExtraField[1].hardMode, false, 'a real false value should come through as false, not undefined');

      const withoutExtraField = await page.evaluate((dateKey) => {
        return MetroShared.getTopLeaderboardScores('metrocrush-leaderboard', dateKey, 5, [['score', 'desc']], {});
      }, DATE);
      assert.strictEqual(withoutExtraField[0].hardMode, undefined, 'without extraFields, hardMode should not be copied even for a real hard-mode entry - this is the exact bug that shipped');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('submitLeaderboardScore() rejects with a machine-readable .code - firebase-unavailable when the SDK never loaded (so a caller can log WHY, since Firefox stacks omit the message)', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    try {
      // No Firestore stub: the SDK can't load (gstatic unreachable here), so
      // firebaseReady() is false - the submit should reject firebase-unavailable.
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);
      const result = await page.evaluate(() => {
        return MetroShared.submitLeaderboardScore('metrordle-leaderboard', '2027-01-01', 'Ana', { attempts: 3 }, {})
          .then(function () { return { code: null }; }, function (err) { return { code: err && err.code, message: err && err.message }; });
      });
      assert.strictEqual(result.code, 'firebase-unavailable', 'no reachable Firebase -> code firebase-unavailable, got ' + JSON.stringify(result));
      assert.strictEqual(result.message, 'Firebase not available', 'the message is still set too');
    } finally {
      await context.close();
    }
  });

  test('submitLeaderboardScore() rejects alias-required for an alias that is truthy but normalizes to empty (the submitScore() guard mismatch that could strand a player)', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    try {
      await installFirestoreStub(page, {}); // firebaseReady() is true here
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);
      const result = await page.evaluate(() => {
        // A whitespace-only alias is truthy (passes a game's own `if (!alias)`
        // guard) yet aliasDocId() normalizes it to '' - exactly the case that
        // reaches submitLeaderboardScore() and rejects.
        return MetroShared.submitLeaderboardScore('metrordle-leaderboard', '2027-01-01', '   ', { attempts: 3 }, {})
          .then(function () { return { code: null }; }, function (err) { return { code: err && err.code }; });
      });
      assert.strictEqual(result.code, 'alias-required', 'whitespace alias -> code alias-required, got ' + JSON.stringify(result));
    } finally {
      await context.close();
    }
  });

  test('normalizeAlias() never emits a lone surrogate when the length cap splits an emoji (invalid UTF-8 would break the Firestore write)', async () => {
    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);

      const result = await page.evaluate(() => {
        function lone(s) {
          return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
        }
        var split = 'A'.repeat(19) + '🚇'; // 21 UTF-16 units: the cap cuts the emoji in half
        var atCap = '🚇'.repeat(10);       // exactly 20 units, pairs intact
        var normSplit = MetroShared.normalizeAlias(split);
        return {
          normSplit: normSplit,
          splitLone: lone(normSplit),
          atCap: MetroShared.normalizeAlias(atCap),
          atCapLone: lone(MetroShared.normalizeAlias(atCap)),
          shortEmoji: MetroShared.normalizeAlias('🚇Ana'),
        };
      });

      assert.strictEqual(result.splitLone, false, 'a split emoji must not leave a lone surrogate');
      assert.strictEqual(result.normSplit, 'A'.repeat(19), 'the dangling half-emoji is dropped, leaving the 19 valid chars');
      assert.strictEqual(result.atCapLone, false, 'ten emoji that exactly fill the 20-unit cap stay valid');
      assert.strictEqual(result.atCap, '🚇'.repeat(10), 'emoji fully within the cap are preserved intact');
      assert.strictEqual(result.shortEmoji, '🚇Ana', 'a short emoji alias is untouched');

      assert.strictEqual(errors.length, 0, 'expected no page errors: ' + JSON.stringify(errors));
    } finally {
      await context.close();
    }
  });

  test('ordering by submittedAt returns it as millis (a number), so new Date() is valid and the ascending sort is correct - the Sopa de metros "Invalid Date" bug', async () => {
    // Sopa de metros is the only game that puts submittedAt in orderBySpecs.
    // getTopLeaderboardScores sets submittedAt to .toMillis() up front, but
    // the orderBySpecs copy loop used to re-read the raw Firestore Timestamp
    // over it - leaving entry.submittedAt a Timestamp object, which rendered
    // as "Invalid Date" on both this game's board and /tablero/, and made the
    // client-side sort a no-op (NaN compares). (Keyed by month, like Sopa.)
    const MONTH = '2026-12';
    const FIXTURE = {
      'sopa-de-metros-leaderboard': {
        [MONTH]: [
          { id: 'memo', data: { alias: 'Memo', submittedAt: 3000 } },
          { id: 'lupita', data: { alias: 'Lupita', submittedAt: 1000 } },
          { id: 'beto', data: { alias: 'Beto', submittedAt: 2000 } },
        ],
      },
    };

    const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await installFirestoreStub(page, FIXTURE);
      await page.goto(server.baseUrl + '/tablero/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);

      const entries = await page.evaluate((key) => {
        return MetroShared.getTopLeaderboardScores('sopa-de-metros-leaderboard', key, 5, [['submittedAt', 'asc']], {});
      }, MONTH);

      assert.deepStrictEqual(entries.map((e) => e.alias), ['Lupita', 'Beto', 'Memo'], 'ascending submittedAt must order the earliest solver first');
      entries.forEach((e) => {
        assert.strictEqual(typeof e.submittedAt, 'number', 'submittedAt must come back as millis, not a Timestamp object - got ' + typeof e.submittedAt);
        assert.ok(!isNaN(new Date(e.submittedAt).getTime()), 'new Date(submittedAt) must be a valid date, never "Invalid Date"');
      });
      assert.deepStrictEqual(entries.map((e) => e.submittedAt), [1000, 2000, 3000], 'the millis values come through intact');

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
