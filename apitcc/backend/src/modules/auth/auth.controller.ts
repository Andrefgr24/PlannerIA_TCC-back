import { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { AuthService } from './auth.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const authService = new AuthService()

const registerSchema = z.object({
  name: z.string().min(3, 'O nome deve ter no mínimo 3 caracteres'),
  email: z.string().email('E-mail em formato inválido'),
  password: z.string().length(6, 'A senha deve conter exatamente 6 caracteres alfanuméricos'),
  areas: z.array(z.string()).optional()
})

const loginSchema = z.object({
  email: z.string().email('E-mail em formato inválido'),
  password: z.string().min(1, 'A senha é obrigatória')
})

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const validatedData = registerSchema.parse(req.body)
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const result = await authService.register(validatedData, ip)
      res.status(201).json(result)
    } catch (err) {
      next(err)
    }
  }

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const validatedData = loginSchema.parse(req.body)
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const result = await authService.login(validatedData, ip)
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }

  async me(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' })
        return
      }
      const profile = await authService.getProfile(req.user.id)
      res.status(200).json(profile)
    } catch (err) {
      next(err)
    }
  }
}
