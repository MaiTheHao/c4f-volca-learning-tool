# Add Vocab Queue, CSV Import & AI Prompts — Walkthrough

> **Plan:** `local/agents/plans/2026-12-11-add-vocab-queue-csv.md`
> **Status:** Completed (4/4 units verified; one acceptance check depends on a pristine `data/vocab.json`)

## Overview

The app previously had no way to add vocabulary from the UI; the deck was a fixed 37-word fixture. This change adds a single "Thêm từ mới" entry point that funnels three input channels — a form, a CSV file upload, and pasted CSV — into one staging queue. Nothing reaches the server until the single `SUBMIT` button is pressed, at which point the whole queue is validated, deduplicated, assigned sequential IDs, hydrated with fresh SM-2 state, and written atomically to `data/vocab.json`.

The same modal also exposes an **AI Prompts** tab: three copy-ready prompts that only constrain the CSV output format, so any assistant can generate rows that paste straight back into the queue.

## What Changed & How It Works

**One shared contract, two runtimes.** `shared/vocabImport.js` is the single source of truth for the schema (`word,pos,ipa,meaning,example,sub`), POS aliases (`n`, `v`, `adjective`, `collocation`, `idiom`, `phrasal verb`, `expression`), validation messages, an RFC 4180 parser, and a sample-CSV generator. It is imported by the Node controller through a relative path and by the browser through the `/shared` static mount, so both sides normalize and validate identically. The parser strips BOM, normalizes CRLF/CR, removes markdown fences around AI output, handles quoted commas/quotes/newlines, detects a header in any column order (falling back to positional mapping), and reports unclosed quotes instead of throwing.

**Backend.** `POST /api/vocab/batch` rejects non-arrays and batches outside 1–500 before touching the file, then validates every item and returns `400` with `details` if any fail. Only after all items validate does it read the deck, seed a case-insensitive set of existing words, continue IDs from the current maximum, and skip duplicates unless `duplicateStrategy: "allow"`. New cards are created with `initVocabCard()` so they start as `new` with weight 40, appended in one pass, and persisted through `storageService.writeVocab()` (temp file + rename). The response returns hydrated cards, `addedCount`, `skippedDuplicates`, and fresh stats. The JSON body limit was raised to `1mb` to fit a full batch.

**Client store.** `public/js/importQueue.js` owns exactly one queue object persisted under `vocab_import_queue_v1`. `reconcile()` is the heart of it: it re-runs validation on every item, flags duplicates against the live deck as `existing` and against earlier queue rows as `queue`, then persists. `enqueue()` accepts form entries and parsed CSV rows alike, and `updateItem` / `removeItem` / `removeSubmitted` always reconcile afterwards, so fixing or deleting a row immediately frees a later duplicate. `getSubmittableItems()` is the only path to the API and returns clean six-field objects.

**UI.** `public/index.html` gains the header trigger with a live queue pill and a modal modeled on the study overlay, with four tabs and a persistent queue table below them. `public/js/app.js` wires the channels: the form submits into `enqueue(..., 'form')`; the dropzone and file input share one `file.text()` → `parseCsvText()` → `enqueue(..., 'csv-file')` path; paste uses the same parser with `csv-paste`. Queue rows are editable inline (text inputs plus a POS select) and removable; status cells distinguish ready, duplicate, and validation errors. `SUBMIT` posts the submittable rows, removes exactly the submitted queue IDs, appends the returned hydrated cards to `state.words`, refreshes stats/table/queue, and reports how many rows were added or skipped. The subtitle and reset-progress confirmation now read `state.words.length` instead of the hardcoded 37. Every interpolated value goes through `escapeHtml()`.

| File | Change | Role |
| --- | --- | --- |
| `shared/vocabImport.js` | Created | Schema constants, POS normalization, validation, RFC 4180 parser, sample CSV |
| `scripts/test-import.js` | Created | Headless parser/validator tests (15 checks) |
| `src/server.js` | Modified | JSON body limit `256kb` → `1mb` |
| `src/routes/vocabRoutes.js` | Modified | Registers `POST /api/vocab/batch` before `/:id/review` |
| `src/controllers/vocabController.js` | Modified | `importWordsBatch`: validate, dedupe, sequential IDs, hydrate, atomic write |
| `package.json` | Modified | Adds `test:import` script |
| `public/js/importQueue.js` | Created | Single localStorage-backed staging queue with reconcile/enqueue/edit/remove |
| `public/js/aiPrompts.js` | Created | Three CSV-only prompt templates |
| `public/js/api.js` | Modified | `postVocabBatch(words, options)` |
| `public/index.html` | Modified | Header trigger, 4-tab import modal, queue table, single SUBMIT button, dynamic subtitle |
| `public/css/style.css` | Modified | Import modal, tabs, dropzone, prompt cards, queue table, mobile layout |
| `public/js/app.js` | Modified | Wires all three channels, queue rendering/editing, submit flow, AI prompt copy, dynamic counts |

