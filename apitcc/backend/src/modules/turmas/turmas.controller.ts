import { Response, NextFunction } from 'express'
import { z } from 'zod'
import { TurmasService } from './turmas.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const turmasService = new TurmasService()

const createTurmaSchema = z.object({
  name: z.string().min(2, 'Nome da turma obrigatório'),
  shift: z.enum(['Matutino', 'Vespertino', 'Noturno', 'Integral']),
  networkType: z.enum(['Pública', 'Privada']).optional(),
  grade: z.string().optional(),
  totalStudents: z.number().int().positive().optional(),
  room: z.string().optional(),
  characteristics: z.string().optional()
})

export class TurmasController {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const turmas = await turmasService.listTurmas(req.user?.id)
      res.status(200).json(turmas)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const validatedData = createTurmaSchema.parse(req.body)
      const userId = req.user?.id || 1
      const result = await turmasService.createTurma(validatedData, userId)
      res.status(201).json(result)
    } catch (err) {
      next(err)
    }
  }

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const partialData = createTurmaSchema.partial().parse(req.body)
      const updated = await turmasService.updateTurma(id, partialData)
      res.status(200).json(updated)
    } catch (err) {
      next(err)
    }
  }

  async importStudents(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const file = req.file
      const { turmaId } = req.body

      if (!file) {
        res.status(400).json({ error: 'Nenhum arquivo enviado.' })
        return
      }

      if (!turmaId) {
        res.status(400).json({ error: 'ID da turma é obrigatório.' })
        return
      }

      const result = await turmasService.importStudentsFromFile(
        Number(turmaId),
        file.path,
        file.originalname
      )

      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }

  async delete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const userId = req.user?.id || 1
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const result = await turmasService.deleteTurma(id, userId, ip)
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }
}
