# WerkWort

A static, privacy-first trainer for **technical vocabulary, an interactive 88-lesson German grammar course, active grammar sentence practice from A1–C1, and TELC B2 listening practice**. It runs entirely in the browser and is designed for GitHub Pages.

## Features

- Deterministic daily technical-vocabulary set
- **Interactive grammar course:** 88 original lessons in 14 sections (word order, Konjunktiv II, Passiv, prepositions, verb complements, tenses, modal verbs, nouns and pronouns, adjectives, indirect speech, subordinate clauses, special words, sentence conversion, commas and spoken German)
  - Every lesson has a plain-English explanation, a rule/formula, when-to-use notes, 3+ German/English examples, mistake and contrast notes, and 3+ checked exercises (multiple choice, fill in the blank, word ordering) with hints and explanations
  - Course overview with CEFR (A1–C1) and progress filters, search, section progress, **Continue learning**, lesson mastery (80% first-try score), retry, and per-lesson sticky progress
  - Keyboard-friendly exercises (Enter checks, native radios and buttons, ä/ö/ü/ß helper keys), mobile-first layout, and full offline use after the first load
- 48 original active-grammar sentence cards across A1, B1, B2, and C1 (flashcard-style Practice, separate from the grammar course)
- Configurable practice sessions from 1–100 cards, with pause and resume
- Seven-day TELC B2 YouTube listening plan with local completion tracking
- Curated B2 resource shelf for Quizlet, Card2Brain, Brainscape, and official Goethe practice
- Optional vocabulary practice by field, level, and mode
- German word and example-sentence speech via the Web Speech API
- Again / Hard / Good / Easy spaced repetition
- Weekly and monthly progress
- Searchable 150-term technical library
- Saved-word dashboard and dedicated saved-word practice
- Listen-first mode
- Local export, import, and reset
- Offline support after the first successful load
- Responsive, keyboard-accessible interface

> The vocabulary is aligned with CEFR B2–C1 and Goethe-Zertifikat practice skills. It is original editorial content, not an official Goethe-Institut word list.

## Run locally

```bash
python -m http.server 4173
```

Open `http://127.0.0.1:4173/`.

## Test

```bash
npm run check
```

The pure domain suites cover deterministic selection, deduplication, spaced repetition, date boundaries, progress aggregation, and the grammar course: the 88-lesson structure and minimum content (3+ examples, 3+ exercises, 2+ formats per lesson), answer checking, mastery and retry bookkeeping, progress sanitising for import, search/filtering, and the offline cache list. `npm run validate` validates the vocabulary, grammar-practice, listening, resource, and grammar-course schemas.

`npm run smoke` runs the browser flow (including the grammar course: search, lesson content, incorrect and correct answers for all three exercise formats, persistence, 320 px layout, offline reload, and export/import/reset) while the local server is active. Playwright is not a project dependency; install it separately and, if needed, point the script at it:

```bash
npm i --no-save playwright && npx playwright install chromium
python -m http.server 4173 &
PLAYWRIGHT_MODULE=$PWD/node_modules/playwright/index.mjs npm run smoke
```

## Add vocabulary

1. Add a permanent, unique entry to `content/catalog.json`.
2. Keep `level` to `B2` or `C1` and include the German/English example pair.
3. Increment `catalogVersion`.
4. Run `npm run validate`.

Never reuse an ID. Corrections should keep the ID and increment the entry revision so existing learner progress remains attached.

## Grammar course content

The course lives in `content/grammar-course.json` (`schemaVersion` 1). It contains `sections` and 88 `lessons`; each lesson has `id` (`gc-01` … `gc-88`, never reused), `number`, `sectionId`, `level`, `title`, `summary`, `explanation`, `rule`, `whenToUse`, `examples` (`de`, `en`, optional `note`), `mistakes` (`note`, optional `wrong`/`right`) and `exercises`. Exercise types: `choice` (`options`, `answer`), `fill` (`prompt` with one `___`, accepted `answers`) and `order` (shuffled `tokens`, accepted `answers`); each has an optional `hint` and a required `explanation`. `**bold**` markers highlight the key word in text and examples. `src/grammar-course.js` validates the schema (`npm run validate`) and the 88 titles are pinned in `scripts/grammar-toc.js`. When you change a lesson, keep its `id`; the learner's progress is stored per lesson and exercise id.

The grammar rules are independently paraphrased and aligned chapter by chapter with *Grammatik aktiv B2–C1* (Cornelsen). Examples and exercises are original WerkWort practice material and may combine closely related grammar beyond a chapter’s page spread; textbook exercises are not reproduced. Each lesson records its source page range in `sourceRef`.

## Scheduling contract

- **Again:** due in 10 minutes; enters relearning.
- **Hard:** first interval 1 day, then grows by 1.2×; ease decreases.
- **Good:** 1 day, 3 days, then current interval × ease.
- **Easy:** first interval 4 days, then current interval × ease × 1.3.

All progress is stored under the namespaced browser key `werkwort.state.v1`. Grammar-course progress is kept in the `grammarCourse` object of that state (per lesson: answers per exercise, completion, best first-try score), so **Export, Import, and Reset progress include it automatically**. Older exports without `grammarCourse` still import cleanly, and unknown lessons or malformed values are dropped on import. Offline support uses a service worker (network first, cached copy when offline); the cache version (`werkwort-v7`) and asset list live in `sw.js`.
