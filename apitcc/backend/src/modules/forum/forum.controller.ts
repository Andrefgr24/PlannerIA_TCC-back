import { Response, NextFunction } from 'express'
import { ForumService } from './forum.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const forumService = new ForumService()

export class ForumController {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const threads = await forumService.listThreads()
      res.status(200).json(threads)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id || 1
      const created = await forumService.createThread(req.body, userId)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  }

  async reply(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const { message, role } = req.body
      const userId = req.user?.id || 1
      const reply = await forumService.replyThread(id, message, role, userId)
      res.status(201).json(reply)
    } catch (err) {
      next(err)
    }
  }
}
