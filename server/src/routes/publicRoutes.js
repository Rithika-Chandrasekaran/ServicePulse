import { Router } from 'express';
import { body } from 'express-validator';
import { getPublicStatus, submitPublicReport } from '../controllers/publicController.js';
import { validate } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Public routes: throttle reads lightly and writes strictly (unauthenticated
// reports are a spam/queue-flooding surface).
const readLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
const reportLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 10,
  message: 'Too many reports from this network. Please wait a few minutes and try again.',
});

router.get('/status', readLimiter, getPublicStatus);

router.post(
  '/report',
  reportLimiter,
  [
    body('monitor').notEmpty().withMessage('monitor is required'),
    body('title').trim().notEmpty().withMessage('Problem summary is required'),
    body('description').optional().isLength({ max: 2000 }).withMessage('Description is too long'),
    body('reporterEmail').optional().isEmail().withMessage('Invalid email'),
  ],
  validate,
  submitPublicReport
);

export default router;
