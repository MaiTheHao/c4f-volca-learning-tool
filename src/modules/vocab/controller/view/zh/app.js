import { previewNextIntervals } from '/shared/algorithm.js';
import {
  ZH_POS,
  buildZhCsvText,
  buildZhUpdatePlan,
  parseZhCsvText,
  parseZhUpdateCsvText,
  toTonelessPinyin
} from './dto/schema.js';
import { ZH_SAMPLE_CSV } from './dto/sampleCsv.js';
import { fetchStudyQueue, fetchVocab, patchVocabBatch, postReview, postVocabBatch, resetProgress } from './api.js';
import { AI_PROMPT_TEMPLATES } from './aiPrompts.js';
import { createImportQueue } from './importQueue.js';
import { icon, renderIcons } from './icons.js';
import { speakChinese } from './speech.js';

const DAY = 86_400_000;
const MINUTE = 60_000;

const STATE_LABEL = {
  new: 'Mới',
  learning: 'Đang học',
  review: 'Ôn tập',
  relearning: 'Học lại'
};

const POS_LABEL = {
  noun: 'Danh từ',
  verb: 'Động từ',
  adj: 'Tính từ',
  adv: 'Phó từ',
  pronoun: 'Đại từ',
  numeral: 'Số từ',
  classifier: 'Lượng từ',
  preposition: 'Giới từ',
  conjunction: 'Liên từ',
  particle: 'Trợ từ',
  interjection: 'Thán từ',
  idiom: 'Thành ngữ',
  phrase: 'Cụm từ'
};

const POS_SHORT_LABEL = {
  noun: 'N',
  verb: 'V',
  adj: 'Adj',
  adv: 'Adv',
  pronoun: 'Pro',
  numeral: 'Num',
  classifier: 'Cl',
  preposition: 'Prep',
  conjunction: 'Conj',
  particle: 'Part',
  interjection: 'Interj',
  idiom: 'Idiom',
  phrase: 'Phr'
};

const QUEUE_FILTER_LABEL = {
  all: 'tất cả',
  valid: 'sẵn sàng',
  duplicates: 'trùng',
  invalid: 'lỗi'
};

const QUALITY_OPTIONS = Object.freeze([
  { value: 'all', label: 'Chất lượng: Tất cả' },
  { value: 'missing-example', label: 'Thiếu ví dụ' },
  { value: 'missing-pinyin', label: 'Thiếu pinyin' },
  { value: 'missing-sub', label: 'Thiếu ghi chú' },
  { value: 'missing-any', label: 'Thiếu bất kỳ' }
]);

const UPDATE_STATUS = {
  changed: { label: 'Cập nhật', className: 'is-changed', icon: 'circle-check' },
  unchanged: { label: 'Không đổi', className: 'is-unchanged', icon: 'minus' },
  invalid: { label: 'Lỗi', className: 'is-invalid', icon: 'triangle-alert' },
  'not-found': { label: 'Không tìm thấy id', className: 'is-notfound', icon: 'search-x' },
  'duplicate-id': { label: 'Trùng id', className: 'is-conflict', icon: 'repeat-2' },
  'word-conflict': { label: 'Trùng từ', className: 'is-conflict', icon: 'repeat-2' }
};

const state = {
  words: [],
  stats: null,
  pos: 'all',
  query: '',
  quality: 'all',
  sortDir: 'desc',
  queueFilter: 'all',
  showPinyin: true,
  updatePlan: null,
  session: {
    cards: [],
    index: 0,
    reviewed: 0,
    revealed: false,
    active: false,
    includeAhead: false,
    busy: false
  }
};

const $ = (id) => document.getElementById(id);

const importQueue = createImportQueue();

const el = {
  stats: $('stats'),
  vocabSubtitle: $('vocabSubtitle'),
  duePill: $('duePill'),
  startStudyBtn: $('startStudyBtn'),
  searchInput: $('searchInput'),
  posFilters: $('posFilters'),
  qualityFilter: $('qualityFilter'),
  copyVocabCsvBtn: $('copyVocabCsvBtn'),
  toggleMeaningBtn: $('toggleMeaningBtn'),
  vocabBody: $('vocabBody'),
  emptyState: $('emptyState'),
  loadingState: $('loadingState'),
  weightSortBtn: $('weightSortBtn'),
  sortIndicator: $('sortIndicator'),
  overlay: $('studyOverlay'),
  closeStudyBtn: $('closeStudyBtn'),
  toggleCardPinyinBtn: $('toggleCardPinyinBtn'),
  toggleCardPinyinLabel: $('toggleCardPinyinLabel'),
  studyKicker: $('studyKicker'),
  studyCounter: $('studyCounter'),
  progressBar: $('studyProgressBar'),
  flashcard: $('flashcard'),
  cardState: $('cardState'),
  cardWeight: $('cardWeight'),
  cardWord: $('cardWord'),
  cardPinyin: $('cardPinyin'),
  cardSpeakBtn: $('cardSpeakBtn'),
  cardMeaning: $('cardMeaning'),
  cardExample: $('cardExample'),
  cardExamplePinyin: $('cardExamplePinyin'),
  cardFamilyBlock: $('cardFamilyBlock'),
  cardFamily: $('cardFamily'),
  footer: $('studyFooter'),
  revealBtn: $('revealBtn'),
  ratingGrid: $('ratingGrid'),
  ratingButtons: [...document.querySelectorAll('.rating-btn')],
  intervalLabels: [...document.querySelectorAll('.rating-interval')],
  studyEmpty: $('studyEmpty'),
  studyEmptyText: $('studyEmptyText'),
  studyAheadBtn: $('studyAheadBtn'),
  resetProgressBtn: $('resetProgressBtn'),
  openImportBtn: $('openImportBtn'),
  queuePill: $('queuePill'),
  importOverlay: $('importOverlay'),
  closeImportBtn: $('closeImportBtn'),
  importKicker: $('importKicker'),
  importTitle: $('importTitle'),
  importTabs: [...document.querySelectorAll('[data-import-tab]')],
  importPanels: [...document.querySelectorAll('[data-import-panel]')],
  vocabForm: $('vocabForm'),
  formWord: $('formWord'),
  formPinyin: $('formPinyin'),
  formPosGroup: $('formPosGroup'),
  formMeaning: $('formMeaning'),
  formExample: $('formExample'),
  formExamplePinyin: $('formExamplePinyin'),
  formSub: $('formSub'),
  csvFileInput: $('csvFileInput'),
  csvDropzone: $('csvDropzone'),
  downloadSampleCsvBtn: $('downloadSampleCsvBtn'),
  csvPasteInput: $('csvPasteInput'),
  parsePasteToQueueBtn: $('parsePasteToQueueBtn'),
  clearPasteBtn: $('clearPasteBtn'),
  csvUpdateInput: $('csvUpdateInput'),
  previewUpdateBtn: $('previewUpdateBtn'),
  clearUpdateBtn: $('clearUpdateBtn'),
  updatePreview: $('updatePreview'),
  updateSummary: $('updateSummary'),
  updateTableBody: $('updateTableBody'),
  applyUpdateBtn: $('applyUpdateBtn'),
  updateHint: $('updateHint'),
  queueSection: $('queueSection'),
  aiPromptsList: $('aiPromptsList'),
  queueSummary: $('queueSummary'),
  queueCount: $('queueCount'),
  queueTableBody: $('queueTableBody'),
  copyQueueBtn: $('copyQueueBtn'),
  clearQueueBtn: $('clearQueueBtn'),
  submitQueueBtn: $('submitQueueBtn'),
  toast: $('toast')
};

