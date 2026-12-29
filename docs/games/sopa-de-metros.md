# Sopa de metros (`/sopa-de-metros/`, monthly)

- **`/sopa-de-metros/`** - a **monthly** word-search challenge (sopa de
  letras - the folder's a pun on it). In the `GAMES` catalog with both
  `display` flags on, so it's listed on the `/juegos/` index and eligible
  for the end-screen "sigue jugando hoy" suggestions (see `docs/systems.md`)
  - but still `noindex`, and precached
  (`sw.js`'s own `PRECACHE_URLS`, both the
  directory and its `index.html`, same as the real games), so a change to
  it needs a `CACHE_NAME` bump that `tests/meta/sw-cache-version.test.js`
  enforces off that list. Same scaffolding as the real games
  (shared.css/shared.js, the pre-paint theme snippet, `.sign`/`.btn-*`,
  shared `.notice--*` banners) and now the vendored Firebase SDK +
  `firebase-config.js` for its leaderboard.

## Monthly cadence & materialized config

  Unlike the daily games, Sopa de metros runs **one curated board per
  calendar month**, and each month features its **own set of stations** (not
  the same words rearranged). There is **no runtime board generator and no
  seed**: the page's `MONTHLY_PUZZLES` map, keyed by `'YYYY-MM'`, holds one
  entry per month, and **that entry is the sole source of truth for
  everything month-specific** - nothing month-specific is hardcoded elsewhere
  in the page. Each entry carries:
  - `grid` - a fully **materialized 12×12 letter grid** (12 strings of 12
    chars) with the month's words hidden in it.
  - `subtitle` - the month's theme, shown under the title in `.sign__sub`
    (December's is "Topónimos del náhuatl", January's "Personajes de la
    historia de México"); set per month, so nothing theme-specific is
    hardcoded in the page.
  - `intro` - the first intro paragraph (`.sign-intro` `.dek`), describing
    this month's clue nature (December: toponym meanings; January: historical
    figures). The second `.dek` (how-to-play) is shared across months. Set per
    month like `subtitle`, so the clue-nature copy isn't hardcoded.
  - `words` - the answers hidden in that grid (the clue data: the uppercase,
    accent-free `word`, its `lineIds`, and optionally an `era` (a gray badge -
    a stage of Mexican history), a full `name`, and `senses`; see "Clues,
    meanings & references" below).
  - `references` - the authoritative sources for this month's answers, keyed
    by the index each sense's `refs` array cites (see below).
  - `celebration.glyphs` *(optional)* - the win-burst emoji for the month
    (December's are festive: 🎄 🎁 ⛄ ❄️ ⭐ 🔔); omit it to fall back to the
    page-level `DEFAULT_GLYPHS` (a neutral 🎉 ✨ 🎊 🚇 ⭐ set).
  - `disabled` *(optional)* - `true` holds a configured month back: players
    get the "sin reto" state even though its grid/words exist, until the clues
    are finalized (`isMonthReady()`). It still previews under `?debug`, so the
    board and answers can be checked before it goes live; remove the line (or
    set it `false`) to release the month.

  The active month is `getDateKey(getEffectiveToday())`'s `YYYY-MM` prefix (so
  `?date=` still previews other months), and the `<h1>` title derives from it
  (`Sopa de metros: <mes>`, via the shared `MONTH_NAMES`). **To add a month,
  drop a new entry into `MONTHLY_PUZZLES`** with its own grid, words and
  references.
  - A month **with no entry** (or whose grid/words are missing or a word
    isn't present, or that is marked `disabled`) renders the **"sin reto"
    state**: the board, progress, clue lists, actions, subtitle and intro
    paragraphs are hidden and a `.notice--info` ("Reto no disponible") says the
    challenge isn't ready yet. **Under `?debug=true` the game is always shown**
    - a disabled month previews directly, and an unconfigured active month
    falls back to the newest configured month (`latestConfiguredMonth()`) so
    the board can still be exercised.
  - The month's stations are **located in its grid at load**
    (`locateWords(grid, words)`/`findWord()` scan the 8 directions), returning
    each word's cells in config order - this drives the found-cell shade
    coloring (below) and, if any word isn't present, flags the config as
    malformed and falls back to the "sin reto" state rather than rendering
    an unsolvable board. The `.line-bar__badge--sm` roundel a Pistas clue
    leads with (one of a station's `lineIds`) is picked from a
    `monthKey + '-sopa-lines'` seeded stream, stable for the month.

## Solve-once lock

  Found progress persists per month to `'metrordle-sopa:' + monthKey`
  (found state + a `leaderboardSubmitted` flag; the grid is a fixed config,
  rebuilt and re-overlaid on reload). This is also the **no-replay lock**: a
  player who already solved a month restores straight into the won state
  (win banner shown, board inert via `onCellTap`'s `state.won` guard) with
  no way to start over. Two **debug-only** (`?debug=true`)
  buttons sit in the `.actions` row, hidden entirely in normal play:
  **"Nueva sopa"** clears the month's progress and replays the same board
  (overriding the lock), and **"Completar reto"** (`solveAll()`) marks every
  word found and runs the win flow (banner + celebration) so the completed
  state and animation can be checked without playing.

  A third **debug-only** control, the `#date-debug` navigator above the sign
  (the shared `.date-debug`/`.btn-secondary--chev` markup the daily games use),
  steps the board between months. Because Sopa is monthly, its chevrons move a
  whole **month** at a time (not a day): `shiftMonth(±1)` sets a mid-month
  `navDate` - which takes priority over `?date=`/real today, like the daily
  games' `debugDate` - and `loadMonth()` re-resolves that month's config
  without a reload, showing its board or its "sin reto" state (so an
  unconfigured month previews as "Reto no disponible", no fallback once you're
  navigating). "Nueva sopa"/"Completar reto" follow the navigated month. The
  label reads the month name + year.

## Clues, meanings & references

  The player sees only the clues (a numbered `.clues` list), never the
  words; each clue is led by `.line-bar__badge--sm` roundel(s) (colored from
  `MetroShared.LINES`, wrapped in `.clue__lines`). A word may also carry an
  **era** - a stage of Mexican history - rendered as a neutral gray
  **`.clue__era`** badge (the paper-well/ink-soft pill from `/design`'s badge
  language), shown in both lists since it's a category, not the answer.
  Each word carries **zero or more senses** (`{meaning, etym?, refs?}`): a
  Pistas clue shows the hint(s) joined with "o" (Culhuacán has **two**
  attested readings; some January people have **no** hint - just the line +
  era badges), on a flex row so a wrapped clue stays in its text column.
  Clues sit in two numbered, headed lists (`buildClueItem()`/`renderClues()`):
  "Pistas" (unfound, original order) and "Respuestas" (solved, in
  `state.foundOrder` order), each group hidden while empty. A **solved** word
  in Respuestas shows **all** its lines, the revealed word + era, then - where
  present - its full **`name`** (`.clue__name`, December's toponyms have none;
  January's people do) **before** the hint, then each sense's meaning with its
  `[n]` **citation marker(s)** (`refs` is an array, so one hint can cite
  several sources - Eugenia has two) and, where present, a muted **etymology**
  breakdown line. A "Referencias" list at the page bottom (`renderRefs()`)
  links the full authoritative source per `[n]` from the month's own
  `references` array (the array index IS the `[n]`). The **name, citations,
  etymology and the Referencias list are rendered only for solved words**, so
  neither the full name nor a reference URL (both carry the answer) ever
  reveals an unfound word.

## Interaction, coloring & celebration

  Tap a cell to anchor; an 8-neighbour tap locks a direction and extends;
  each further tap must be the next cell in that direction. A run spelling a
  target word (either orientation) locks it green - found words cycle 4
  green shades (`.cell--g0..g3`), colored once at load (`colorWords()`,
  Welsh-Powell over the word-adjacency graph - two words adjacent when any
  cells are within Chebyshev 1, shared cells included) so no two touching or
  crossing words share a shade regardless of solve order, which is what lets
  you tell contiguous words apart. A tap breaking the line starts a fresh
  attempt; re-tapping the live selection cancels it. Progress is a rounded
  "X / 10 palabras" bar; the win banner (`.notice--success`) sits above it.
  Completing the board fires a one-shot celebration (`celebrate()`): a burst
  of the month's glyphs (its `celebration.glyphs`, or `DEFAULT_GLYPHS`; a
  random one per particle, 100 particles) erupts from the progress bar over a
  page-local `.celebration-fx` canvas. The burst physics (`CELEBRATION`:
  count/force/gravity/spin) are shared across months - only the glyphs are
  per-month. It fires only on a live solve (from `markFound`), never on a
  reload of an already-won board, and honors
  `MetroShared.prefersReducedMotion()`.

## Leaderboard (data model)

  Sopa's leaderboard is deliberately unlike the others: it has **no score**,
  only **when** you solved the month's challenge, ranked ascending so the
  earliest solver tops it. Collection
  `sopa-de-metros-leaderboard/{monthKey}/entries/{aliasId}` (monthKey, not a
  dateKey), doc `{ alias, submittedAt }`, `submittedAt == request.time`
  (server-stamped). The `firestore.rules` block is **create-only** (no
  update/delete), so a player's first solve time is locked in and can't be
  pushed later by a resubmit - **a manual Firebase-console deploy that must
  land before/with the code**, like every rules change (see
  `docs/leaderboards.md`). On a live solve `submitScore()` writes the entry
  via `MetroShared.submitLeaderboardScore(..., monthKey, alias, {}, {})` -
  no-op without a site-wide alias (from `/configurar`) or under a `?debug`
  dry-run, guarded by the persisted `leaderboardSubmitted` flag. The page
  renders the standings in a **"Primeros en resolver"** block (shared
  `.leaderboard` markup, below the clue lists): `renderLeaderboard()` fetches
  the earliest `LEADERBOARD_SIZE` solvers
  (`getTopLeaderboardScores(..., [['submittedAt','asc']])`, the player's own
  row pinned in via `myAliasId`) and shows each as rank + alias + the solve
  **date** (`formatSolveDate`, day + short month) in place of a score. The row
  is built to **match `/tablero/`'s Sopa board exactly**: the date goes in the
  shared `.leaderboard__score--plain` cell, followed by an always-empty
  `.leaderboard__streak` slot (Sopa has no streak), so the in-game board and
  the cross-game one look identical. An
  inline **alias-entry row** (`renderAliasRow()`) appears only to a *solved*
  player with no site-wide alias, so they can claim their spot; a request-id
  guard keeps a slow fetch from painting over the refresh `submitScore()`
  fires on a successful write.

## Desktop layout, print view & PDF export

  At `min-width: 900px` the page becomes a **two-column** layout (`.sign`
  grid): the letter grid on the left, the title + instructions + progress on
  the right, with the clue lists / leaderboard / references full-width below.

  **`?print`** sets `data-print` on `<html>` (before first paint, next to the
  theme snippet) for a clean, paper-friendly view: it hides the right-hand
  toolbar icons (`.toolbar-tools` - theme/refresh/gear; the left-hand branding
  stays), the progress bar, the two intro paragraphs, the leaderboard and the
  footer, and moves the **Pistas** clue list into the right column beside the
  title. These `[data-print]` styles aren't gated behind the 900px breakpoint
  (A4/Letter are narrower), so they set up their own two columns.

  **`scripts/sopa-pdf.js`** (`yarn sopa:pdf`, or `node scripts/sopa-pdf.js`)
  renders that print view to a **Letter, landscape** PDF via headless Chromium
  (Playwright - the same dependency the test suite uses). It serves the repo
  over a throwaway static server (the page uses absolute asset paths) with
  `/vendor/firebase/*` withheld so `firebase` stays undefined (no leaderboard
  in print anyway), drives `/sopa-de-metros/?print&date=<month>`, and prints.
  Defaults to the current month; `--month YYYY-MM` picks another (a month with
  no `MONTHLY_PUZZLES` entry errors out rather than printing the "sin reto"
  state), `--out` sets the file. Month-suffixed output PDFs are gitignored.

  The repo also carries **`sopa-de-metros.pdf`** (root) - the committed
  current-month export, served at `/sopa-de-metros.pdf` and linked from the
  page by a **"Versión para imprimir"** link in the header, above the intro
  paragraphs (`.print-link`, web-only; hidden in `?print`). **Regenerate it
  when the month's board changes:**
  `node scripts/sopa-pdf.js --out sopa-de-metros.pdf`, then commit the PDF -
  this `--out` path is deliberately not the gitignored `sopa-de-metros-*.pdf`
  pattern.

## Board editor (`/sopa-de-metros/editor/`)

  An **internal authoring tool** for building a month's board, at
  `sopa-de-metros/editor/index.html`. `noindex`, unlinked, and deliberately
  **self-contained** (its own inline CSS/JS, a tighter CSP with no gstatic/
  googleapis, and its own copy of the Metro line table mirroring
  `MetroShared.LINES`) - it loads **neither `shared.css`/`shared.js` nor
  Firebase**, so it's independent of the game runtime and not precached (no
  `CACHE_NAME` coupling). It only shares the pre-paint theme snippet, so it
  follows the site's light/dark choice.

  Flow: define the month's **stations** (a datalist autocompletes real station
  names and auto-fills their line ids; names are normalized to the uppercase,
  accent-free grid form), **place** each on an empty 12×12 grid by tapping a
  start then an end cell (a hover preview shows the path, red on a letter
  collision; crossing words share cells), **Rellenar vacíos** fills the rest
  with random letters from the full Spanish alphabet (A–Z plus Ñ), weighted
  toward the words' own letters so most filler blends in, and
  **Intercambiar** swaps two letters for fine-tuning. The same solver,
  8-direction `findWord` and Welsh-Powell `colorWords` as the game drive the
  live found/missing state and shading, so a **validation pill** mirrors the
  game's load guards (all placed, no blanks, ≤4 shades, valid `YYYY-MM`). It
  **exports the full `MONTHLY_PUZZLES['YYYY-MM']` entry** - the grid plus a
  `words` scaffold (`word` + `lineIds` + a `senses` stub) and an empty
  `references: []` - leaving the meanings, etymologies and references to be
  filled in by hand. Every action **autosaves** to `localStorage`
  (`sopa-editor-v2`, one slot) - the board, word list, month key and the
  **undo/redo history** - so a reload (or coming back later) restores exactly
  where you left off, undo included. **Deshacer/Rehacer** (also Ctrl/Cmd+Z and
  Ctrl/Cmd+Shift+Z) step through recent actions - placements, swaps, fills,
  word adds/removes - as full-state snapshots. Blank cells serialize as `·` so
  a half-built board stores at full 12-char width.
