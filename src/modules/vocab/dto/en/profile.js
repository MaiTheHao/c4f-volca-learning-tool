import { validateWordEntry } from './vocabImport.js';
import { applyUpdatePlan as applyEnUpdatePlan, buildUpdatePlan } from './vocabUpdate.js';

// Profile ngôn ngữ EN: schema/validate/cập nhật riêng của tiếng Anh.
export const enProfile = {
  lang: 'en',
  dataLabel: 'data/en/vocab.json',
  validateEntry: validateWordEntry,
  duplicateKey: (word) => String(word?.word ?? '').trim().toLowerCase(),
  buildUpdatePlan,
  applyUpdatePlan(words, plan) {
    const { words: nextWords, updated } = applyEnUpdatePlan(words, plan.items);
    return { words: nextWords, updated };
  }
};
