import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVocabDao } from './dao/vocabDao.js';
import { createVocabService } from './service/vocabService.js';
import { createVocabController } from './controller/api/vocabController.js';
import { createRouter } from './controller/api/routes.js';
import { enProfile } from './dto/en/profile.js';
import { zhProfile } from './dto/zh/profile.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(MODULE_DIR, '..', '..', '..');
const VIEW_ROOT = path.join(MODULE_DIR, 'controller', 'view');
const DTO_ROOT = path.join(MODULE_DIR, 'dto');

export const profiles = Object.freeze({ en: enProfile, zh: zhProfile });

export function getDefaultDataFile(lang) {
  return path.join(ROOT_DIR, 'data', lang, 'vocab.json');
}

// Tạo một instance module từ vựng cho từng ngôn ngữ từ cùng bộ dao/service/controller.
export function createModule({ lang = 'en', dataFile = getDefaultDataFile(lang) } = {}) {
  const profile = profiles[lang];
  if (!profile) throw new Error(`Ngôn ngữ chưa hỗ trợ: ${lang}`);

  const dao = createVocabDao({ dataFile, dataLabel: profile.dataLabel });
  const service = createVocabService({ dao, profile });
  const controller = createVocabController({ service });
  const router = createRouter({ controller });

  return {
    lang,
    router,
    viewDir: path.join(VIEW_ROOT, lang),
    dtoDir: path.join(DTO_ROOT, lang),
    dao,
    service,
    controller
  };
}
