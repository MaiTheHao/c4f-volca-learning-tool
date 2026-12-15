import { Router } from 'express';
import {
  getAllWords,
  getStudySession,
  importWordsBatch,
  resetProgress,
  submitReview,
  updateWordsBatch
} from '../controllers/vocabController.js';

const router = Router();

router.get('/', getAllWords);
router.get('/queue', getStudySession);
router.post('/reset', resetProgress);
router.post('/batch', importWordsBatch);
router.patch('/batch', updateWordsBatch);
router.post('/:id/review', submitReview);

export default router;
