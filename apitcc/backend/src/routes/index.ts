import { Router } from 'express'
import authRoutes from '../modules/auth/auth.routes'
import dashboardRoutes from '../modules/dashboard/dashboard.routes'
import turmasRoutes from '../modules/turmas/turmas.routes'
import estudantesRoutes from '../modules/estudantes/estudantes.routes'
import scoreRoutes from '../modules/score/score.routes'
import planejamentosRoutes from '../modules/planejamentos/planejamentos.routes'
import gedRoutes from '../modules/ged/ged.routes'
import acompanhamentoRoutes from '../modules/acompanhamento/acompanhamento.routes'
import forumRoutes from '../modules/forum/forum.routes'
import iaRoutes from '../modules/ia/ia.routes'

const router = Router()

router.use('/auth', authRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/turmas', turmasRoutes)
router.use('/estudantes', estudantesRoutes)
router.use('/score', scoreRoutes)
router.use('/planejamentos', planejamentosRoutes)
router.use('/ged', gedRoutes)
router.use('/acompanhamento', acompanhamentoRoutes)
router.use('/forum', forumRoutes)
router.use('/ia', iaRoutes)

export default router
