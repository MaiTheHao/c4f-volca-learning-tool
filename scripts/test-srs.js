#!/usr/bin/env node
/**
 * Kiem thu headless cho engine SRS (hermetic, khong doc data/).
 * Chay: node scripts/test-srs.js
 */
import assert from 'node:assert/strict';
import {
  CARD_STATE,
  RATING,
  calculateDynamicWeight,
  getStudyQueue,
  initVocabCard,
  previewNextIntervals,
  reviewCard
} from '../src/shared/algorithm.js';

const CONFIG = { enableFuzz: false, random: () => 0.5 };
const MINUTE = 60_000;
const DAY = 86_400_000;

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`  ✓ ${name}`);
  } catch (err) {
    checks.push(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
  }
}

const baseTime = Date.UTC(2026, 0, 5, 10, 0, 0);
function fixtureWord(overrides = {}) {
  return {
    id: 1,
    word: 'hello',
    pos: 'verb',
    meaning: 'xin chao',
    example: 'Hello world',
    ...overrides
  };
}
const word = initVocabCard(fixtureWord(), CONFIG, baseTime);

check('srsRatingTransitions: Again tren the moi -> learning 1 phut', () => {
  const next = reviewCard(word, RATING.AGAIN, baseTime, CONFIG);
  assert.equal(next.srs.state, CARD_STATE.LEARNING);
  assert.equal(next.srs.stepIndex, 0);
  assert.equal(next.srs.due, baseTime + MINUTE);
  assert.ok(next.srs.weight > word.srs.weight);
  assert.equal(next.srs.lapses, 0);
  assert.equal(next.srs.streak, 0);
});

check('srsRatingTransitions: Good 2 lan -> tot nghiep sang review 1 ngay', () => {
  const step1 = reviewCard(word, RATING.GOOD, baseTime, CONFIG);
  assert.equal(step1.srs.state, CARD_STATE.LEARNING);
  assert.equal(step1.srs.due, baseTime + 10 * MINUTE);
  const step2 = reviewCard(step1, RATING.GOOD, baseTime, CONFIG);
  assert.equal(step2.srs.state, CARD_STATE.REVIEW);
  assert.equal(step2.srs.interval, 1);
  assert.ok(step2.srs.due > baseTime);
});

check('srsRatingTransitions: Again tren the review -> lapses+1, relearning 10 phut', () => {
  const graduated = reviewCard(reviewCard(word, RATING.GOOD, baseTime, CONFIG), RATING.GOOD, baseTime, CONFIG);
  const lapsed = reviewCard(graduated, RATING.AGAIN, baseTime, CONFIG);
  assert.equal(lapsed.srs.lapses, 1);
  assert.equal(lapsed.srs.state, CARD_STATE.RELEARNING);
  assert.equal(lapsed.srs.due, baseTime + 10 * MINUTE);
  assert.ok(lapsed.srs.weight >= 60);
  assert.ok(lapsed.srs.easeFactor < graduated.srs.easeFactor);
  assert.equal(lapsed.srs.streak, 0);
  const later = initVocabCard(lapsed, CONFIG, baseTime + 10 * MINUTE);
  const dueWeight = calculateDynamicWeight(later.srs, baseTime + 10 * MINUTE);
  assert.ok(dueWeight >= 85);
});

check('srsRatingTransitions: history ghi lai va gioi han 10 muc', () => {
  let card = initVocabCard({ id: 999, word: 'test' }, CONFIG, baseTime);
  for (let i = 0; i < 15; i += 1) card = reviewCard(card, RATING.GOOD, baseTime + i * DAY, CONFIG);
  assert.equal(card.srs.history.length, 10);
  assert.equal(card.srs.history.at(-1).rating, RATING.GOOD);
});

check('srsQueueOrdering: uu tien learning den gio, roi review, xen the moi', () => {
  const now = baseTime;
  const learning = initVocabCard(
    { id: 'a', word: 'a', srs: { state: CARD_STATE.LEARNING, stepIndex: 0, due: now - MINUTE, interval: 0 } },
    CONFIG,
    now
  );
  const reviewDue = initVocabCard(
    { id: 'b', word: 'b', srs: { state: CARD_STATE.REVIEW, interval: 3, due: now - DAY, easeFactor: 2.5 } },
    CONFIG,
    now
  );
  const fresh = initVocabCard({ id: 'c', word: 'c' }, CONFIG, now);
  const future = initVocabCard(
    { id: 'd', word: 'd', srs: { state: CARD_STATE.REVIEW, interval: 10, due: now + 5 * DAY, easeFactor: 2.5 } },
    CONFIG,
    now
  );
  const deck = [future, fresh, reviewDue, learning];
  const queue = getStudyQueue(deck, { now, config: CONFIG, limit: 10 });
  assert.equal(queue[0].id, 'a');
  assert.deepEqual(new Set(queue.map((c) => c.id)), new Set(['a', 'b', 'c']));
  const ahead = getStudyQueue(deck, { now, config: CONFIG, limit: 10, includeAhead: true });
  assert.ok(ahead.some((c) => c.id === 'd'));
});

