import app from './app'
import { env } from './config/env'
import { testDatabaseConnection } from './config/database'

async function bootstrap() {
  console.log('🚀 Inicializando Backend da Plataforma BÚSSOLA...')
  
  // Testar conectividade com o banco MySQL
  await testDatabaseConnection()

  const server = app.listen(env.PORT, () => {
    console.log(`
🧭 ========================================================
   PLATAFORMA BÚSSOLA — BACKEND API (TCC)
   Servidor rodando em: http://localhost:${env.PORT}
   Ambiente: Node.js + TypeScript
   Banco de Dados: MySQL (bussola_db)
   Documentação: http://localhost:${env.PORT}/
   Healthcheck: http://localhost:${env.PORT}/health
======================================================== 🧭
    `)
  })

  // Encerramento gracioso
  const gracefulShutdown = () => {
    console.log('\n🛑 Encerrando servidor Bússola...')
    server.close(() => {
      console.log('Servidor encerrado com sucesso.')
      process.exit(0)
    })
  }

  process.on('SIGTERM', gracefulShutdown)
  process.on('SIGINT', gracefulShutdown)
}

bootstrap().catch(err => {
  console.error('❌ Falha fatal ao inicializar o servidor:', err)
  process.exit(1)
})