/* ============================== helpers ============================== */

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dueLabel(srs) {
  if (!srs || !srs.state) return '';
  if (srs.state === 'new') return 'chưa học';

  if (srs.state === 'review') {
    const days = Math.round((startOfDay(srs.due) - startOfDay(Date.now())) / DAY);
    if (days <= 0) return 'đến hạn';
    return `${days} ngày nữa`;
  }

  const diff = srs.due - Date.now();
  if (diff <= 0) return 'đến hạn';
  const minutes = diff / MINUTE;
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} phút nữa`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} giờ nữa`;
  return `${Math.round(hours / 24)} ngày nữa`;
}

function weightClass(weight) {
  if (weight >= 70) return 'is-high';
  if (weight >= 45) return 'is-mid';
  return 'is-low';
}

// Tách chuỗi pos ZH thành token canonical để lọc / hiển thị tag.
function posList(raw) {
  const tokens = String(raw ?? '').toLowerCase().split(/[,/|;+&]+/).map((token) => token.trim()).filter(Boolean);
  const canonical = ZH_POS.filter((pos) => tokens.includes(pos));
  return canonical.length > 0 ? canonical : tokens;
}

function posTags(pos) {
  return posList(pos)
    .map((value) => {
      const label = POS_LABEL[value] ?? value;
      return `<span class="pos-tag" title="${escapeHtml(label)}">${escapeHtml(label)}</span>`;
    })
    .join('');
}

function selectedFormPos() {
  if (!el.formPosGroup) return '';
  const picked = [...el.formPosGroup.querySelectorAll('input[name="formPos"]:checked')]
    .map((input) => input.value);
  return ZH_POS.filter((pos) => picked.includes(pos)).join(',');
}

let toastTimer = null;
function toast(message, isError = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle('is-error', isError);
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, isError ? 4200 : 2600);
}

function speak(text) {
  speakChinese(text, { onNotice: (message) => toast(message, true) });
}

/* ============================== render ============================== */

function renderPosFilters() {
  if (!el.posFilters) return;
  const buttons = [
    `<button class="btn${state.pos === 'all' ? ' active' : ''}" data-pos="all" type="button">Tất cả</button>`,
    ...ZH_POS.map((pos) => {
      const label = POS_LABEL[pos] ?? pos;
      const active = state.pos === pos ? ' active' : '';
      return `<button class="btn${active}" data-pos="${escapeHtml(pos)}" type="button" title="Lọc ${escapeHtml(label)}">${escapeHtml(label)}</button>`;
    })
  ];
  el.posFilters.innerHTML = buttons.join('');
}

function renderFormPosChoices() {
  if (!el.formPosGroup) return;
  el.formPosGroup.innerHTML = ZH_POS.map((pos) => {
    const label = POS_LABEL[pos] ?? pos;
    return `
      <label class="pos-choice" title="${escapeHtml(label)}">
        <input type="checkbox" name="formPos" value="${escapeHtml(pos)}" />
        <span>${escapeHtml(label)}</span>
      </label>`;
  }).join('');
}

function updateDueBadge(stats = state.stats) {
  const due = stats?.due ?? 0;
  el.duePill.textContent = String(due);
}

function renderStats(stats, shown) {
  if (!stats) return;
  const chips = [
    `<span class="stat-chip"><b>${stats.total}</b> tổng</span>`,
    `<span class="stat-chip"><b>${stats.new}</b> mới</span>`,
    `<span class="stat-chip"><b>${stats.learning}</b> đang học</span>`,
    `<span class="stat-chip"><b>${stats.review}</b> ôn tập</span>`,
    `<span class="stat-chip is-due"><b>${stats.due}</b> đến hạn</span>`
  ];
  if (Number.isFinite(shown)) {
    chips.push(`<span class="stat-chip">Hiển thị <b>${shown}</b> / ${stats.total}</span>`);
  }
  el.stats.innerHTML = chips.join('');
  updateDueBadge(stats);
}

function filteredWords() {
  const q = state.query.trim().toLowerCase();
  const qToneless = toTonelessPinyin(state.query);
  return state.words.filter((item) => {
    const matchesPos = state.pos === 'all' || posList(item.pos).includes(state.pos);
    if (!matchesPos) return false;

    if (state.quality !== 'all') {
      const missing = (field) => !String(item[field] ?? '').trim();
      if (state.quality === 'missing-example' && !missing('example')) return false;
      if (state.quality === 'missing-pinyin' && !missing('pinyin')) return false;
      if (state.quality === 'missing-sub' && !missing('sub')) return false;
      if (state.quality === 'missing-any' && !(missing('pinyin') || missing('example') || missing('sub'))) {
        return false;
      }
    }

    if (!q) return true;

    const fields = [item.word, item.pinyin, item.meaning, item.example, item.examplePinyin, item.sub]
      .map((field) => String(field ?? '').toLowerCase());
    if (fields.some((field) => field.includes(q))) return true;

    // Tìm pinyin không dấu: bỏ thanh điệu cả pinyin từ lẫn pinyin câu ví dụ.
    if (!qToneless) return false;
    return [item.pinyin, item.examplePinyin]
      .some((field) => toTonelessPinyin(field).includes(qToneless));
  });
}

