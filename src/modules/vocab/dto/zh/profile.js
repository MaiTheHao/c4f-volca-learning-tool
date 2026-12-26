import {
  applyZhUpdatePlan,
  buildZhUpdatePlan,
  validateZhEntry,
  zhDuplicateKey
} from './schema.js';

// Profile ngôn ngữ ZH: schema/validate/cập nhật riêng của tiếng Trung.
export const zhProfile = {
  lang: 'zh',
  dataLabel: 'data/zh/vocab.json',
  validateEntry: validateZhEntry,
  duplicateKey: zhDuplicateKey,
  buildUpdatePlan: buildZhUpdatePlan,
  applyUpdatePlan(words, plan) {
    const nextWords = applyZhUpdatePlan(words, plan.items);
    const changedIds = new Set(
      plan.items.filter((item) => item.status === 'changed').map((item) => String(item.id))
    );
    const updated = nextWords.filter((word) => changedIds.has(String(word.id)));
    return { words: nextWords, updated };
  }
};
