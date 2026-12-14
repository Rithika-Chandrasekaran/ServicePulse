import { Router } from 'express';
import { getDashboardAnalytics, getServiceAnalytics } from '../controllers/analyticsController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.use(protect);

router.get('/dashboard', getDashboardAnalytics);
router.get('/services/:id', getServiceAnalytics);

export default router;