/** Các từ đang hiển thị, đã sắp xếp đúng như bảng. Dùng chung cho render + copy CSV. */
function visibleWords() {
  return [...filteredWords()].sort((a, b) => {
    const diff = Number(a.srs?.weight ?? 0) - Number(b.srs?.weight ?? 0);
    if (diff !== 0) return state.sortDir === 'asc' ? diff : -diff;
    return Number(a.id) - Number(b.id);
  });
}

function renderQualityOptions() {
  if (!el.qualityFilter) return;
  const missing = (field) => state.words.filter((item) => !String(item[field] ?? '').trim()).length;
  const counts = {
    all: state.words.length,
    'missing-example': missing('example'),
    'missing-pinyin': missing('pinyin'),
    'missing-sub': missing('sub'),
    'missing-any': state.words.filter((item) => ['pinyin', 'example', 'sub']
      .some((field) => !String(item[field] ?? '').trim())).length
  };

  el.qualityFilter.innerHTML = QUALITY_OPTIONS.map(({ value, label }) => (
    `<option value="${value}">${escapeHtml(label)} (${counts[value] ?? 0})</option>`
  )).join('');
  el.qualityFilter.value = state.quality;
}

function renderTable() {
  const rows = visibleWords();

  if (state.stats) renderStats(state.stats, rows.length);
  el.sortIndicator.innerHTML = icon(state.sortDir === 'desc' ? 'arrow-down' : 'arrow-up');
  renderIcons(el.sortIndicator);
  renderQualityOptions();

  el.copyVocabCsvBtn.innerHTML = `${icon('copy')} <span>Copy CSV${rows.length > 0 ? ` (${rows.length})` : ''}</span>`;
  renderIcons(el.copyVocabCsvBtn);
  el.copyVocabCsvBtn.disabled = rows.length === 0;

  if (rows.length === 0) {
    el.vocabBody.innerHTML = '';
    el.emptyState.hidden = false;
    return;
  }
  el.emptyState.hidden = true;

  el.vocabBody.innerHTML = rows.map((item) => {
    const srs = item.srs ?? {};
    const weight = Number(srs.weight ?? 0);
    const wClass = weightClass(weight);
    const stateKey = escapeHtml(srs.state ?? 'new');
    const due = dueLabel(srs);
    const dueClass = due === 'đến hạn' ? 'due-sub is-due' : 'due-sub';
    const examplePinyin = String(item.examplePinyin ?? '').trim();
    const sub = String(item.sub ?? '').trim();

    return `
      <tr>
        <td class="col-id">${escapeHtml(item.id)}</td>
        <td>
          <div class="word-main">
            <span class="hanzi">${escapeHtml(item.word)}</span>
            ${posTags(item.pos)}
            <button class="speak-btn" type="button" data-speak="${escapeHtml(item.word)}" title="Nghe phát âm" aria-label="Nghe phát âm">${icon('volume-2')}</button>
            <button class="speak-btn" type="button" data-edit-id="${escapeHtml(item.id)}" title="Sửa từ này" aria-label="Sửa từ này">${icon('pencil')}</button>
          </div>
          <span class="pinyin-mobile pinyin">${escapeHtml(item.pinyin)}</span>
          ${sub ? `<span class="word-sub">${escapeHtml(sub)}</span>` : ''}
        </td>
        <td class="pinyin pinyin-cell">${escapeHtml(item.pinyin)}</td>
        <td class="meaning-cell">${escapeHtml(item.meaning)}</td>
        <td class="example-cell">
          <span class="hanzi">${escapeHtml(item.example)}</span>
          ${examplePinyin ? `<span class="example-pinyin pinyin">${escapeHtml(examplePinyin)}</span>` : ''}
        </td>
        <td>
          <span class="state-badge state-${stateKey}">${escapeHtml(STATE_LABEL[srs.state] ?? srs.state ?? 'Mới')}</span>
          <span class="${dueClass}">${escapeHtml(due)}</span>
        </td>
        <td class="weight-cell">
          <div class="weight-value ${wClass}"><span>${weight.toFixed(1)}</span></div>
          <div class="weight-bar"><i class="${wClass}" style="width:${Math.max(2, Math.min(100, weight))}%"></i></div>
        </td>
      </tr>`;
  }).join('');
  renderIcons(el.vocabBody);
}

function updateVocabSubtitle() {
  if (!el.vocabSubtitle) return;
  el.vocabSubtitle.textContent = `${state.words.length} từ vựng Hán ngữ · ôn tập theo Anki SM-2 + trọng số ghi nhớ`;
}

/* ============================== import queue ============================== */

const SOURCE_LABEL = {
  form: 'Form',
  'csv-file': 'File CSV',
  'csv-paste': 'Dán CSV'
};

function queueStatus(item) {
  if (item.errors.length > 0) {
    return { icon: 'triangle-alert', text: item.errors.join('; '), className: 'is-error' };
  }
  if (item.duplicateOf === 'existing') return { icon: 'repeat-2', text: 'Đã có trong hệ thống', className: 'is-dup' };
  if (item.duplicateOf === 'queue') return { icon: 'repeat-2', text: 'Trùng trong hàng đợi', className: 'is-dup' };
  return { icon: 'circle-check', text: 'Sẵn sàng', className: 'is-ok' };
}

function filterQueueItems(items) {
  switch (state.queueFilter) {
    case 'valid':
      return items.filter((item) => item.errors.length === 0 && item.duplicateOf === null);
    case 'duplicates':
      return items.filter((item) => item.errors.length === 0 && item.duplicateOf !== null);
    case 'invalid':
      return items.filter((item) => item.errors.length > 0);
    default:
      return items;
  }
}

