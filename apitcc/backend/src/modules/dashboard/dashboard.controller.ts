import { Response, NextFunction } from 'express'
import { DashboardService } from './dashboard.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const dashboardService = new DashboardService()

export class DashboardController {
  async getMetrics(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const data = await dashboardService.getMetrics()
      res.status(200).json(data)
    } catch (err) {
      next(err)
    }
  }

  async getRecentPlans(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const plans = await dashboardService.getRecentPlans()
      res.status(200).json(plans)
    } catch (err) {
      next(err)
    }
  }

  async getAlerts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const alerts = await dashboardService.getAlerts()
      res.status(200).json(alerts)
    } catch (err) {
      next(err)
    }
  }
}
