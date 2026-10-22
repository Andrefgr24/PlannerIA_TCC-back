import { Router } from 'express'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import { IaController } from './ia.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const uploadDir = 'uploads/temp/'
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true })
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir)
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9)
    cb(null, uniqueSuffix + path.extname(file.originalname))
  }
})

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }
})

const router = Router()
const iaController = new IaController()

router.get('/conversas', authMiddleware, (req, res, next) => iaController.listConversations(req, res, next))
router.post('/conversas', authMiddleware, (req, res, next) => iaController.createConversation(req, res, next))
router.get('/conversas/:id/mensagens', authMiddleware, (req, res, next) => iaController.getMessages(req, res, next))
router.post('/conversas/:id/mensagens', authMiddleware, (req, res, next) => iaController.sendMessage(req, res, next))

// Endpoints de Inteligência Pedagógica (BNCC, Leitura de Modelo PDF/DOCX e Adaptação PEI)
router.post('/bncc/decodificar', authMiddleware, (req, res, next) => iaController.decodeBncc(req, res, next))
router.post('/planejamento/ler-modelo', authMiddleware, upload.single('file'), (req, res, next) => iaController.parsePlanningModel(req, res, next))
router.post('/planejamento/adaptar', authMiddleware, (req, res, next) => iaController.adaptPlanning(req, res, next))

export default router
