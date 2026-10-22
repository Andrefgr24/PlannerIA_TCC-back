import { Router } from 'express'
import { AuthController } from './auth.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const router = Router()
const authController = new AuthController()

router.post('/register', (req, res, next) => authController.register(req, res, next))
router.post('/login', (req, res, next) => authController.login(req, res, next))
router.get('/me', authMiddleware, (req, res, next) => authController.me(req, res, next))

export default router