function renderQueue() {
  if (!el.queueTableBody) return;

  const items = importQueue.getItems();
  const filteredItems = filterQueueItems(items);
  const summary = importQueue.getSummary();

  const filters = [
    { key: 'all', label: 'Tất cả', count: summary.total, className: '' },
    { key: 'valid', label: 'Sẵn sàng', count: summary.valid, className: 'is-valid' },
    { key: 'duplicates', label: 'Trùng', count: summary.duplicates, className: 'is-dup' },
    { key: 'invalid', label: 'Lỗi', count: summary.invalid, className: 'is-invalid' }
  ];
  el.queueSummary.innerHTML = filters.map(({ key, label, count, className }) => {
    const active = state.queueFilter === key;
    return `<button class="queue-chip${className ? ` ${className}` : ''}${active ? ' is-active' : ''}" type="button" data-queue-filter="${key}" aria-pressed="${active}">${label} <b>${count}</b></button>`;
  }).join('');

  el.queueCount.textContent = summary.total > 0 ? `(${summary.total})` : '';
  el.queuePill.textContent = String(summary.total);
  el.queuePill.hidden = summary.total === 0;
  el.submitQueueBtn.disabled = summary.valid === 0;
  el.submitQueueBtn.innerHTML = summary.valid > 0
    ? `${icon('rocket')} SUBMIT ${summary.valid} từ vào hệ thống`
    : `${icon('rocket')} SUBMIT toàn bộ vào hệ thống`;
  renderIcons(el.submitQueueBtn);

  el.copyQueueBtn.disabled = filteredItems.length === 0;
  el.copyQueueBtn.innerHTML = `${icon('copy')} Copy CSV${filteredItems.length > 0 ? ` (${filteredItems.length})` : ''}`;
  renderIcons(el.copyQueueBtn);

  if (filteredItems.length === 0) {
    const emptyText = items.length === 0
      ? 'Hàng đợi đang trống. Thêm từ bằng Form, file CSV hoặc dán CSV ở trên.'
      : 'Không có dòng nào khớp bộ lọc trạng thái hiện tại.';
    el.queueTableBody.innerHTML = `
      <tr class="queue-empty-row">
        <td colspan="11">${emptyText}</td>
      </tr>`;
    return;
  }

  el.queueTableBody.innerHTML = filteredItems.map((item) => {
    const status = queueStatus(item);
    const rowClass = item.errors.length > 0
      ? 'queue-row-error'
      : (item.duplicateOf ? 'queue-row-dup' : '');
    const rowNumber = items.findIndex((candidate) => candidate.queueId === item.queueId) + 1;
    const cell = (field, placeholder, extraClass = '') => `
      <td><input type="text" class="${extraClass}" data-field="${field}" value="${escapeHtml(item[field])}" placeholder="${placeholder}" /></td>`;
    const posValues = posList(item.pos);
    const posCell = `
      <td class="queue-pos-cell">
        <div class="pos-choices">
          ${ZH_POS.map((pos) => {
            const label = POS_LABEL[pos] ?? pos;
            return `
              <label class="pos-choice" title="${escapeHtml(label)}">
                <input type="checkbox" data-field="pos" value="${pos}" aria-label="${escapeHtml(label)}"${posValues.includes(pos) ? ' checked' : ''} />
                <span>${escapeHtml(POS_SHORT_LABEL[pos] ?? pos)}</span>
              </label>`;
          }).join('')}
        </div>
      </td>`;

    return `
      <tr data-queue-id="${escapeHtml(item.queueId)}" class="${rowClass}">
        <td class="queue-col-index">${rowNumber}</td>
        ${cell('word', 'Hán tự', 'hanzi')}
        ${cell('pinyin', 'pinyin', 'pinyin')}
        ${posCell}
        ${cell('meaning', 'nghĩa')}
        ${cell('example', 'ví dụ', 'hanzi')}
        ${cell('examplePinyin', 'pinyin ví dụ', 'pinyin')}
        ${cell('sub', 'ghi chú')}
        <td class="queue-source">${escapeHtml(SOURCE_LABEL[item.source] ?? item.source)}</td>
        <td><span class="queue-status ${status.className}">${icon(status.icon)}<span>${escapeHtml(status.text)}</span></span></td>
        <td><button class="queue-remove" type="button" data-queue-remove title="Xoá dòng" aria-label="Xoá dòng">${icon('x')}</button></td>
      </tr>`;
  }).join('');
  renderIcons(el.queueTableBody);
}

