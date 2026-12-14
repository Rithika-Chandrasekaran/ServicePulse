import { Router } from 'express';
import { body } from 'express-validator';
import {
  getMonitors,
  getMonitor,
  createMonitor,
  updateMonitor,
  deleteMonitor,
  checkMonitorNow,
} from '../controllers/monitorController.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(protect);

router.get('/', getMonitors);
router.get('/:id', getMonitor);

router.post(
  '/',
  authorize('admin'),
  [
    body('name').trim().notEmpty().withMessage('Monitor name is required'),
    body('url').trim().notEmpty().withMessage('URL is required').isURL({ protocols: ['http', 'https'] }).withMessage('URL must be a valid http/https URL'),
    body('intervalMs').optional().isInt({ min: 10000, max: 3600000 }).withMessage('Interval must be between 10s and 1h'),
    body('active').optional().isBoolean().withMessage('active must be boolean'),
  ],
  validate,
  createMonitor
);

router.patch(
  '/:id',
  authorize('admin'),
  [
    body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
    body('url').optional().trim().isURL({ protocols: ['http', 'https'] }).withMessage('URL must be a valid http/https URL'),
    body('intervalMs').optional().isInt({ min: 10000, max: 3600000 }).withMessage('Interval must be between 10s and 1h'),
    body('active').optional().isBoolean().withMessage('active must be boolean'),
  ],
  validate,
  updateMonitor
);

router.delete('/:id', authorize('admin'), deleteMonitor);
router.post('/:id/check', authorize('admin'), checkMonitorNow);

export default router;
