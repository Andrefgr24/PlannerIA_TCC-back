import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'
import mammoth from 'mammoth'
import fs from 'fs'
import { logAuditoria } from '../../middlewares/audit.middleware'

export interface CreateTurmaDTO {
  name: string
  shift: 'Matutino' | 'Vespertino' | 'Noturno' | 'Integral'
  networkType?: 'Pública' | 'Privada'
  grade?: string
  totalStudents?: number
  room?: string
  characteristics?: string
}

export class TurmasService {
  async listTurmas(userId?: number) {
    // Busca todas as turmas ativas com métricas consolidadas
    const [turmas] = await pool.query<RowDataPacket[]>(`
      SELECT 
        t.id,
        t.codigo_externo,
        t.nome AS name,
        t.turno AS shift,
        t.etapa_ensino AS grade,
        t.rede_ensino AS networkType,
        t.sala_ambiente AS room,
        t.capacidade_estudantes AS totalStudents,
        t.caracteristicas AS characteristics,
        COUNT(e.id) AS enrolledStudentsCount,
        COUNT(CASE WHEN e.possui_necessidades_especificas = 1 THEN 1 END) AS peiStudentsCount,
        COALESCE(
          (SELECT COUNT(p.id) FROM planejamentos p WHERE p.turma_id = t.id), 0
        ) AS plansCount
      FROM turmas t
      LEFT JOIN estudantes e ON e.turma_id = t.id AND e.status_matricula = 'Ativo'
      GROUP BY t.id
      ORDER BY t.nome ASC
    `)

    // Para cada turma, buscar os professores e categorias de PEI
    const enrichedTurmas = await Promise.all(
      turmas.map(async (cls) => {
        const [professores] = await pool.query<RowDataPacket[]>(`
          SELECT u.nome AS name, tp.funcao AS role
          FROM turma_professores tp
          JOIN usuarios u ON u.id = tp.usuario_id
          WHERE tp.turma_id = ?
        `, [cls.id])

        const [peiCategories] = await pool.query<RowDataPacket[]>(`
          SELECT DISTINCT e.perfil_inclusivo AS category
          FROM estudantes e
          WHERE e.turma_id = ? AND e.possui_necessidades_especificas = 1
        `, [cls.id])

        const enrolled = Number(cls.enrolledStudentsCount) || 0
        const peiCount = Number(cls.peiStudentsCount) || 0
        let classAdaptationRate = 0
        if (enrolled === 0) {
          classAdaptationRate = 0
        } else if (peiCount === 0) {
          classAdaptationRate = 100
        } else {
          const [peiDocs] = await pool.query<RowDataPacket[]>(`
            SELECT COUNT(DISTINCT e.id) as total
            FROM estudantes e
            JOIN peis p ON p.estudante_id = e.id
            WHERE e.turma_id = ? AND e.possui_necessidades_especificas = 1
          `, [cls.id])
          const withPeiDocs = Number(peiDocs[0]?.total) || 0
          classAdaptationRate = Math.round((withPeiDocs / peiCount) * 100)
        }

        return {
          id: cls.codigo_externo || `turma-${cls.id}`,
          numericId: cls.id,
          name: cls.name,
          shift: cls.shift,
          grade: cls.grade,
          networkType: cls.networkType || 'Pública',
          room: '',
          characteristics: cls.characteristics || '',
          capacity: Number(cls.totalStudents) || 30,
          totalStudents: enrolled,
          peiStudentsCount: peiCount,
          adaptationRate: classAdaptationRate,
          plansCount: Number(cls.plansCount) || 0,
          teachers: professores.map(p => ({
            name: p.name,
            role: p.role,
            initials: p.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
          })),
          peiCategoriesSummary: peiCategories.map(c => c.category)
        }
      })
    )

    return enrichedTurmas
  }

