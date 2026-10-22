import { Router } from 'express'
import multer from 'multer'
import path from 'path'
import { GedController } from './ged.controller'
import { authMiddleware } from '../../middlewares/auth.middleware'

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/ged/')
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9)
    cb(null, uniqueSuffix + path.extname(file.originalname))
  }
})

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 } // 15MB
})

const router = Router()
const gedController = new GedController()

router.get('/', authMiddleware, (req, res, next) => gedController.list(req, res, next))
router.post('/', authMiddleware, upload.single('file'), (req, res, next) => gedController.create(req, res, next))
router.post('/:id/download', authMiddleware, (req, res, next) => gedController.download(req, res, next))
router.delete('/:id', authMiddleware, (req, res, next) => gedController.delete(req, res, next))

export default router