function renderPrompts() {
  if (!el.aiPromptsList || el.aiPromptsList.dataset.rendered === '1') return;
  el.aiPromptsList.innerHTML = AI_PROMPT_TEMPLATES.map((template, index) => `
    <article class="prompt-card">
      <div class="prompt-head">
        <div>
          <h4>${escapeHtml(template.title)}</h4>
          <p>${escapeHtml(template.description)}</p>
        </div>
        <button class="btn has-icon" type="button" data-copy-prompt="${index}">${icon('copy')} Copy prompt</button>
      </div>
      <pre class="prompt-body">${escapeHtml(template.prompt)}</pre>
    </article>`).join('');
  renderIcons(el.aiPromptsList);
  el.aiPromptsList.dataset.rendered = '1';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const ok = document.execCommand('copy');
      helper.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function activateImportTab(tabName) {
  el.importTabs.forEach((tab) => {
    const active = tab.dataset.importTab === tabName;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  el.importPanels.forEach((panel) => {
    panel.hidden = panel.dataset.importPanel !== tabName;
  });

  const isUpdate = tabName === 'csv-update';
  el.queueSection.hidden = isUpdate;
  el.importKicker.textContent = isUpdate ? 'Cập nhật từ vựng' : 'Nhập từ vựng';
  el.importTitle.textContent = isUpdate ? 'Cập nhật từ đã có' : 'Thêm từ tiếng Trung vào hệ thống';
  if (isUpdate) renderUpdatePreview(state.updatePlan);
}

function openImport() {
  renderPrompts();
  renderQueue();
  el.importOverlay.hidden = false;
  el.importOverlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('import-open');
  el.closeImportBtn.focus({ preventScroll: true });
}

function closeImport() {
  el.importOverlay.hidden = true;
  el.importOverlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('import-open');
}

/** Parse CSV ZH rồi đẩy mọi dòng vào cùng một import queue. */
function applyCsvText(text, source, label) {
  const entries = parseZhCsvText(text);

  if (entries.length === 0) {
    toast(`Không tìm thấy dòng dữ liệu nào trong ${label}.`, true);
    return null;
  }

  const result = importQueue.enqueue(entries, source, state.words);
  renderQueue();

  const notes = [];
  if (result.invalidCount > 0) notes.push(`${result.invalidCount} dòng lỗi cần sửa`);
  if (result.duplicateCount > 0) notes.push(`${result.duplicateCount} dòng trùng`);

  const suffix = notes.length > 0 ? ` · ${notes.join(' · ')}` : '';
  toast(`Đã nạp ${result.addedCount} dòng vào hàng đợi${suffix}.`, notes.length > 0);
  return result;
}

async function copyVocabCsv() {
  const rows = visibleWords();
  if (rows.length === 0) return;

  const ok = await copyText(buildZhCsvText(rows, { includeId: true }));
  toast(
    ok
      ? `Đã copy ${rows.length} dòng CSV kèm id. Mở tab "Cập nhật CSV" để dán lại.`
      : 'Không copy được CSV — hãy thử lại.',
    !ok
  );
}

function openUpdateForWord(id) {
  const word = state.words.find((item) => String(item.id) === String(id));
  if (!word) return;

  el.csvUpdateInput.value = buildZhCsvText([word], { includeId: true });
  openImport();
  activateImportTab('csv-update');
  previewUpdate();
  el.csvUpdateInput.focus();
}

function previewUpdate() {
  const text = el.csvUpdateInput.value;
  if (!text.trim()) {
    toast('Chưa có nội dung CSV để kiểm tra.', true);
    return null;
  }

  const rows = parseZhUpdateCsvText(text);
  if (rows.length === 0) {
    toast('Không tìm thấy dòng dữ liệu nào trong CSV cập nhật.', true);
    return null;
  }

  const plan = buildZhUpdatePlan(state.words, rows);
  state.updatePlan = plan;
  renderUpdatePreview(plan);
  return plan;
}

function renderUpdatePreview(plan) {
  if (!el.updatePreview) return;

  if (!plan) {
    el.updatePreview.hidden = true;
    el.updateSummary.innerHTML = '';
    el.updateTableBody.innerHTML = '';
    return;
  }

  el.updatePreview.hidden = false;
  const summary = plan.summary;
  const chips = [
    { label: 'Cập nhật', count: summary.changed, className: 'is-valid' },
    { label: 'Không đổi', count: summary.unchanged, className: '' },
    { label: 'Lỗi', count: summary.invalid, className: 'is-invalid' },
    {
      label: 'Không áp dụng',
      count: summary.notFound + summary.duplicateId + summary.wordConflict,
      className: 'is-dup'
    }
  ];

  el.updateSummary.innerHTML = chips.map(({ label, count, className }) => (
    `<span class="queue-chip${className ? ` ${className}` : ''}">${label} <b>${count}</b></span>`
  )).join('');

  el.applyUpdateBtn.disabled = summary.changed === 0;
  el.applyUpdateBtn.innerHTML = `${icon('check')} Áp dụng${summary.changed > 0 ? ` ${summary.changed} thay đổi` : ''}`;
  renderIcons(el.applyUpdateBtn);

  el.updateHint.textContent = summary.changed > 0
    ? `Chỉ ${summary.changed} dòng "Cập nhật" được gửi. SRS và lịch sử học giữ nguyên.`
    : 'Không có thay đổi nào để áp dụng.';

  if (plan.items.length === 0) {
    el.updateTableBody.innerHTML = `
      <tr class="queue-empty-row"><td colspan="5">Không có dòng dữ liệu.</td></tr>`;
    return;
  }

  el.updateTableBody.innerHTML = plan.items.map((item) => {
    const status = UPDATE_STATUS[item.status] ?? UPDATE_STATUS.invalid;
    const changedFields = Object.keys(item.changes);
    const diff = changedFields.map((field) => {
      const { before, after } = item.changes[field];
      return `
        <tr>
          <th>${escapeHtml(field)}</th>
          <td>
            <span class="diff-before">${escapeHtml(before || '(trống)')}</span>
            <span class="diff-arrow">→</span>
            <span class="diff-after">${escapeHtml(after || '(trống)')}</span>
          </td>
        </tr>`;
    }).join('');

    const changesCell = changedFields.length > 0
      ? `<details class="update-diff"><summary>${changedFields.map(escapeHtml).join(', ')}</summary><table class="update-diff-table"><tbody>${diff}</tbody></table></details>`
      : '—';
    const errorText = item.errors.length > 0
      ? `<span class="update-error-text">${escapeHtml(item.errors.join('; '))}</span>`
      : '';

    return `
      <tr class="update-row-${escapeHtml(item.status)}">
        <td class="queue-col-index">${item.rowNumber}</td>
        <td class="update-id">${escapeHtml(item.id || '—')}</td>
        <td class="update-word hanzi">${escapeHtml(item.word || '—')}</td>
        <td>${changesCell}</td>
        <td>
          <span class="queue-status ${status.className}">${icon(status.icon)}<span>${escapeHtml(status.label)}</span></span>
          ${errorText}
        </td>
      </tr>`;
  }).join('');
  renderIcons(el.updateTableBody);
}

async function applyUpdate() {
  if (!state.updatePlan || state.updatePlan.summary.changed === 0) return;

  // Đọc lại CSV ngay trước khi gửi để tránh áp dụng kế hoạch cũ.
  const plan = previewUpdate();
  if (!plan || plan.summary.changed === 0) return;

  const skipped = plan.summary.total - plan.summary.changed - plan.summary.unchanged;
  if (skipped > 0) {
    const ok = window.confirm(
      `Có ${skipped} dòng không áp dụng được. Vẫn áp dụng ${plan.summary.changed} dòng hợp lệ?`
    );
    if (!ok) return;
  }

  el.applyUpdateBtn.disabled = true;
  try {
    const data = await patchVocabBatch(plan.changedEntries);
    const byId = new Map((data.updated ?? []).map((word) => [String(word.id), word]));
    state.words = state.words.map((word) => byId.get(String(word.id)) ?? word);
    state.stats = data.stats ?? state.stats;

    importQueue.reconcile(state.words);
    renderTable();
    renderQueue();

    const skippedCount = data.skipped?.length ?? 0;
    toast(`Đã cập nhật ${data.updatedCount ?? 0} từ${skippedCount > 0 ? `, bỏ qua ${skippedCount} dòng` : ''}.`);
    previewUpdate();
  } catch (err) {
    toast(err.message, true);
  } finally {
    renderUpdatePreview(state.updatePlan);
  }
}

async function submitQueue() {
  const payload = importQueue.getSubmittableItems();
  if (payload.length === 0) {
    toast('Không có từ hợp lệ nào để gửi.', true);
    return;
  }

  const submittedIds = importQueue.getItems()
    .filter((item) => item.errors.length === 0 && item.duplicateOf === null)
    .map((item) => item.queueId);

  el.submitQueueBtn.disabled = true;
  try {
    const data = await postVocabBatch(payload);
    // Cập nhật deck trước khi reconcile để dòng trùng còn lại đối chiếu đúng.
    state.words = [...state.words, ...(data.added ?? [])];
    importQueue.removeSubmitted(submittedIds, state.words);
    state.stats = data.stats ?? state.stats;

    updateVocabSubtitle();
    renderTable();
    renderQueue();

    const skipped = data.skippedDuplicates?.length ?? 0;
    toast(`Đã thêm ${data.addedCount ?? 0} từ${skipped > 0 ? `, bỏ qua ${skipped} từ trùng` : ''}.`);
    if (importQueue.getSummary().total === 0) closeImport();
  } catch (err) {
    toast(err.message, true);
  } finally {
    renderQueue();
  }
}

function downloadSampleCsv() {
  const blob = new Blob([ZH_SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zh-vocab-import-sample.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function updateLocalWord(card) {
  if (!card) return;
  const index = state.words.findIndex((w) => String(w.id) === String(card.id));
  if (index !== -1) state.words[index] = card;
  const queueIndex = state.session.cards.findIndex((c) => String(c.id) === String(card.id));
  if (queueIndex !== -1) state.session.cards[queueIndex] = card;
}

/* ============================== data loading ============================== */

async function loadData() {
  el.loadingState.hidden = false;
  try {
    const data = await fetchVocab();
    state.words = data.words ?? [];
    state.stats = data.stats ?? null;
    importQueue.reconcile(state.words);
    updateVocabSubtitle();
    renderTable();
    renderQueue();
  } catch (err) {
    el.loadingState.textContent = `Không tải được dữ liệu: ${err.message}`;
    el.loadingState.hidden = false;
    toast(err.message, true);
  } finally {
    el.loadingState.hidden = true;
  }
}

/* ============================== study mode ============================== */

function openOverlay() {
  el.overlay.hidden = false;
  el.overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('study-open');
  el.closeStudyBtn.focus({ preventScroll: true });
}

function closeOverlay() {
  state.session.active = false;
  el.overlay.hidden = true;
  el.overlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('study-open');
  renderTable();
}

function showCardChrome(showCard) {
  el.flashcard.hidden = !showCard;
  el.footer.hidden = !showCard;
  el.studyEmpty.hidden = showCard;
}

function showStudyEmpty(message) {
  showCardChrome(false);
  el.studyCounter.textContent = `${state.session.reviewed} thẻ đã ôn`;
  el.progressBar.style.width = '100%';
  el.studyKicker.textContent = 'Hoàn thành';
  if (message) el.studyEmptyText.textContent = message;
}

function applyCardPinyinVisibility() {
  if (!el.cardPinyin) return;
  el.cardPinyin.hidden = !state.showPinyin;
  if (el.toggleCardPinyinLabel) {
    el.toggleCardPinyinLabel.textContent = state.showPinyin ? 'Ẩn pinyin' : 'Hiện pinyin';
  }
  el.toggleCardPinyinBtn?.classList.toggle('active', !state.showPinyin);
}

function fillCard(card) {
  const srs = card.srs ?? {};
  el.cardWord.textContent = card.word ?? '';
  el.cardPinyin.textContent = card.pinyin ?? '';
  el.cardMeaning.textContent = card.meaning ?? '—';
  el.cardExample.textContent = card.example ?? '—';

  const examplePinyin = String(card.examplePinyin ?? '').trim();
  el.cardExamplePinyin.textContent = examplePinyin;
  el.cardExamplePinyin.hidden = !examplePinyin;

  const family = card.sub || '—';
  el.cardFamily.textContent = family;
  el.cardFamilyBlock.hidden = !card.sub;

  const stateKey = srs.state ?? 'new';
  el.cardState.textContent = STATE_LABEL[stateKey] ?? stateKey;
  el.cardState.className = `state-badge state-${stateKey}`;
  const weight = Number(srs.weight ?? 0);
  el.cardWeight.textContent = `trọng số ${weight.toFixed(1)}`;
  applyCardPinyinVisibility();
}

function renderStudy() {
  const session = state.session;
  const card = session.cards[session.index];
  session.revealed = false;

  if (!card) {
    showStudyEmpty();
    return;
  }

  showCardChrome(true);
  el.studyKicker.textContent = session.reviewed > 0
    ? `Đã chấm ${session.reviewed} thẻ`
    : (session.includeAhead ? 'Ôn trước' : 'Ôn tập');
  el.studyCounter.textContent = `${session.index + 1} / ${session.cards.length}`;
  el.progressBar.style.width = `${Math.round((session.index / session.cards.length) * 100)}%`;

  fillCard(card);

  el.flashcard.classList.remove('is-revealed');
  el.revealBtn.hidden = false;
  el.ratingGrid.hidden = true;
  el.ratingButtons.forEach((button) => { button.disabled = false; });

  // Nhãn thời gian lấy trực tiếp từ engine SRS dùng chung.
  try {
    const previews = previewNextIntervals(card);
    el.intervalLabels.forEach((label) => {
      label.textContent = previews[label.dataset.interval] ?? '—';
    });
  } catch {
    el.intervalLabels.forEach((label) => { label.textContent = '—'; });
  }
}

function revealCard() {
  if (!state.session.active || state.session.revealed) return;
  if (!state.session.cards[state.session.index]) return;
  state.session.revealed = true;
  el.flashcard.classList.add('is-revealed');
  el.revealBtn.hidden = true;
  el.ratingGrid.hidden = false;
}

async function startStudy({ includeAhead = false } = {}) {
  if (state.session.busy) return;
  state.session.busy = true;
  el.startStudyBtn.disabled = true;

  try {
    const data = await fetchStudyQueue({ limit: 50, includeAhead });
    state.stats = data.stats ?? state.stats;
    updateDueBadge();

    state.session = {
      cards: data.queue ?? [],
      index: 0,
      reviewed: 0,
      revealed: false,
      active: true,
      includeAhead,
      busy: false
    };

    openOverlay();
    renderStudy();

    if (state.session.cards.length === 0) {
      showStudyEmpty(includeAhead
        ? 'Không có thẻ nào trong hệ thống. Hãy thêm từ vựng hoặc đặt lại tiến độ.'
        : 'Bạn đã hoàn thành hàng đợi hôm nay. Có thể ôn trước các thẻ sắp đến hạn hoặc đặt lại tiến độ.');
    }
  } catch (err) {
    toast(err.message, true);
  } finally {
    state.session.busy = false;
    el.startStudyBtn.disabled = false;
  }
}

async function refillQueue() {
  const session = state.session;
  const data = await fetchStudyQueue({ limit: 50, includeAhead: session.includeAhead });
  state.stats = data.stats ?? state.stats;
  updateDueBadge();

  if ((data.queue ?? []).length > 0) {
    session.cards = data.queue;
    session.index = 0;
    renderStudy();
  } else {
    showStudyEmpty('Bạn đã hoàn thành toàn bộ thẻ đến hạn. Quay lại sau hoặc ôn trước các thẻ sắp tới hạn.');
  }
}

async function rate(rating) {
  const session = state.session;
  if (!session.active || !session.revealed || session.busy) return;
  const card = session.cards[session.index];
  if (!card) return;

  session.busy = true;
  el.ratingButtons.forEach((button) => { button.disabled = true; });

  try {
    const data = await postReview(card.id, rating);
    updateLocalWord(data.card);
    state.stats = data.stats ?? state.stats;
    updateDueBadge();

    session.reviewed += 1;
    session.index += 1;
    session.revealed = false;

    if (session.index < session.cards.length) {
      renderStudy();
    } else {
      await refillQueue();
    }
  } catch (err) {
    toast(err.message, true);
    el.ratingButtons.forEach((button) => { button.disabled = false; });
  } finally {
    session.busy = false;
  }
}

/* ============================== events ============================== */

el.searchInput.addEventListener('input', (event) => {
  state.query = event.target.value.trim();
  renderTable();
});

el.posFilters.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-pos]');
  if (!button) return;
  state.pos = button.dataset.pos;
  renderPosFilters();
  renderTable();
});

el.qualityFilter.addEventListener('change', (event) => {
  state.quality = event.target.value;
  renderTable();
});

el.copyVocabCsvBtn.addEventListener('click', copyVocabCsv);

el.toggleMeaningBtn.addEventListener('click', () => {
  document.body.classList.toggle('hide-meaning');
  el.toggleMeaningBtn.classList.toggle('active');
});

el.weightSortBtn.addEventListener('click', () => {
  state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
  renderTable();
});

el.vocabBody.addEventListener('click', (event) => {
  const editButton = event.target.closest('[data-edit-id]');
  if (editButton) {
    openUpdateForWord(editButton.dataset.editId);
    return;
  }

  const speakButton = event.target.closest('[data-speak]');
  if (speakButton) speak(speakButton.dataset.speak);
});

el.startStudyBtn.addEventListener('click', () => startStudy());
el.closeStudyBtn.addEventListener('click', closeOverlay);

el.toggleCardPinyinBtn.addEventListener('click', () => {
  state.showPinyin = !state.showPinyin;
  applyCardPinyinVisibility();
});

/* ---------- import modal ---------- */
el.openImportBtn.addEventListener('click', openImport);
el.closeImportBtn.addEventListener('click', closeImport);

el.importOverlay.addEventListener('click', (event) => {
  if (event.target === el.importOverlay) closeImport();
});

el.importTabs.forEach((tab) => {
  tab.addEventListener('click', () => activateImportTab(tab.dataset.importTab));
});

el.vocabForm.addEventListener('submit', (event) => {
  event.preventDefault();

  const pos = selectedFormPos();
  if (!pos) {
    toast('Chọn ít nhất một loại từ.', true);
    el.formPosGroup?.querySelector('input')?.focus();
    return;
  }

  const result = importQueue.enqueue([{
    word: el.formWord.value,
    pinyin: el.formPinyin.value,
    pos,
    meaning: el.formMeaning.value,
    example: el.formExample.value,
    examplePinyin: el.formExamplePinyin.value,
    sub: el.formSub.value
  }], 'form', state.words);

  el.vocabForm.reset();
  renderQueue();

  if (result.invalidCount > 0) {
    toast('Đã thêm vào hàng đợi nhưng dòng còn lỗi — kiểm tra cột Trạng thái.', true);
  } else if (result.duplicateCount > 0) {
    toast('Đã thêm vào hàng đợi (từ này đã tồn tại nên sẽ bị bỏ qua khi SUBMIT).');
  } else {
    toast('Đã thêm từ vào hàng đợi.');
  }
  el.formWord.focus();
});

async function loadCsvFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    applyCsvText(text, 'csv-file', file.name);
  } catch (err) {
    toast(`Không đọc được file CSV: ${err.message}`, true);
  }
}

el.csvFileInput.addEventListener('change', async (event) => {
  const input = event.target;
  await loadCsvFile(input.files?.[0]);
  input.value = '';
});

el.csvDropzone.addEventListener('click', () => el.csvFileInput.click());

el.csvDropzone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    el.csvFileInput.click();
  }
});

