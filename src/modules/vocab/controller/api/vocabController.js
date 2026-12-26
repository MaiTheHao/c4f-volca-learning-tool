import { HttpError } from '../../../../shared/http/httpError.js';

const MAX_LIMIT = 200;

function parseLimit(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return 20;
  return Math.min(MAX_LIMIT, Math.max(1, n));
}

function parseBoolean(value) {
  return value === 'true' || value === '1' || value === 1;
}

// Controller API từ vựng: chỉ đọc request, gọi service và trả response HTTP.
export function createVocabController({ service }) {
  if (!service) throw new Error('Thiếu service cho controller từ vựng.');

  async function run(res, action) {
    try {
      return await action();
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      const payload = { error: err.message };
      if (err.details !== undefined) payload.details = err.details;
      res.status(err.status).json(payload);
      return undefined;
    }
  }

  async function getAllWords(_req, res) {
    await run(res, async () => res.json(await service.getAllWords({ now: Date.now() })));
  }

  async function getStudySession(req, res) {
    const limit = parseLimit(req.query.limit);
    const includeAhead = parseBoolean(req.query.includeAhead);
    await run(res, async () => res.json(await service.getStudySession({ limit, includeAhead, now: Date.now() })));
  }

  async function submitReview(req, res) {
    await run(res, async () => res.json(await service.submitReview({
      id: req.params.id,
      rating: Number(req.body?.rating),
      now: Date.now()
    })));
  }

  async function importWordsBatch(req, res) {
    const body = req.body ?? {};
    await run(res, async () => {
      const result = await service.importWordsBatch({
        words: body.words,
        duplicateStrategy: body.duplicateStrategy,
        now: Date.now()
      });
      res.status(result.status).json(result.body);
    });
  }

  async function updateWordsBatch(req, res) {
    const body = req.body ?? {};
    await run(res, async () => res.json(await service.updateWordsBatch({ words: body.words, now: Date.now() })));
  }

  async function resetProgress(_req, res) {
    await run(res, async () => res.json(await service.resetProgress({ now: Date.now() })));
  }

  return {
    getAllWords,
    getStudySession,
    submitReview,
    importWordsBatch,
    updateWordsBatch,
    resetProgress
  };
}