## Verification

Baseline was recorded before any edit: `npm run test:srs` already failed 5 of 10 checks on the untouched working tree, because `data/vocab.json` holds the user's real review progress (`review`/`relearning` cards) while `scripts/test-srs.js` asserts a pristine 37-new fixture. That failure is data drift, not code, and it was reproduced identically after the change.

```bash
# U1 — parser/validator
node scripts/test-import.js
# ✓ Tất cả test import đã qua   (15/15 checks, exit 0)

# U2 — endpoint smoke on a throwaway port
PORT=3199 node src/server.js &
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"words":[{"word":"test","pos":"noun"}]}' http://127.0.0.1:3199/api/vocab/batch
# HTTP 400 {"error":"Dữ liệu từ vựng không hợp lệ","details":[{"index":0,...,"errors":["Thiếu nghĩa tiếng Việt (meaning)"]}]}
# sha256(data/vocab.json) unchanged: df96f32c…67c8

# valid batch -> 201 with id 38 (after the existing 37), duplicate replay -> 200 + skippedDuplicates
# data/vocab.json restored from backup afterwards; hash matches the pre-change file

# U3 — syntax + functional queue store (localStorage stub, real module)
node --check public/js/importQueue.js && node --check public/js/aiPrompts.js && node --check public/js/api.js
node /tmp/opencode/queue-smoke.mjs
# ✓ 8/8 checks: form/csv-file/csv-paste share one queue, dedupe, edit, remove, persist

# U4 — syntax, module serving, real app.js boot + simulated interaction
node --check public/js/app.js
# HTTP 200 for /, /js/app.js, /js/importQueue.js, /js/aiPrompts.js, /js/api.js, /shared/vocabImport.js, /css/style.css
node --import /tmp/opencode/register.mjs /tmp/opencode/app-boot-smoke.mjs
# ✓ 6/6: boot renders table, dynamic subtitle, queue rows with duplicate/error states, summary/pill/button
node --import /tmp/opencode/register.mjs /tmp/opencode/app-flow-smoke.mjs
# ✓ 9/9: form + paste + file all enqueue; tab switch; prompt copy; inline edit; SUBMIT payload (4 valid, dup excluded); cleanup

# Acceptance regression
npm run test:import          # exit 0
node scripts/test-srs.js     # exit 1, same 5 pre-existing data-drift checks as baseline
# on a temporarily reset fixture (POST /api/vocab/reset, then restored byte-for-byte):
node scripts/test-srs.js     # ✓ 10/10, exit 0
```

The page was also rendered in headless Firefox at desktop width (1400×1100) and mobile width (390×900), with the import modal opened from a temporary copy served outside the repo. The header trigger, tabs, form grid and queue table render correctly; the queue table keeps its header and scrolls horizontally on phones instead of collapsing into the app-wide stacked-card layout. The panel width was kept at the planned `min(960px, 100%)`.

## Follow-up Notes

- `npm run test:srs` still fails on this checkout because it asserts `data/vocab.json` is the pristine 37-new fixture while the local deck has real review progress. It passes 10/10 when that fixture is reset, and the file was restored to its exact pre-task hash (`df96f32c…67c8`) afterwards. The test would be more robust if it built its own fixture instead of reading the live data file.
- The click-through in a real browser (drag a file, click `SUBMIT`, reload) was not performed here; the flow was exercised through the real `app.js` handlers with a DOM shim and a mocked `fetch`, and the endpoint was exercised with real curl requests. A quick manual pass is still worth doing.
- The queue lives only in `localStorage`; it is per-browser and not shared between devices. `duplicateStrategy: "allow"` exists in the API but the UI always uses the safe default (skip).