['dragenter', 'dragover'].forEach((type) => {
  el.csvDropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.csvDropzone.classList.add('is-dragover');
  });
});

['dragleave', 'drop'].forEach((type) => {
  el.csvDropzone.addEventListener(type, (event) => {
    event.preventDefault();
    el.csvDropzone.classList.remove('is-dragover');
  });
});

el.csvDropzone.addEventListener('drop', async (event) => {
  await loadCsvFile(event.dataTransfer?.files?.[0]);
});

el.downloadSampleCsvBtn.addEventListener('click', downloadSampleCsv);

el.parsePasteToQueueBtn.addEventListener('click', () => {
  const text = el.csvPasteInput.value;
  if (!text.trim()) {
    toast('Chưa có nội dung CSV để nạp.', true);
    return;
  }
  applyCsvText(text, 'csv-paste', 'ô dán CSV');
});

el.clearPasteBtn.addEventListener('click', () => {
  el.csvPasteInput.value = '';
  el.csvPasteInput.focus();
});

el.previewUpdateBtn.addEventListener('click', previewUpdate);

el.clearUpdateBtn.addEventListener('click', () => {
  el.csvUpdateInput.value = '';
  state.updatePlan = null;
  renderUpdatePreview(null);
  el.csvUpdateInput.focus();
});

