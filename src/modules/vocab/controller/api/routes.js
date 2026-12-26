import { Router } from 'express';
import { wrapAsync } from '../../../../shared/http/wrapAsync.js';

// Router từ vựng dùng chung; core mount theo từng prefix ngôn ngữ.
export function createRouter({ controller }) {
  if (!controller) throw new Error('Thiếu controller cho router từ vựng.');
  const router = Router();
  router.get('/', wrapAsync(controller.getAllWords));
  router.get('/queue', wrapAsync(controller.getStudySession));
  router.post('/reset', wrapAsync(controller.resetProgress));
  router.post('/batch', wrapAsync(controller.importWordsBatch));
  router.patch('/batch', wrapAsync(controller.updateWordsBatch));
  router.post('/:id/review', wrapAsync(controller.submitReview));
  return router;
}
