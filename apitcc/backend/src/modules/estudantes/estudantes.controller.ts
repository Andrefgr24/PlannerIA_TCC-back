import { Response, NextFunction } from 'express'
import { z } from 'zod'
import { EstudantesService } from './estudantes.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const estudantesService = new EstudantesService()

const createStudentSchema = z.object({
  name: z.string().min(3, 'Nome do estudante é obrigatório'),
  birthDate: z.string().optional(),
  classId: z.union([z.string(), z.number()]).optional().nullable(),
  turmaId: z.union([z.string(), z.number()]).optional().nullable(),
  guardian: z.string().optional(),
  allergies: z.string().optional(),
  isPei: z.boolean().optional(),
  hasSpecialNeeds: z.boolean().optional(),
  inclusiveProfile: z.string().optional(),
  peiCid: z.string().optional(),
  peiSkills: z.string().optional(),
  peiBarriers: z.string().optional(),
  peiAssistive: z.string().optional(),
  peiGoals: z.string().optional(),
  peiDetails: z.any().optional()
}).passthrough()

export class EstudantesController {
  async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { turmaId, hasPei, search } = req.query
      const students = await estudantesService.listStudents({
        turmaId: turmaId as string,
        hasPei: hasPei !== undefined ? hasPei === 'true' : undefined,
        search: search as string
      })
      res.status(200).json(students)
    } catch (err) {
      next(err)
    }
  }

  async getById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const student = await estudantesService.getStudentById(id)
      res.status(200).json(student)
    } catch (err) {
      next(err)
    }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const validatedData = createStudentSchema.parse(req.body)
      const userId = req.user?.id || 1
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const student = await estudantesService.createStudent(validatedData, userId, ip)
      res.status(201).json(student)
    } catch (err) {
      next(err)
    }
  }

  async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const validatedData = createStudentSchema.parse(req.body)
      const userId = req.user?.id || 1
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const student = await estudantesService.updateStudent(id, validatedData, userId, ip)
      res.status(200).json(student)
    } catch (err) {
      next(err)
    }
  }

  async delete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string
      const userId = req.user?.id || 1
      const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1'
      const result = await estudantesService.deleteStudent(id, userId, ip)
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }

  async updateGoal(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const goalId = Number(req.params.goalId)
      const { status } = req.body
      const result = await estudantesService.updateGoalStatus(goalId, status)
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }

  async createGoal(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const studentId = req.params.id as string
      const { description, deadline, type } = req.body
      const result = await estudantesService.createGoal(studentId, { description, deadline, type })
      res.status(201).json(result)
    } catch (err) {
      next(err)
    }
  }
}

