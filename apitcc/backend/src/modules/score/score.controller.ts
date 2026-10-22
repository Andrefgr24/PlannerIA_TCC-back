import { Response, NextFunction } from 'express'
import { ScoreService } from './score.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const scoreService = new ScoreService()

export class ScoreController {
  async listByStudent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentId = req.params.studentId as string
      const list = await scoreService.listByStudent(studentId)
      res.status(200).json(list)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentId = req.params.studentId as string
      const userId = req.user?.id || 1
      const created = await scoreService.create(studentId, req.body, userId)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  }

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const numericId = Number(id.replace('ad-', ''))
      await scoreService.update(numericId, req.body)
      res.status(200).json({ success: true })
    } catch (err) {
      next(err)
    }
  }
}
