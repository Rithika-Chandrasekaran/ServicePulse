import { Router } from 'express';
import { body } from 'express-validator';
import {
  getIncidents,
  getIncident,
  createIncident,
  updateIncident,
  assignIncident,
  addNote,
} from '../controllers/incidentController.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(protect);

router.get('/', getIncidents);
router.get('/:id', getIncident);

router.post(
  '/',
  authorize('admin'),
  [
    body('monitor').notEmpty().withMessage('monitor is required'),
    body('title').trim().notEmpty().withMessage('Title is required'),
    body('severity').optional().isIn(['Low', 'Medium', 'High', 'Critical']).withMessage('Invalid severity'),
  ],
  validate,
  createIncident
);

router.patch(
  '/:id',
  [
    body('title').optional().trim().notEmpty().withMessage('Title cannot be empty'),
    body('severity').optional().isIn(['Low', 'Medium', 'High', 'Critical']).withMessage('Invalid severity'),
    body('status').optional().isIn(['Open', 'In Progress', 'Resolved']).withMessage('Invalid status'),
  ],
  validate,
  updateIncident
);

router.post(
  '/:id/assign',
  authorize('admin'),
  [body('assignedTo').notEmpty().withMessage('assignedTo is required')],
  validate,
  assignIncident
);

router.post(
  '/:id/notes',
  [body('text').trim().notEmpty().withMessage('Note text is required')],
  validate,
  addNote
);

export default router;
