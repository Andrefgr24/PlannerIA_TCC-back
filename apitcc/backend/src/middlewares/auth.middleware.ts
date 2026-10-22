import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env'

export interface AuthenticatedUser {
  id: number
  uuid: string
  email: string
  nome: string
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser
}

export function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization

  if (!authHeader) {
    res.status(401).json({
      error: 'Não autorizado',
      message: 'Token de autenticação não fornecido no cabeçalho Authorization.'
    })
    return
  }

  const parts = authHeader.split(' ')
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    res.status(401).json({
      error: 'Token inválido',
      message: 'Formato do token deve ser: Bearer <token>'
    })
    return
  }

  const token = parts[1]

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthenticatedUser
    req.user = decoded
    next()
  } catch (err) {
    res.status(401).json({
      error: 'Sessão expirada ou inválida',
      message: 'O token fornecido expirou ou é inválido. Por favor, realize login novamente.'
    })
  }
}
