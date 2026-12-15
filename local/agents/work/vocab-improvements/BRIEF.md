# Vocab improvement brief

## Goal

Improve the **content fields** of existing vocabulary entries in `data/vocab.json`.
Preserve identity and SRS data exactly.

## Input

Read `data/vocab.json` and work only on the assigned `id` range.

## Output

Write exactly one JSON file per batch:

`local/agents/work/vocab-improvements/proposals/batch-<NN>.json`

Shape:

```json
{
  "batch": "01",
  "ids": [1, 2],
  "entries": [
    {
      "id": 1,
      "word": "obtain",
      "pos": "verb",
      "ipa": "/əbˈteɪn/",
      "meaning": "đạt được; có được",
      "example": "You need to obtain a student visa before you move abroad.",
      "sub": "obtainable /əbˈteɪnəbl/ (adj); obtainment /əbˈteɪnmənt/ (n)"
    }
  ]
}
```

Include **every assigned id exactly once**. Do not add or remove ids.

## Hard constraints

- **DO NOT edit** `data/vocab.json`, source code, or any other file.
- Preserve `id` and `word` exactly as they appear in `data/vocab.json`.
- Do not touch `srs`, `history`, `extraNotes`, or any non-content field.
- Only these `pos` values are valid: `noun`, `verb`, `adj`, `adv`, `prep`, `phrase`.
- Multiple POS values must be comma-separated in this canonical order:
  `noun,verb,adj,adv,prep,phrase`.
- `ipa` must be wrapped in `/.../`. Use General American IPA as the main style.
  For phrases, transcribe the whole phrase.
- All fields must be non-empty strings after trimming.

## Quality rules

1. **POS**: add genuinely applicable extra POS values (e.g. `novel` → `adj,noun`;
   `rise` → `verb,noun`; `lift` → `noun,verb`). Do not invent rare/archaic senses.
2. **IPA**: correct errors and missing slashes. Keep stress marks and syllable
   boundaries consistent with the existing data style.
3. **Meaning**: concise, natural Vietnamese; separate distinct senses with `;`.
   Cover the main sense(s) matching the POS values.
4. **Example**: one natural English sentence, IELTS 5.5–6.0 level, actually using
   the word/phrase. Prefer everyday or study-abroad contexts. No meta commentary.
5. **Sub**: word family / synonym / short usage note. Include IPA + POS for word
   forms where useful. Keep it under roughly 120 characters.
6. For existing entries that are already good, keep them unless a clear
   improvement exists. Do not rewrite just for the sake of rewriting.
7. Use standard spelling and punctuation. Avoid duplicate entries in `sub`.

## Self-check before finishing

- JSON parses.
- `entries.length` equals the number of assigned ids.
- No duplicate ids.
- Every entry has all 6 content fields plus `id`.
- Every `pos` token is in the allowed set.
- Every `ipa` starts and ends with `/`.
- `word` matches the source exactly.
