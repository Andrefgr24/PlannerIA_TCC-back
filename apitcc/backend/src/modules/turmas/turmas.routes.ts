import { Router } from 'express'
import multer from 'multer'
import path from 'path'
import { TurmasController } from './turmas.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const upload = multer({
  dest: 'uploads/listas/',
  limits: { fileSize: 15 * 1024 * 1024 } // 15MB
})

const router = Router()
const turmasController = new TurmasController()

router.get('/', authMiddleware, (req, res, next) => turmasController.list(req, res, next))
router.post('/', authMiddleware, (req, res, next) => turmasController.create(req, res, next))
router.put('/:id', authMiddleware, (req, res, next) => turmasController.update(req, res, next))
router.post('/import-students', authMiddleware, upload.single('file'), (req, res, next) => turmasController.importStudents(req, res, next))
router.delete('/:id', authMiddleware, (req, res, next) => turmasController.delete(req, res, next))

export default router
