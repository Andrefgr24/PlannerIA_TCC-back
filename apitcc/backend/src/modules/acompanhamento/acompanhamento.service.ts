import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'

export interface CreateAcompanhamentoDTO {
  turmaId?: string | number
  studentId?: string | number | null
  type: 'Intervencao em Sala' | 'Acompanhamento Especializado' | 'Observacao Comportamental' | 'Registro Coletivo'
  title: string
  content: string
  appliedAdaptations?: string[]
  status?: 'Meta Atingida' | 'Em Ajuste' | 'Progresso Notavel' | 'Em Observacao'
}

export class AcompanhamentoService {
  async listAll() {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        ar.id,
        ar.codigo_externo,
        DATE_FORMAT(ar.data_registro, '%d/%m/%Y') AS date,
        ar.tipo_registro AS type,
        ar.titulo AS title,
        ar.conteudo AS content,
        ar.status_evolucao AS status,
        u.nome AS author,
        e.codigo_externo AS studentId,
        e.nome_completo AS studentName
      FROM acompanhamento_registros ar
      JOIN usuarios u ON u.id = ar.autor_id
      LEFT JOIN estudantes e ON e.id = ar.estudante_id
      ORDER BY ar.data_registro DESC
    `)

    return rows.map(r => ({
      id: r.codigo_externo || `mon-${r.id}`,
      numericId: r.id,
      date: r.date,
      type: r.type,
      title: r.title,
      content: r.content,
      status: r.status,
      author: r.author,
      studentId: r.studentId,
      studentName: r.studentName || 'Coletivo da Turma'
    }))
  }

  async listByTurma(turmaIdOrCode: string | number) {
    const [turmaRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [turmaIdOrCode, turmaIdOrCode]
    )

    if (turmaRows.length === 0) return []
    const turmaId = turmaRows[0].id

    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        ar.id,
        ar.codigo_externo,
        DATE_FORMAT(ar.data_registro, '%d/%m/%Y') AS date,
        ar.tipo_registro AS type,
        ar.titulo AS title,
        ar.conteudo AS description,
        ar.status_evolucao AS status,
        u.nome AS authorName,
        e.codigo_externo AS studentId,
        e.nome_completo AS studentName
      FROM acompanhamento_registros ar
      JOIN usuarios u ON u.id = ar.autor_id
      LEFT JOIN estudantes e ON e.id = ar.estudante_id
      WHERE ar.turma_id = ?
      ORDER BY ar.data_registro DESC
    `, [turmaId])

    const events = await Promise.all(
      rows.map(async (r) => {
        const [adapRows] = await pool.query<RowDataPacket[]>(
          'SELECT descricao_adaptacao FROM acompanhamento_adaptacoes WHERE registro_id = ?',
          [r.id]
        )

        return {
          id: r.codigo_externo || `mon-${r.id}`,
          numericId: r.id,
          date: r.date,
          type: r.studentId ? 'individual' : 'coletivo',
          tag: r.type,
          title: r.title,
          description: r.description,
          status: r.status,
          author: r.authorName,
          studentId: r.studentId,
          studentName: r.studentName,
          appliedAdaptations: adapRows.map(a => a.descricao_adaptacao)
        }
      })
    )

    return events
  }

  async listByStudent(studentIdOrCode: string | number) {
    const [studentRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, codigo_externo, nome_completo FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [studentIdOrCode, studentIdOrCode]
    )

    if (studentRows.length === 0) return []
    const studentId = studentRows[0].id

    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        ar.id,
        ar.codigo_externo,
        DATE_FORMAT(ar.data_registro, '%Y-%m-%d') AS date,
        ar.tipo_registro AS type,
        ar.titulo AS title,
        ar.conteudo AS content,
        ar.status_evolucao AS status,
        u.nome AS author
      FROM acompanhamento_registros ar
      JOIN usuarios u ON u.id = ar.autor_id
      WHERE ar.estudante_id = ?
      ORDER BY ar.data_registro DESC
    `, [studentId])

    return rows.map(r => ({
      id: r.codigo_externo || `mon-${r.id}`,
      numericId: r.id,
      studentId: studentRows[0].codigo_externo,
      studentName: studentRows[0].nome_completo,
      date: r.date,
      author: r.author,
      type: r.type,
      title: r.title,
      content: r.content,
      status: r.status
    }))
  }

  async create(data: CreateAcompanhamentoDTO, userId: number) {
    const {
      turmaId = 1,
      studentId,
      type,
      title,
      content,
      appliedAdaptations = [],
      status = 'Em Observacao'
    } = data

    // Resolver estudante
    let estudanteDbId: number | null = null
    let studentTurmaId: number | null = null
    if (studentId) {
      const [eRows] = await pool.query<RowDataPacket[]>(
        'SELECT id, turma_id FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
        [studentId, studentId]
      )
      if (eRows.length > 0) {
        estudanteDbId = eRows[0].id
        studentTurmaId = eRows[0].turma_id
      }
    }

    // Resolver turma
    let turmaDbId: number | null = null
    if (turmaId) {
      const [tRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? OR nome LIKE ? LIMIT 1',
        [turmaId, turmaId, `%${turmaId}%`]
      )
      if (tRows.length > 0) turmaDbId = tRows[0].id
    }

    if (!turmaDbId && studentTurmaId) {
      turmaDbId = studentTurmaId
    }

    if (!turmaDbId) {
      const [firstT] = await pool.query<RowDataPacket[]>('SELECT id FROM turmas ORDER BY id ASC LIMIT 1')
      if (firstT.length > 0) turmaDbId = firstT[0].id
    }

    const codigoExterno = 'mon-' + Date.now()

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      const [regResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO acompanhamento_registros (
          codigo_externo, turma_id, estudante_id, autor_id, data_registro,
          tipo_registro, titulo, conteudo, status_evolucao
        ) VALUES (?, ?, ?, ?, CURDATE(), ?, ?, ?, ?)
      `, [codigoExterno, turmaDbId, estudanteDbId, userId, type, title.trim(), content.trim(), status])

      const regId = regResult.insertId

      if (appliedAdaptations.length > 0) {
        for (const ad of appliedAdaptations) {
          await connection.query(
            'INSERT INTO acompanhamento_adaptacoes (registro_id, descricao_adaptacao) VALUES (?, ?)',
            [regId, ad.trim()]
          )
        }
      }

      await connection.commit()

      return {
        id: codigoExterno,
        numericId: regId,
        title,
        type,
        status,
        date: new Date().toISOString().split('T')[0]
      }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }
}
