import { Router } from 'express'
import { DashboardController } from './dashboard.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const dashboardController = new DashboardController()

router.get('/metrics', authMiddleware, (req, res, next) => dashboardController.getMetrics(req, res, next))
router.get('/recent-plans', authMiddleware, (req, res, next) => dashboardController.getRecentPlans(req, res, next))
router.get('/alerts', authMiddleware, (req, res, next) => dashboardController.getAlerts(req, res, next))

export default router