  async createTurma(data: CreateTurmaDTO, userId: number) {
    const {
      name,
      shift,
      networkType = 'Pública',
      grade = '1º ao 5º Ano (Fund. I)',
      totalStudents = 25,
      room = '',
      characteristics = ''
    } = data

    // Obter ID da escola
    const [escolas] = await pool.query<RowDataPacket[]>('SELECT id FROM escolas LIMIT 1')
    const escolaId = escolas.length > 0 ? escolas[0].id : 1

    const codigoExterno = 'turma-' + Date.now()

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      // 1. Inserir a turma
      const [turmaResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO turmas (
          codigo_externo, escola_id, nome, ano_letivo, etapa_ensino, rede_ensino, turno, sala_ambiente, capacidade_estudantes, caracteristicas
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        codigoExterno,
        escolaId,
        name.trim(),
        new Date().getFullYear(),
        grade,
        networkType,
        shift,
        '',
        totalStudents,
        characteristics.trim()
      ])

      const turmaId = turmaResult.insertId

      // 2. Vincular o professor logado à turma
      await connection.query(`
        INSERT INTO turma_professores (turma_id, usuario_id, funcao)
        VALUES (?, ?, 'Polivalente / Regente')
      `, [turmaId, userId])

      await connection.commit()

      return {
        id: codigoExterno,
        numericId: turmaId,
        name,
        shift,
        networkType,
        totalStudents,
        characteristics
      }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async updateTurma(idOrCode: string | number, data: Partial<CreateTurmaDTO>) {
    const { name, shift, networkType, grade, totalStudents, characteristics } = data

    const updates: string[] = []
    const params: any[] = []

    if (name !== undefined) {
      updates.push('nome = ?')
      params.push(name.trim())
    }
    if (shift !== undefined) {
      updates.push('turno = ?')
      params.push(shift)
    }
    if (networkType !== undefined) {
      updates.push('rede_ensino = ?')
      params.push(networkType)
    }
    if (grade !== undefined) {
      updates.push('etapa_ensino = ?')
      params.push(grade)
    }
    if (totalStudents !== undefined) {
      updates.push('capacidade_estudantes = ?')
      params.push(totalStudents)
    }
    if (characteristics !== undefined) {
      updates.push('caracteristicas = ?')
      params.push(characteristics.trim())
    }

    if (updates.length > 0) {
      params.push(String(idOrCode), String(idOrCode))
      await pool.query(
        `UPDATE turmas SET ${updates.join(', ')} WHERE CAST(id AS CHAR) = ? OR codigo_externo = ?`,
        params
      )
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [String(idOrCode), String(idOrCode)]
    )
    if (rows.length === 0) {
      const err: any = new Error('Turma não encontrada')
      err.status = 404
      throw err
    }

    const list = await this.listTurmas()
    return list.find(t => t.id === idOrCode || t.numericId === Number(idOrCode) || t.numericId === rows[0].id)
  }

  async importStudentsFromFile(turmaId: number, filePath: string, originalName: string) {
    let extractedText = ''

    // Se for DOCX, extrai com Mammoth
    if (originalName.toLowerCase().endsWith('.docx')) {
      const result = await mammoth.extractRawText({ path: filePath })
      extractedText = result.value
    } else {
      // Leitura de texto plano ou buffer
      extractedText = fs.readFileSync(filePath, 'utf-8')
    }

    // Limpar arquivo temporário
    try {
      fs.unlinkSync(filePath)
    } catch (e) {}

    // Processar nomes por linha
    const lines = extractedText
      .split(/\r?\n/)
      .map(l => l.trim().replace(/^\d+[\.\-\s]+/, '')) // remove numeração (ex: 1. João Silva -> João Silva)
      .filter(l => l.length > 3 && !l.toLowerCase().includes('lista de chamada'))

    if (lines.length === 0) {
      return { importedCount: 0, names: [] }
    }

    // Obter escola da turma
    const [turmaRows] = await pool.query<RowDataPacket[]>('SELECT escola_id FROM turmas WHERE id = ?', [turmaId])
    const escolaId = turmaRows.length > 0 ? turmaRows[0].escola_id : 1

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      for (let i = 0; i < lines.length; i++) {
        const studentName = lines[i]
        const code = `alu-${Date.now()}-${i}`
        await connection.query(`
          INSERT INTO estudantes (
            codigo_externo, turma_id, escola_id, nome_completo, data_nascimento, possui_necessidades_especificas, perfil_inclusivo
          ) VALUES (?, ?, ?, ?, '2015-01-01', FALSE, 'Desenvolvimento Típico')
        `, [code, turmaId, escolaId, studentName])
      }

      await connection.commit()

      return {
        importedCount: lines.length,
        names: lines
      }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async deleteTurma(idOrCode: string | number, userId: number, ip: string = '127.0.0.1') {
    let candidateId: number | null = null
    if (typeof idOrCode === 'string' && idOrCode.startsWith('turma-')) {
      const potentialNum = idOrCode.replace('turma-', '')
      if (/^\d+$/.test(potentialNum)) candidateId = Number(potentialNum)
    } else if (!isNaN(Number(idOrCode))) {
      candidateId = Number(idOrCode)
    }

    const [tRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, nome FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? OR id = ? LIMIT 1',
      [String(idOrCode), String(idOrCode), candidateId || 0]
    )

    if (tRows.length === 0) {
      const err: any = new Error('Turma não encontrada para exclusão.')
      err.status = 404
      throw err
    }

    const turmaId = tRows[0].id
    const turmaNome = tRows[0].nome

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      // 1. Obter IDs dos estudantes desta turma
      const [estudantesRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM estudantes WHERE turma_id = ?',
        [turmaId]
      )
      const estudanteIds = estudantesRows.map(e => e.id)

      if (estudanteIds.length > 0) {
        // Excluir metas dos estudantes
        await connection.query(
          `DELETE FROM pei_metas WHERE estudante_id IN (${estudanteIds.map(() => '?').join(',')})`,
          estudanteIds
        )

        // Excluir os estudantes (cascateia para peis, responsaveis vinculados, etc)
        await connection.query(
          `DELETE FROM estudantes WHERE id IN (${estudanteIds.map(() => '?').join(',')})`,
          estudanteIds
        )
      }

      // 2. Excluir planejamentos vinculados a esta turma
      await connection.query('DELETE FROM planejamentos WHERE turma_id = ?', [turmaId])

      // 3. Excluir registros complementares vinculados à turma
      await connection.query('DELETE FROM acompanhamento_registros WHERE turma_id = ?', [turmaId])
      await connection.query('DELETE FROM forum_topicos WHERE turma_id = ?', [turmaId])
      await connection.query('DELETE FROM turma_professores WHERE turma_id = ?', [turmaId])

      // 4. Excluir a turma
      await connection.query('DELETE FROM turmas WHERE id = ?', [turmaId])

      await connection.commit()
      await logAuditoria(userId, 'EXCLUSAO_TURMA', 'turmas', turmaId, { nome: turmaNome }, ip)

      return { success: true, message: `Turma "${turmaNome}" excluída com sucesso.` }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }
}
