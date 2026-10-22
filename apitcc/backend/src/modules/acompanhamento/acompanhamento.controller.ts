import { Response, NextFunction } from 'express'
import { AcompanhamentoService } from './acompanhamento.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const acompanhamentoService = new AcompanhamentoService()

export class AcompanhamentoController {
  async listAll(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const logs = await acompanhamentoService.listAll()
      res.status(200).json(logs)
    } catch (err) {
      next(err)
    }
  }

  async listByTurma(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const turmaId = req.params.turmaId as string
      const events = await acompanhamentoService.listByTurma(turmaId)
      res.status(200).json(events)
    } catch (err) {
      next(err)
    }
  }

  async listByStudent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentId = req.params.studentId as string
      const logs = await acompanhamentoService.listByStudent(studentId)
      res.status(200).json(logs)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id || 1
      const created = await acompanhamentoService.create(req.body, userId)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  }
}
