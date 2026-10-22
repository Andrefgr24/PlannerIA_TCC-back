import { Router } from 'express'
import { ForumController } from './forum.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const forumController = new ForumController()

router.get('/', authMiddleware, (req, res, next) => forumController.list(req, res, next))
router.post('/', authMiddleware, (req, res, next) => forumController.create(req, res, next))
router.post('/:id/respostas', authMiddleware, (req, res, next) => forumController.reply(req, res, next))

export default router
