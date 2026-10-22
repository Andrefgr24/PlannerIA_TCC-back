import dotenv from 'dotenv'

dotenv.config()

export const env = {
  PORT: Number(process.env.PORT) || 3000,
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: Number(process.env.DB_PORT) || 3306,
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  DB_NAME: process.env.DB_NAME || 'bussola_db',
  JWT_SECRET: process.env.JWT_SECRET || 'bussola_secret_key_tcc_2026_super_segura',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || 'AQ.Ab8RN6I6YDvRhS6LYjh_g2WjNo8iqnUD1MnSSth7YIG18vlFYA',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-flash-latest',
  UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  MAX_FILE_SIZE_MB: Number(process.env.MAX_FILE_SIZE_MB) || 15
}
