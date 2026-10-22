import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, '../.env') })

async function cleanDatabase() {
  console.log('🧹 Conectando ao MySQL para limpar todos os dados pedagógicos (Clean Slate)...')
  
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bussola_db',
    multipleStatements: true
  })

  try {
    const docCleanPath = path.resolve(__dirname, '../../../../Documentos/database/clean.sql')
    const legacyCleanPath = path.resolve(__dirname, '../../../database/clean.sql')
    const cleanPath = fs.existsSync(docCleanPath) ? docCleanPath : legacyCleanPath
    const sql = fs.readFileSync(cleanPath, 'utf8')
    
    await connection.query(sql)
    console.log('✅ Banco de dados limpo com sucesso!')
    console.log('✨ Todas as turmas, estudantes, PEIs, planos e fóruns foram removidos.')
    console.log('🔑 A conta de professora foi mantida para permitir login e cadastro do zero:')
    console.log('   E-mail: kero.albuquerque@escola.com.br')
    console.log('   Senha:  prof26')
  } catch (error) {
    console.error('❌ Erro ao limpar banco de dados:', error.message)
    process.exit(1)
  } finally {
    await connection.end()
  }
}

cleanDatabase()