check('srsQueueOrdering: weight tinh lai theo thoi gian (the tre nang hon)', () => {
  const now = baseTime;
  const srs = { state: CARD_STATE.REVIEW, interval: 5, due: now - 10 * DAY, easeFactor: 2.5, lapses: 0, streak: 0 };
  const onTime = initVocabCard({ id: 'x', word: 'x', srs: { ...srs, due: now } }, CONFIG, now);
  const veryLate = initVocabCard({ id: 'y', word: 'y', srs }, CONFIG, now);
  const queue = getStudyQueue([onTime, veryLate], { now, config: CONFIG });
  assert.ok(queue[0].srs.weight > queue[1].srs.weight);
});

check('srsPreviewIntervals: fixture card -> keys 1..4, fuzz tat, deterministic', () => {
  const previews = previewNextIntervals(word, CONFIG, baseTime);
  assert.deepEqual(Object.keys(previews), ['1', '2', '3', '4']);
  assert.equal(previews[RATING.AGAIN], '1m');
  assert.equal(previews[RATING.HARD], '6m');
  assert.equal(previews[RATING.GOOD], '10m');
  assert.equal(previews[RATING.EASY], '4d');
  const again = previewNextIntervals(word, CONFIG, baseTime);
  assert.deepEqual(again, previews);
});

check('srsContentPreservation: engine giu nguyen field noi dung tuy y (RF2)', () => {
  const raw = fixtureWord({ id: 7, pinyin: 'nǐ hǎo', examplePinyin: 'Nǐ hǎo shìjiè', weirdField: 'giữ nguyên' });
  const init = initVocabCard(raw, CONFIG, baseTime);
  assert.equal(init.pinyin, 'nǐ hǎo');
  assert.equal(init.examplePinyin, 'Nǐ hǎo shìjiè');
  assert.equal(init.weirdField, 'giữ nguyên');
  const reviewed = reviewCard(init, RATING.GOOD, baseTime, CONFIG);
  assert.equal(reviewed.pinyin, 'nǐ hǎo');
  assert.equal(reviewed.examplePinyin, 'Nǐ hǎo shìjiè');
  assert.equal(reviewed.weirdField, 'giữ nguyên');
  const previews = previewNextIntervals(init, CONFIG, baseTime);
  assert.deepEqual(Object.keys(previews), ['1', '2', '3', '4']);
  assert.equal(init.pinyin, 'nǐ hǎo');
  assert.equal(init.examplePinyin, 'Nǐ hǎo shìjiè');
  const queued = getStudyQueue([init], { now: baseTime, config: CONFIG });
  assert.equal(queued[0].pinyin, 'nǐ hǎo');
  assert.equal(queued[0].examplePinyin, 'Nǐ hǎo shìjiè');
  assert.equal(queued[0].weirdField, 'giữ nguyên');
});

check('srsInputNotMutated: review/preview/queue khong doi input', () => {
  const raw = fixtureWord({ id: 8, pinyin: 'hǎo', examplePinyin: 'Hǎo jí le', extra: { nested: [1, 2] } });
  const card = initVocabCard(raw, CONFIG, baseTime);
  const before = JSON.stringify(card);
  reviewCard(card, RATING.GOOD, baseTime, CONFIG);
  assert.equal(JSON.stringify(card), before);
  previewNextIntervals(card, CONFIG, baseTime);
  assert.equal(JSON.stringify(card), before);
  const deck = [card];
  const deckBefore = JSON.stringify(deck);
  getStudyQueue(deck, { now: baseTime, config: CONFIG });
  assert.equal(JSON.stringify(deck), deckBefore);
  assert.equal(JSON.stringify(card), before);
});

console.log('SRS test suite:');
console.log(checks.join('\n'));
console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test SRS đã qua');
