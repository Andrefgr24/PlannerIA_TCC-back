import { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  console.error(`[ERROR] ${req.method} ${req.path}:`, err)

  // Erros de validação do Zod
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Erro de validação dos dados',
      details: err.errors.map(e => ({
        campo: e.path.join('.'),
        mensagem: e.message
      }))
    })
    return
  }

  // Erros de chave única duplicada no MySQL (ex: e-mail já cadastrado)
  if (err.code === 'ER_DUP_ENTRY') {
    res.status(409).json({
      error: 'Registro duplicado',
      message: 'Já existe um registro com os dados únicos fornecidos (ex: e-mail ou código).'
    })
    return
  }

  // Erros de chave estrangeira no MySQL
  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(400).json({
      error: 'Registro vinculado não encontrado',
      message: 'O ID de relacionamento informado (escola, turma, aluno ou usuário) não existe.'
    })
    return
  }

  // Erro genérico
  const status = err.status || 500
  res.status(status).json({
    error: err.name || 'InternalServerError',
    message: err.message || 'Ocorreu um erro interno no servidor.'
  })
}
