/**
 * ============================================================================
 *  algorithm.js — Spaced Repetition Engine (SM-2 kiểu Anki + Dynamic Weight)
 *  ES Module thuần, không phụ thuộc, dữ liệu lưu được bằng JSON.
 *  Lưu ý: mô phỏng theo Anki, KHÔNG trùng 100% với scheduler của Anki.
 * ============================================================================
 *
 *  1. STATE MACHINE
 *     new ──(đánh giá)──> learning ──(Good hết bước / Easy)──> review
 *                                                              │   ▲
 *                                                          Again   │ Good/Easy
 *                                                              ▼   │
 *                                                            relearning
 *     - learning/relearning: tính theo PHÚT (learningSteps, relearningSteps).
 *     - review: tính theo NGÀY học; ngày mới bắt đầu lúc `rolloverHour` (giờ máy).
 *
 *  2. NÚT ĐÁNH GIÁ Ở REVIEW (I = interval cũ, EF = ease, d = số ngày trễ)
 *     Again : EF-0.20, I' = I × lapseNewInterval, lapses+1, vào relearning
 *     Hard  : EF-0.15, I' = max(I × 1.2, I+1)
 *     Good  : EF giữ,  I' = max((I + d/2) × EF, Hard+1)
 *     Easy  : EF+0.15, I' = max((I + d) × EF × easyBonus, Good+1)
 *     I' tính bằng EF trước khi cập nhật. Có fuzz ±5% và trần maximumInterval.
 *
 *  3. ÔN SỚM (trước ngày đến hạn)
 *     Tính theo số ngày thực đã trôi qua (e), tránh interval phình to khi
 *     ôn dồn: Hard = max(e×1.2, I×0.6), Good = max(e×EF, I), Easy > Good.
 *
 *  4. WEIGHT (1..100): chỉ dùng để xếp ưu tiên, KHÔNG đổi lịch ôn.
 *     Nền theo state + độ trễ tương đối (d/I) + EF thấp + lapses - streak.
 *     Giá trị lưu trong JSON là ảnh chụp; getStudyQueue luôn tính lại.
 *
 *  5. THỨ TỰ HÀNG ĐỢI
 *     (a) learning/relearning đã đến giờ
 *     (b) review đến hạn (theo weight), xen đều từ mới (giới hạn newPerDay)
 *     (c) learning sắp đến giờ (trong learnAheadMinutes)
 *     (d) review chưa đến hạn, chỉ khi includeAhead = true
 *
 *  6. CÁCH DÙNG
 *     let deck = raw.map(w => initVocabCard(w));       // mỗi từ cần `id` duy nhất
 *     const [card] = getStudyQueue(deck);
 *     const labels = previewNextIntervals(card);       // {1:'1m',2:'6m',...}
 *     const next = reviewCard(card, RATING.GOOD);      // không mutate card cũ
 *     deck = deck.map(c => c.id === next.id ? next : c);
 *     localStorage.setItem('vocab_deck', JSON.stringify(deck));
 *     // Undo: giữ lại `card` cũ và ghi đè trở lại.
 *     // Hết phiên: khi getStudyQueue trả về [].
 * ============================================================================
 */

export const RATING = Object.freeze({ AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 });

export const CARD_STATE = Object.freeze({
  NEW: 'new', LEARNING: 'learning', REVIEW: 'review', RELEARNING: 'relearning'
});

export const DEFAULT_CONFIG = Object.freeze({
  learningSteps: [1, 10],      // phút
  relearningSteps: [10],       // phút
  graduatingInterval: 1,       // ngày
  easyInterval: 4,             // ngày
  startingEase: 2.5,
  minEase: 1.3,
  easyBonus: 1.3,
  hardIntervalMultiplier: 1.2,
  lapseNewInterval: 0.2,       // giữ 20% interval khi quên
  maximumInterval: 36500,      // ngày
  leechThreshold: 8,
  newPerDay: 20,
  learnAheadMinutes: 20,
  rolloverHour: 4,
  historySize: 10,
  enableFuzz: true,
  random: Math.random          // thay được khi test
});

const MINUTE = 60_000;
const DAY = 86_400_000;

const withDefaults = (config) => ({ ...DEFAULT_CONFIG, ...config });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isStepState = (s) => s === CARD_STATE.LEARNING || s === CARD_STATE.RELEARNING;

/** Số thứ tự "ngày học" theo giờ địa phương. */
function dayNumber(ts, cfg) {
  const d = new Date(ts);
  if (d.getHours() < cfg.rolloverHour) d.setDate(d.getDate() - 1);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
}

/** Timestamp bắt đầu của ngày học thứ n (an toàn với DST). */
function dayStart(n, cfg) {
  const u = new Date(n * DAY);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), cfg.rolloverHour).getTime();
}

function isDue(srs, now, cfg) {
  return srs.state === CARD_STATE.REVIEW
    ? dayNumber(srs.due, cfg) <= dayNumber(now, cfg)
    : srs.due <= now;
}

