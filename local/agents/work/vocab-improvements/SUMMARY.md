# Vocab improvements — summary

## Result

- 99/99 existing entries improved.
- 5 batches: 1–20, 21–40, 41–60, 61–80, 81–99.
- Content fields updated only: `pos`, `ipa`, `meaning`, `example`, `sub`.
- Preserved: `id`, `word`, `srs`, `history`, `extraNotes`.

## Counts

From `merge-report.json`:

- changed entries: 99
- pos: 16
- ipa: 19
- meaning: 86
- example: 45
- sub: 99 (all entries now have a word-family/synonym note)
- entries with multiple POS: 19

## Validation

- All 99 ids present exactly once, no duplicates.
- All `pos` values valid and canonical.
- All IPA values wrapped in `/.../`.
- All content fields non-empty.
- `srs` and `history` verified byte-identical to the backup.
- `npm run test:import` passes.
- Live API at `/api/vocab` returns 99 updated words.

## Backup

`data/vocab.backup-2026-12-13T08-44-35-170Z.json`

## Multi-POS additions

Examples: `alternative`, `novel`, `initial`, `bother`, `diet`, `lift`, `exit`,
`talk`, `south/north/west/east`, `roundabout`, `rise`, `plunge`.

## Known judgement calls

- `reject` stays verb-only because the noun has a different pronunciation.
- `supplement` stays noun-only; verb form is noted in `sub`.
- `next to` is tagged `prep`.
- Some IPA variants are defensible alternatives (e.g. `sauna`, `hygienic`,
  `supervisor`); the chosen forms follow common learner-dictionary GA.
