import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, '../.env') })

async function wipeDatabase() {
  console.log('⚠️ Conectando ao MySQL para zerar 100% das tabelas (Wipe Total)...')
  
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bussola_db',
    multipleStatements: true
  })

  try {
    const docWipePath = path.resolve(__dirname, '../../../../Documentos/database/wipe.sql')
    const legacyWipePath = path.resolve(__dirname, '../../../database/wipe.sql')
    const wipePath = fs.existsSync(docWipePath) ? docWipePath : legacyWipePath
    const sql = fs.readFileSync(wipePath, 'utf8')
    
    await connection.query(sql)
    console.log('✅ Banco de dados 100% zerado!')
    console.log('✨ Todas as tabelas estão vazias. Você pode testar a tela de cadastro inicial de professor.')
  } catch (error) {
    console.error('❌ Erro ao zerar banco de dados:', error.message)
    process.exit(1)
  } finally {
    await connection.end()
  }
}

wipeDatabase()