/** Khởi tạo / chuẩn hóa thẻ. Giữ dữ liệu srs cũ, bù các trường còn thiếu. */
export function initVocabCard(rawWord, config, now = Date.now()) {
  const cfg = withDefaults(config);
  const old = rawWord.srs ?? {};
  const srs = {
    state: CARD_STATE.NEW,
    stepIndex: 0,
    easeFactor: cfg.startingEase,
    interval: 0,
    due: now,
    introducedAt: null,   // lần học đầu tiên, dùng cho newPerDay
    lastReviewed: null,
    reps: 0,
    lapses: 0,
    streak: 0,            // số lần Good/Easy liên tiếp
    weight: 40,
    isLeech: false,
    ...old,
    history: Array.isArray(old.history) ? [...old.history] : []
  };
  return { ...rawWord, srs };
}

/** Chấm một thẻ. Trả về object mới, không mutate đầu vào. */
export function reviewCard(card, rating, now = Date.now(), config) {
  if (!Object.values(RATING).includes(rating)) {
    throw new RangeError(`Invalid rating: ${rating}`);
  }
  const cfg = withDefaults(config);
  const next = initVocabCard(card, cfg, now);
  const srs = next.srs;
  const previousReview = srs.lastReviewed;

  if (srs.state === CARD_STATE.NEW) {
    srs.state = CARD_STATE.LEARNING;
    srs.introducedAt = now;
  }

  if (srs.state === CARD_STATE.REVIEW) {
    reviewPhase(srs, rating, now, previousReview, cfg);
  } else {
    stepPhase(srs, rating, now, cfg);
  }

  srs.reps += 1;
  srs.lastReviewed = now;
  srs.streak = rating >= RATING.GOOD ? srs.streak + 1 : 0;
  srs.history = [...srs.history, { timestamp: now, rating, interval: srs.interval }]
    .slice(-cfg.historySize);
  srs.weight = calculateDynamicWeight(srs, now, cfg);
  return next;
}

function scheduleDays(srs, days, now, cfg) {
  srs.state = CARD_STATE.REVIEW;
  srs.stepIndex = 0;
  srs.interval = clamp(Math.round(days), 1, cfg.maximumInterval);
  srs.due = dayStart(dayNumber(now, cfg) + srs.interval, cfg);
}

function stepPhase(srs, rating, now, cfg) {
  const relearning = srs.state === CARD_STATE.RELEARNING;
  const steps = relearning ? cfg.relearningSteps : cfg.learningSteps;
  const graduate = relearning ? Math.max(1, srs.interval) : cfg.graduatingInterval;
  const easy = relearning ? graduate + 1 : cfg.easyInterval;

  if (rating === RATING.EASY) return scheduleDays(srs, easy, now, cfg);
  if (steps.length === 0) return scheduleDays(srs, graduate, now, cfg);

  // Phòng trường hợp config đổi làm số bước ít đi
  let index = clamp(srs.stepIndex, 0, steps.length - 1);
  let delay;

  if (rating === RATING.AGAIN) {
    index = 0;
    delay = steps[0];
  } else if (rating === RATING.HARD) {
    delay = steps[index];
    if (index === 0) delay = steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[0] * 1.5;
  } else {
    index += 1;
    if (index >= steps.length) return scheduleDays(srs, graduate, now, cfg);
    delay = steps[index];
  }

  srs.stepIndex = index;
  srs.due = now + delay * MINUTE;
}

function reviewPhase(srs, rating, now, previousReview, cfg) {
  const I = Math.max(1, srs.interval);
  const EF = srs.easeFactor;
  const today = dayNumber(now, cfg);
  const dueDay = dayNumber(srs.due, cfg);

  if (rating === RATING.AGAIN) {
    srs.lapses += 1;
    srs.easeFactor = Math.max(cfg.minEase, EF - 0.2);
    srs.isLeech = srs.lapses >= cfg.leechThreshold;
    srs.interval = Math.max(1, Math.round(I * cfg.lapseNewInterval));
    if (cfg.relearningSteps.length === 0) return scheduleDays(srs, srs.interval, now, cfg);
    srs.state = CARD_STATE.RELEARNING;
    srs.stepIndex = 0;
    srs.due = now + cfg.relearningSteps[0] * MINUTE;
    return;
  }

  let hard, good, easy, floor;
  if (today < dueDay) {
    const elapsed = previousReview == null
      ? Math.max(0, I - (dueDay - today))
      : Math.max(0, today - dayNumber(previousReview, cfg));
    hard = Math.max(elapsed * cfg.hardIntervalMultiplier, I * 0.6);
    good = Math.max(elapsed * EF, I);
    easy = Math.max(elapsed * EF * cfg.easyBonus, good + 1);
    floor = { [RATING.HARD]: 1, [RATING.GOOD]: I, [RATING.EASY]: I + 1 };
  } else {
    const late = today - dueDay;
    hard = Math.round(Math.max(I * cfg.hardIntervalMultiplier, I + 1));
    good = Math.round(Math.max((I + late / 2) * EF, hard + 1));
    easy = Math.round(Math.max((I + late) * EF * cfg.easyBonus, good + 1));
    floor = { [RATING.HARD]: I + 1, [RATING.GOOD]: hard + 1, [RATING.EASY]: good + 1 };
  }

  let days = { [RATING.HARD]: hard, [RATING.GOOD]: good, [RATING.EASY]: easy }[rating];

  if (cfg.enableFuzz && days >= 4) {
    const range = Math.max(1, Math.round(days * 0.05));
    days += Math.floor(cfg.random() * (range * 2 + 1)) - range;
  }

  if (rating === RATING.HARD) srs.easeFactor = Math.max(cfg.minEase, EF - 0.15);
  if (rating === RATING.EASY) srs.easeFactor = EF + 0.15;

  scheduleDays(srs, Math.max(days, floor[rating]), now, cfg);
}

