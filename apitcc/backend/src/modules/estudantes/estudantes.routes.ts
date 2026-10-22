import { Router } from 'express'
import { EstudantesController } from './estudantes.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const estudantesController = new EstudantesController()

router.get('/', authMiddleware, (req, res, next) => estudantesController.list(req, res, next))
router.get('/:id', authMiddleware, (req, res, next) => estudantesController.getById(req, res, next))
router.post('/', authMiddleware, (req, res, next) => estudantesController.create(req, res, next))
router.put('/:id', authMiddleware, (req, res, next) => estudantesController.update(req, res, next))
router.delete('/:id', authMiddleware, (req, res, next) => estudantesController.delete(req, res, next))
router.patch('/metas/:goalId', authMiddleware, (req, res, next) => estudantesController.updateGoal(req, res, next))
router.post('/:id/metas', authMiddleware, (req, res, next) => estudantesController.createGoal(req, res, next))

export default router

