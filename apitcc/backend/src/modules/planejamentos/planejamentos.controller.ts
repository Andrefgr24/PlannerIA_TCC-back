import { Response, NextFunction } from 'express'
import { PlanejamentosService } from './planejamentos.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const planejamentosService = new PlanejamentosService()

export class PlanejamentosController {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { tipo } = req.query
      const plans = await planejamentosService.list(tipo as string)
      res.status(200).json(plans)
    } catch (err) {
      next(err)
    }
  }

  async getById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const plan = await planejamentosService.getById(id)
      res.status(200).json(plan)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id || 1
      const created = await planejamentosService.create(req.body, userId)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  }

  async updateTurma(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const { turmaId } = req.body
      const updated = await planejamentosService.updateTurma(id, turmaId ? Number(turmaId) : null)
      res.status(200).json(updated)
    } catch (err) {
      next(err)
    }
  }
}