/** Trọng số ưu tiên 1..100. */
export function calculateDynamicWeight(srs, now = Date.now(), config) {
  const cfg = withDefaults(config);
  const due = isDue(srs, now, cfg);
  let weight;

  if (srs.state === CARD_STATE.RELEARNING) weight = due ? 85 : 60;
  else if (srs.state === CARD_STATE.LEARNING) weight = due ? 80 : 55;
  else if (srs.state === CARD_STATE.NEW) weight = 40;
  else if (!due) weight = 10;
  else {
    // Trễ 2 ngày với interval 2 ngày nguy cấp hơn nhiều so với interval 200 ngày
    const late = dayNumber(now, cfg) - dayNumber(srs.due, cfg);
    weight = 40 + Math.min(30, (late / Math.max(1, srs.interval)) * 30);
  }

  weight += Math.max(0, cfg.startingEase - srs.easeFactor) * 15;
  weight += Math.min(12, srs.lapses * 3);
  weight -= Math.min(10, srs.streak * 2);

  return Math.round(clamp(weight, 1, 100) * 10) / 10;
}

/**
 * Hàng đợi học. Gọi lại sau mỗi lần chấm.
 * options: { limit = 20, includeAhead = false, now, config }
 */
export function getStudyQueue(deck, options = {}) {
  const { limit = 20, includeAhead = false, now = Date.now(), config } = options;
  const cfg = withDefaults(config);
  const today = dayNumber(now, cfg);

  const cards = deck.map((raw) => {
    const card = initVocabCard(raw, cfg, now);
    card.srs.weight = calculateDynamicWeight(card.srs, now, cfg);
    return card;
  });

  const byDue = (a, b) => a.srs.due - b.srs.due;
  const byWeight = (a, b) => b.srs.weight - a.srs.weight || byDue(a, b);

  const learningNow = cards.filter((c) => isStepState(c.srs.state) && c.srs.due <= now).sort(byDue);
  const learningSoon = cards
    .filter((c) => isStepState(c.srs.state) && c.srs.due > now
      && c.srs.due <= now + cfg.learnAheadMinutes * MINUTE)
    .sort(byDue);

  const reviews = cards.filter((c) => c.srs.state === CARD_STATE.REVIEW);
  const dueReviews = reviews.filter((c) => isDue(c.srs, now, cfg)).sort(byWeight);

  const introducedToday = cards.filter(
    (c) => c.srs.introducedAt != null && dayNumber(c.srs.introducedAt, cfg) === today
  ).length;
  const fresh = cards
    .filter((c) => c.srs.state === CARD_STATE.NEW)
    .slice(0, Math.max(0, cfg.newPerDay - introducedToday)); // giữ thứ tự trong deck

  const queue = [...learningNow, ...interleave(dueReviews, fresh), ...learningSoon];

  if (includeAhead && queue.length < limit) {
    queue.push(...reviews.filter((c) => !isDue(c.srs, now, cfg)).sort(byWeight));
  }

  return queue.slice(0, limit);
}

/** Trộn đều hai danh sách theo tỉ lệ độ dài, giữ thứ tự nội bộ. */
function interleave(a, b) {
  const place = (list) => list.map((card, i) => ({ card, pos: (i + 1) / (list.length + 1) }));
  return [...place(a), ...place(b)].sort((x, y) => x.pos - y.pos).map((x) => x.card);
}

/** Nhãn thời gian cho 4 nút (không fuzz). */
export function previewNextIntervals(card, config, now = Date.now()) {
  const cfg = { ...withDefaults(config), enableFuzz: false };
  return Object.fromEntries(Object.values(RATING).map((rating) => {
    const { srs } = reviewCard(card, rating, now, cfg);
    const label = srs.state === CARD_STATE.REVIEW
      ? formatDays(srs.interval)
      : formatMinutes((srs.due - now) / MINUTE);
    return [rating, label];
  }));
}

function formatMinutes(m) {
  if (m < 60) return `${Math.max(1, Math.round(m))}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return formatDays(Math.round(m / 1440));
}

function formatDays(d) {
  if (d < 30) return `${d}d`;
  if (d < 365) return `${+(d / 30).toFixed(1)}mo`;
  return `${+(d / 365).toFixed(1)}y`;
}