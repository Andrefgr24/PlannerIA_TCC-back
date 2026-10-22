import { Router } from 'express'
import { AcompanhamentoController } from './acompanhamento.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const acompanhamentoController = new AcompanhamentoController()

router.get('/', authMiddleware, (req, res, next) => acompanhamentoController.listAll(req, res, next))
router.get('/turma/:turmaId', authMiddleware, (req, res, next) => acompanhamentoController.listByTurma(req, res, next))
router.get('/estudante/:studentId', authMiddleware, (req, res, next) => acompanhamentoController.listByStudent(req, res, next))
router.post('/registros', authMiddleware, (req, res, next) => acompanhamentoController.create(req, res, next))

export default router
