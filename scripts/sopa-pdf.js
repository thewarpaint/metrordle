#!/usr/bin/env node
'use strict';

// Render a printable PDF of a Sopa de metros monthly puzzle.
//
// It drives the real game page in its ?print layout (grid left, title +
// clues right, no chrome/progress/intro/leaderboard - see
// sopa-de-metros/index.html's [data-print] styles) through headless
// Chromium and prints it to a Letter PDF. Reusing the page means the grid,
// Metro line-colour badges, fonts and Náhuatl clue text all come for free,
// and stay in sync with the game.
//
// Usage:
//   node scripts/sopa-pdf.js                   # current month
//   node scripts/sopa-pdf.js --month 2026-12   # a specific month (YYYY-MM)
//   node scripts/sopa-pdf.js --out path.pdf    # choose the output file
//
// Requires Playwright (the same dependency the Playwright test suite uses:
// `cd tests && yarn install`). The page uses absolute asset paths
// (/shared.css, ...), so a tiny static server over the repo root serves it;
// /vendor/firebase/* is withheld so `firebase` stays undefined and no
// Firestore call is attempted (the print view has no leaderboard anyway).

const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  ({ chromium } = require(path.join(__dirname, '..', 'tests', 'node_modules', 'playwright')));
}

const REPO_ROOT = path.resolve(__dirname, '..');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function startStaticServer() {
  const server = http.createServer(function (req, res) {
    let urlPath = decodeURIComponent(req.url.split('?')[0]);
    // Keep `firebase` undefined (no leaderboard in the print view) - same as
    // the Playwright suite's static server.
    if (urlPath.indexOf('/vendor/firebase/') === 0) { res.writeHead(404); res.end(); return; }
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const filePath = path.normalize(path.join(REPO_ROOT, urlPath));
    if (filePath !== REPO_ROOT && filePath.indexOf(REPO_ROOT + path.sep) !== 0) { res.writeHead(403); res.end(); return; }
    fs.readFile(filePath, function (err, data) {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () { resolve(server); });
  });
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--month') out.month = argv[++i];
    else if (argv[i] === '--out') out.out = argv[++i];
    else throw new Error('Unknown argument: ' + argv[i]);
  }
  if (out.month && !/^\d{4}-\d{2}$/.test(out.month)) {
    throw new Error('--month must be YYYY-MM, got: ' + out.month);
  }
  return out;
}

function todayYmd() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // The page derives the month from the dateKey's YYYY-MM; day 15 is safely
  // mid-month. For the current month, use today's real date.
  const dateStr = args.month ? args.month + '-15' : todayYmd();
  const monthKey = dateStr.slice(0, 7);
  const outPath = path.resolve(args.out || ('sopa-de-metros-' + monthKey + '.pdf'));

  const server = await startStaticServer();
  const port = server.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = [];
    page.on('pageerror', function (e) { errors.push(e.message); });

    const url = 'http://127.0.0.1:' + port + '/sopa-de-metros/?print&date=' + dateStr;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(400);

    // A month with no MONTHLY_PUZZLES entry renders the "sin reto" state
    // (board hidden) - there's nothing to print.
    const boardHidden = await page.locator('.board').evaluate(function (el) { return el.hidden; }).catch(function () { return true; });
    const cells = await page.locator('.cell').count();
    if (boardHidden || cells !== 144) {
      throw new Error('No puzzle is configured for ' + monthKey + ' (the page shows the "sin reto" state). Add its grid to MONTHLY_PUZZLES, or pass --month for a month that has one.');
    }

    // Let web fonts settle so the PDF uses them, not a fallback.
    await page.evaluate(function () { return document.fonts ? document.fonts.ready : null; });
    // The [data-print] layout is plain (screen) CSS, so render the PDF under
    // screen media rather than Chromium's default print emulation.
    await page.emulateMedia({ media: 'screen' });

    await page.pdf({
      path: outPath,
      printBackground: true,
      format: 'Letter',
      landscape: true,
      margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
    });

    console.log('Wrote ' + outPath + ' (' + monthKey + ')');
    if (errors.length) console.warn('Note - page errors during render:', errors);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(function (err) {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
