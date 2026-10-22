import { Response, NextFunction } from 'express'
import { IaService } from './ia.service'
import { AuthenticatedRequest } from '../../middlewares/auth.middleware'

const iaService = new IaService()

export class IaController {
  async listConversations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id || 1
      const convs = await iaService.listConversations(userId)
      res.status(200).json(convs)
    } catch (err) {
      next(err)
    }
  }

  async createConversation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id || 1
      const { title, category } = req.body
      const conv = await iaService.createConversation(title || 'Nova Conversa', category, userId)
      res.status(201).json(conv)
    } catch (err) {
      next(err)
    }
  }

  async getMessages(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params
      const messages = await iaService.getMessages(Number(id))
      res.status(200).json(messages)
    } catch (err) {
      next(err)
    }
  }

  async sendMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params
      const { text, screenContext } = req.body

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Texto da mensagem é obrigatório' })
        return
      }

      const reply = await iaService.sendMessage(Number(id), text, screenContext)
      res.status(201).json(reply)
    } catch (err) {
      next(err)
    }
  }

  async decodeBncc(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { bncc, subject, classTarget } = req.body
      if (!bncc || !String(bncc).trim()) {
        res.status(400).json({ error: 'Informe ao menos um código BNCC para decodificar.' })
        return
      }
      const result = await iaService.decodeBnccCode(String(bncc).trim(), subject, classTarget)
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }

  async parsePlanningModel(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const file = req.file
      if (!file) {
        res.status(400).json({ error: 'Envie um arquivo de modelo (.pdf ou .docx).' })
        return
      }
      const parsed = await iaService.parsePlanningModelFile(
        file.path,
        file.originalname,
        file.mimetype
      )
      res.status(200).json(parsed)
    } catch (err) {
      next(err)
    }
  }

  async adaptPlanning(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { planData, studentQuery, studentId } = req.body
      const result = await iaService.adaptPlanningForStudent({
        planData,
        studentQuery,
        studentId
      })
      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  }
}
