import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, '../.env') })

async function resetDatabase() {
  console.log('🔄 Conectando ao MySQL para resetar banco com dados padrão de demonstração...')
  
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bussola_db',
    multipleStatements: true
  })

  try {
    // Garantir que a tabela planejamentos tenha os novos tipos de ciclo e coluna JSON antes do seed
    try {
      await connection.query(`
        ALTER TABLE planejamentos 
        MODIFY COLUMN tipo_ciclo ENUM(
          'Anual',
          'Bimestral / Trimestral',
          'Mensal / Semanal',
          'Diario / Plano de Aula',
          'PEI',
          'Mensal',
          'Semanal',
          'Semanario'
        ) NOT NULL DEFAULT 'Mensal / Semanal'
      `)
    } catch (e) {}

    try {
      const [cols] = await connection.query("SHOW COLUMNS FROM planejamentos LIKE 'campos_especificos_json'")
      if (cols.length === 0) {
        await connection.query(`
          ALTER TABLE planejamentos 
          ADD COLUMN campos_especificos_json JSON NULL COMMENT 'Campos únicos e estrutura específica conforme o tipo de planejamento' AFTER classificacao_inclusao
        `)
      }
    } catch (e) {}

    const docSeedsPath = path.resolve(__dirname, '../../../../Documentos/database/seeds.sql')
    const legacySeedsPath = path.resolve(__dirname, '../../../database/seeds.sql')
    const seedsPath = fs.existsSync(docSeedsPath) ? docSeedsPath : legacySeedsPath
    const sql = fs.readFileSync(seedsPath, 'utf8')
    
    await connection.query(sql)
    console.log('✅ Banco de dados resetado com sucesso com os dados de demonstração (seeds)!')
    console.log('👤 Usuária padrão: kero.albuquerque@escola.com.br | Senha: prof26')
    console.log('🎒 Alunos com PEI: Lucas (TEA), Beatriz (Baixa Visão), Enzo (TDAH), Gabriel, Sophia')
  } catch (error) {
    console.error('❌ Erro ao resetar banco de dados:', error.message)
    process.exit(1)
  } finally {
    await connection.end()
  }
}

resetDatabase()
