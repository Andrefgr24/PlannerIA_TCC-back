import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

dotenv.config()

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'bussola_db',
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: 'utf8mb4'
})

export async function testDatabaseConnection(): Promise<boolean> {
  try {
    const connection = await pool.getConnection()
    console.log('✅ Conexão com o banco de dados MySQL (bussola_db) estabelecida com sucesso!')
    connection.release()
    return true
  } catch (error: any) {
    console.error('❌ Falha ao conectar ao banco de dados MySQL:', error.message)
    return false
  }
}
