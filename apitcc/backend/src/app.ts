import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import path from 'path'
import routes from './routes'
import { errorHandler } from './middlewares/error.middleware'

const app = express()

// Middlewares essenciais de segurança e parsing
app.use(helmet({
  crossOriginResourcePolicy: false // Permite servir arquivos do GED para o frontend
}))

app.use(cors({
  origin: '*', // Em desenvolvimento aceita o frontend Vite (localhost:5173)
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))

app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// Servir arquivos estáticos (upload de documentos GED)
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')))

// Healthcheck
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'online',
    platform: 'BÚSSOLA Backend API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  })
})

// Rota raiz com documentação dos módulos
app.get('/', (req, res) => {
  res.status(200).json({
    message: 'API da Plataforma BÚSSOLA está em operação!',
    version: '1.0.0',
    endpoints: {
      auth: '/api/v1/auth',
      dashboard: '/api/v1/dashboard',
      turmas: '/api/v1/turmas',
      estudantes: '/api/v1/estudantes',
      score: '/api/v1/score',
      planejamentos: '/api/v1/planejamentos',
      ged: '/api/v1/ged',
      acompanhamento: '/api/v1/acompanhamento',
      forum: '/api/v1/forum',
      ia: '/api/v1/ia'
    }
  })
})

// Rotas da API v1
app.use('/api/v1', routes)

// Middleware centralizado de tratamento de erros
app.use(errorHandler)

export default app
