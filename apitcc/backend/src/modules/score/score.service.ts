import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'

export class ScoreService {
  async listByStudent(studentIdOrCode: string | number) {
    // Resolver estudante
    const [estudanteRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, codigo_externo FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [studentIdOrCode, studentIdOrCode]
    )

    if (estudanteRows.length === 0) return []
    const estudanteId = estudanteRows[0].id

    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        id,
        titulo_procedimento AS title,
        categoria AS category,
        score,
        observacoes AS notes,
        DATE_FORMAT(updated_at, '%d/%m/%Y') AS updatedAt
      FROM adaptacao_avaliacoes
      WHERE estudante_id = ?
      ORDER BY updated_at DESC
    `, [estudanteId])

    return rows.map(r => ({
      id: `ad-${r.id}`,
      numericId: r.id,
      studentId: estudanteRows[0].codigo_externo,
      title: r.title,
      category: r.category,
      score: r.score,
      notes: r.notes || '',
      updatedAt: r.updatedAt
    }))
  }

  async create(studentIdOrCode: string | number, data: { title: string; category?: string; score?: number; notes?: string }, userId: number) {
    const [estudanteRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, codigo_externo FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [studentIdOrCode, studentIdOrCode]
    )

    if (estudanteRows.length === 0) {
      throw new Error('Estudante não encontrado')
    }

    const estudanteId = estudanteRows[0].id
    const { title, category = 'Procedimento Pedagógico', score = 5, notes = '' } = data

    const [result] = await pool.query<ResultSetHeader>(`
      INSERT INTO adaptacao_avaliacoes (estudante_id, autor_id, titulo_procedimento, categoria, score, observacoes)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [estudanteId, userId, title, category, score, notes])

    return {
      id: `ad-${result.insertId}`,
      numericId: result.insertId,
      studentId: estudanteRows[0].codigo_externo,
      title,
      category,
      score,
      notes,
      updatedAt: 'Agora'
    }
  }

  async update(id: number, data: { score?: number; notes?: string }) {
    const updates: string[] = []
    const values: any[] = []

    if (data.score !== undefined) {
      updates.push('score = ?')
      values.push(data.score)
    }

    if (data.notes !== undefined) {
      updates.push('observacoes = ?')
      values.push(data.notes)
    }

    if (updates.length > 0) {
      values.push(id)
      await pool.query(`UPDATE adaptacao_avaliacoes SET ${updates.join(', ')} WHERE id = ?`, values)
    }

    return { success: true }
  }
}