el.csvUpdateInput.addEventListener('input', () => {
  if (!state.updatePlan) return;
  state.updatePlan = null;
  renderUpdatePreview(null);
});

el.applyUpdateBtn.addEventListener('click', applyUpdate);

el.aiPromptsList.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-copy-prompt]');
  if (!button) return;
  const template = AI_PROMPT_TEMPLATES[Number(button.dataset.copyPrompt)];
  if (!template) return;

  const ok = await copyText(template.prompt);
  toast(ok ? 'Đã copy prompt vào clipboard.' : 'Không copy được — hãy chọn và copy thủ công.', !ok);
});

el.queueSummary.addEventListener('click', (event) => {
  const button = event.target.closest('[data-queue-filter]');
  if (!button) return;
  state.queueFilter = button.dataset.queueFilter;
  renderQueue();
});

el.queueTableBody.addEventListener('change', (event) => {
  const field = event.target.closest('[data-field]');
  if (!field) return;
  const row = field.closest('[data-queue-id]');
  if (!row) return;

  const isPos = field.dataset.field === 'pos';
  const queueId = row.dataset.queueId;
  const value = isPos
    ? ZH_POS.filter((pos) => row.querySelector(`input[data-field="pos"][value="${pos}"]:checked`)).join(',')
    : field.value;

  importQueue.updateItem(queueId, { [field.dataset.field]: value }, state.words);
  renderQueue();

  // renderQueue() thay toàn bộ tbody: trả focus về chip POS vừa bấm để chọn tiếp.
  if (isPos) {
    const nextRow = [...el.queueTableBody.querySelectorAll('[data-queue-id]')]
      .find((candidate) => candidate.dataset.queueId === queueId);
    nextRow?.querySelector(`input[data-field="pos"][value="${field.value}"]`)?.focus();
  }
});

