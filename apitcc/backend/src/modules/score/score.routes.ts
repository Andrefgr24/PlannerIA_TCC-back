import { Router } from 'express'
import { ScoreController } from './score.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const scoreController = new ScoreController()

router.get('/estudante/:studentId', authMiddleware, (req, res, next) => scoreController.listByStudent(req, res, next))
router.post('/estudante/:studentId', authMiddleware, (req, res, next) => scoreController.create(req, res, next))
router.patch('/:id', authMiddleware, (req, res, next) => scoreController.update(req, res, next))

export default router
