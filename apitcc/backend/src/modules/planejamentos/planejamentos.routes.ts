import { Router } from 'express'
import { PlanejamentosController } from './planejamentos.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const planejamentosController = new PlanejamentosController()

router.get('/', authMiddleware, (req, res, next) => planejamentosController.list(req, res, next))
router.get('/:id', authMiddleware, (req, res, next) => planejamentosController.getById(req, res, next))
router.post('/', authMiddleware, (req, res, next) => planejamentosController.create(req, res, next))
router.patch('/:id/turma', authMiddleware, (req, res, next) => planejamentosController.updateTurma(req, res, next))

export default router