el.queueTableBody.addEventListener('click', (event) => {
  const button = event.target.closest('[data-queue-remove]');
  if (!button) return;
  const row = button.closest('[data-queue-id]');
  if (!row) return;

  importQueue.removeItem(row.dataset.queueId, state.words);
  renderQueue();
});

el.copyQueueBtn.addEventListener('click', async () => {
  const items = filterQueueItems(importQueue.getItems());
  if (items.length === 0) return;

  const ok = await copyText(buildZhCsvText(items));
  const filterLabel = QUEUE_FILTER_LABEL[state.queueFilter] ?? 'hiện tại';
  toast(
    ok
      ? `Đã copy ${items.length} dòng CSV (${filterLabel}).`
      : 'Không copy được CSV — hãy thử lại.',
    !ok
  );
});

el.clearQueueBtn.addEventListener('click', () => {
  if (importQueue.getSummary().total === 0) return;
  if (!window.confirm('Xoá toàn bộ từ đang chờ trong hàng đợi?')) return;
  importQueue.clear();
  renderQueue();
  toast('Đã xoá hàng đợi.');
});

el.submitQueueBtn.addEventListener('click', submitQueue);

el.overlay.addEventListener('click', (event) => {
  if (event.target === el.overlay) closeOverlay();
});

el.flashcard.addEventListener('click', (event) => {
  if (event.target.closest('button')) return;
  revealCard();
});

el.revealBtn.addEventListener('click', revealCard);

el.cardSpeakBtn.addEventListener('click', () => {
  const card = state.session.cards[state.session.index];
  if (card) speak(card.word);
});

el.ratingGrid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-rating]');
  if (!button) return;
  rate(Number(button.dataset.rating));
});

el.studyAheadBtn.addEventListener('click', () => startStudy({ includeAhead: true }));

el.resetProgressBtn.addEventListener('click', async () => {
  const ok = window.confirm(`Đặt lại toàn bộ tiến độ SRS của ${state.words.length} từ? Hành động này không thể hoàn tác.`);
  if (!ok) return;

  el.resetProgressBtn.disabled = true;
  try {
    const data = await resetProgress();
    state.words = data.words ?? [];
    state.stats = data.stats ?? null;
    importQueue.reconcile(state.words);
    updateVocabSubtitle();
    closeOverlay();
    renderTable();
    renderQueue();
    toast('Đã đặt lại tiến độ học.');
  } catch (err) {
    toast(err.message, true);
  } finally {
    el.resetProgressBtn.disabled = false;
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !el.importOverlay.hidden) {
    closeImport();
    return;
  }

  const session = state.session;
  if (!session.active) return;

  if (event.key === 'Escape') {
    closeOverlay();
    return;
  }

  if (event.code === 'Space') {
    event.preventDefault();
    if (!session.revealed) revealCard();
    return;
  }

  if (['1', '2', '3', '4'].includes(event.key) && session.revealed) {
    event.preventDefault();
    rate(Number(event.key));
  }
});

/* ============================== boot ============================== */

function boot() {
  renderIcons();
  renderPosFilters();
  renderFormPosChoices();
  applyCardPinyinVisibility();
  loadData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
