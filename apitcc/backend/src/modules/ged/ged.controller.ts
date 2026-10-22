import { Response, NextFunction } from 'express'
import { GedService } from './ged.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const gedService = new GedService()

export class GedController {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { category, studentId, search } = req.query
      const items = await gedService.list({
        category: category as string,
        studentId: studentId as string,
        search: search as string
      })
      res.status(200).json(items)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const file = req.file
      const userId = req.user?.id || 1
      const created = await gedService.create(req.body, file, userId)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  }

  async download(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      await gedService.incrementDownloads(id)
      res.status(200).json({ success: true, message: 'Download contabilizado' })
    } catch (err) {
      next(err)
    }
  }

  async delete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      await gedService.delete(id)
      res.status(200).json({ success: true, message: 'Documento excluído com sucesso' })
    } catch (err) {
      next(err)
    }
  }
}
