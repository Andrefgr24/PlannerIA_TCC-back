import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'
import { env } from '../../config/env'
import { logAuditoria } from '../../middlewares/audit.middleware'

export interface RegisterDTO {
  name: string
  email: string
  password: string
  areas?: string[]
}

export interface LoginDTO {
  email: string
  password: string
}

function getInitials(name: string): string {
  if (!name) return 'PR'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export class AuthService {
  async register(data: RegisterDTO, ip: string = '127.0.0.1') {
    const { name, email, password, areas = ['Ensino Fundamental I'] } = data
    const normalizedEmail = email.trim().toLowerCase()

    // 1. Verificar se e-mail já existe
    const [existing] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM usuarios WHERE email = ?',
      [normalizedEmail]
    )

    if (existing.length > 0) {
      const error: any = new Error('Este e-mail já está cadastrado no sistema.')
      error.status = 409
      throw error
    }

    // 2. Hash seguro da senha
    const salt = await bcrypt.genSalt(10)
    const senhaHash = await bcrypt.hash(password, salt)
    const userUuid = crypto.randomUUID()

    // 3. Obter ou criar escola padrão se não houver
    const [escolas] = await pool.query<RowDataPacket[]>('SELECT id FROM escolas LIMIT 1')
    const escolaId = escolas.length > 0 ? escolas[0].id : null

    // 4. Transação para criar usuário e suas áreas de atuação
    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      const [userResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO usuarios (uuid, escola_id, nome, email, senha_hash, cargo_principal, ativo)
         VALUES (?, ?, ?, ?, ?, 'Professora Regente', TRUE)`,
        [userUuid, escolaId, name.trim(), normalizedEmail, senhaHash]
      )

      const userId = userResult.insertId

      if (areas.length > 0) {
        const areaValues = areas.map(a => [userId, a.trim()])
        await connection.query(
          'INSERT INTO usuario_areas (usuario_id, area_nome) VALUES ?',
          [areaValues]
        )
      }

      await connection.commit()

      // Log de auditoria LGPD
      await logAuditoria(userId, 'CADASTRO_USUARIO', 'usuarios', userId, { email: normalizedEmail, areas }, ip)

      // 5. Gerar token JWT
      const token = jwt.sign(
        { id: userId, uuid: userUuid, email: normalizedEmail, nome: name.trim() },
        env.JWT_SECRET,
        { expiresIn: '7d' }
      )

      return {
        token,
        user: {
          id: userId,
          uuid: userUuid,
          name: name.trim(),
          email: normalizedEmail,
          areas,
          avatarInitials: getInitials(name.trim()),
          isLogged: true
        }
      }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async login(data: LoginDTO, ip: string = '127.0.0.1') {
    const { email, password } = data
    const normalizedEmail = email.trim().toLowerCase()

    // 1. Buscar usuário com hash da senha
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT id, uuid, nome, email, senha_hash, ativo FROM usuarios WHERE email = ?',
      [normalizedEmail]
    )

    if (users.length === 0) {
      const error: any = new Error('E-mail ou senha incorretos.')
      error.status = 401
      throw error
    }

    const user = users[0]

    if (!user.ativo) {
      const error: any = new Error('Esta conta de professor foi desativada.')
      error.status = 403
      throw error
    }

    // 2. Validar senha via hash criptográfico bcrypt
    const isPasswordValid = await bcrypt.compare(password, user.senha_hash)

    if (!isPasswordValid) {
      const error: any = new Error('E-mail ou senha incorretos.')
      error.status = 401
      throw error
    }

    // 3. Buscar áreas do docente
    const [areasRows] = await pool.query<RowDataPacket[]>(
      'SELECT area_nome FROM usuario_areas WHERE usuario_id = ?',
      [user.id]
    )
    const areas = areasRows.map(r => r.area_nome)

    // 4. Log de auditoria
    await logAuditoria(user.id, 'LOGIN_SUCESSO', 'usuarios', user.id, { email: normalizedEmail }, ip)

    // 5. Gerar token JWT
    const token = jwt.sign(
      { id: user.id, uuid: user.uuid, email: user.email, nome: user.nome },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    return {
      token,
      user: {
        id: user.id,
        uuid: user.uuid,
        name: user.nome,
        email: user.email,
        areas: areas.length > 0 ? areas : ['Ensino Fundamental'],
        avatarInitials: getInitials(user.nome),
        isLogged: true
      }
    }
  }

  async getProfile(userId: number) {
    const [users] = await pool.query<RowDataPacket[]>(
      'SELECT id, uuid, nome, email, cargo_principal, avatar_url FROM usuarios WHERE id = ?',
      [userId]
    )

    if (users.length === 0) {
      const error: any = new Error('Usuário não encontrado.')
      error.status = 404
      throw error
    }

    const user = users[0]
    const [areasRows] = await pool.query<RowDataPacket[]>(
      'SELECT area_nome FROM usuario_areas WHERE usuario_id = ?',
      [userId]
    )
    const areas = areasRows.map(r => r.area_nome)

    return {
      id: user.id,
      uuid: user.uuid,
      name: user.nome,
      email: user.email,
      cargo: user.cargo_principal,
      avatarUrl: user.avatar_url,
      areas: areas.length > 0 ? areas : ['Ensino Fundamental'],
      avatarInitials: getInitials(user.nome),
      isLogged: true
    }
  }
}
