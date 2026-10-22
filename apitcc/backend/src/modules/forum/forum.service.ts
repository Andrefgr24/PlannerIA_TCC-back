import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'

function getInitials(name: string): string {
  if (!name) return 'PR'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export class ForumService {
  async listThreads(turmaId?: string | number) {
    let query = `
      SELECT 
        ft.id,
        ft.codigo_externo,
        ft.titulo AS title,
        ft.contexto_estudante_label AS studentContext,
        ft.estudante_id AS studentId,
        COALESCE(e.nome_social, e.nome_completo) AS studentName,
        DATE_FORMAT(ft.created_at, '%d/%m às %H:%i') AS date,
        u.nome AS author,
        ft.status
      FROM forum_topicos ft
      JOIN usuarios u ON u.id = ft.autor_id
      LEFT JOIN estudantes e ON e.id = ft.estudante_id
      ORDER BY ft.created_at DESC
    `

    const [rows] = await pool.query<RowDataPacket[]>(query)

    const threads = await Promise.all(
      rows.map(async (t) => {
        // Tags
        const [tagRows] = await pool.query<RowDataPacket[]>(
          'SELECT tag FROM forum_topico_tags WHERE topico_id = ?',
          [t.id]
        )

        // Mensagens
        const [msgRows] = await pool.query<RowDataPacket[]>(`
          SELECT 
            fm.id,
            u.nome AS sender,
            fm.papel_autor AS role,
            DATE_FORMAT(fm.created_at, '%H:%i') AS time,
            fm.mensagem AS text
          FROM forum_mensagens fm
          JOIN usuarios u ON u.id = fm.autor_id
          WHERE fm.topico_id = ?
          ORDER BY fm.created_at ASC
        `, [t.id])

        return {
          id: t.codigo_externo || `thread-${t.id}`,
          numericId: t.id,
          title: t.title,
          studentContext: t.studentContext || (t.studentName ? `Estudante: ${t.studentName}` : 'Discussão Geral'),
          studentId: t.studentId || null,
          studentName: t.studentName || null,
          author: t.author,
          date: t.date,
          status: t.status,
          tags: tagRows.map(tg => tg.tag),
          messages: msgRows.map(m => ({
            id: `msg-${m.id}`,
            sender: m.sender,
            role: m.role,
            initials: getInitials(m.sender),
            time: m.time,
            text: m.text
          }))
        }
      })
    )

    return threads
  }

  async createThread(data: { title?: string; titulo?: string; studentContext?: string; studentId?: number | string; estudanteId?: number | string; turmaId?: number; tags?: string[]; initialMessage?: string; conteudo?: string; message?: string }, userId: number) {
    const finalTitle = (data.title || data.titulo || 'Novo Tópico').trim()
    let studentContext = data.studentContext ? data.studentContext.trim() : ''
    let turmaDbId = data.turmaId
    let studentDbId = data.studentId || data.estudanteId || null

    if (studentDbId) {
      const [sCheck] = await pool.query<RowDataPacket[]>('SELECT id, COALESCE(nome_social, nome_completo) AS nome, turma_id FROM estudantes WHERE id = ? LIMIT 1', [studentDbId])
      if (sCheck.length > 0) {
        studentDbId = sCheck[0].id
        if (!turmaDbId && sCheck[0].turma_id) {
          turmaDbId = sCheck[0].turma_id
        }
        if (!studentContext) {
          studentContext = `Estudante: ${sCheck[0].nome}`
        }
      } else {
        studentDbId = null
      }
    }

    if (!studentContext) {
      studentContext = 'Discussão Geral'
    }

    if (turmaDbId) {
      const [tCheck] = await pool.query<RowDataPacket[]>('SELECT id FROM turmas WHERE id = ? LIMIT 1', [turmaDbId])
      if (tCheck.length === 0) turmaDbId = undefined
    }
    if (!turmaDbId) {
      const [anyTurma] = await pool.query<RowDataPacket[]>('SELECT id FROM turmas ORDER BY id ASC LIMIT 1')
      turmaDbId = anyTurma.length > 0 ? anyTurma[0].id : 1
    }

    const rawTags = data.tags || ['Fórum']
    const finalTags = Array.isArray(rawTags) ? rawTags : [String(rawTags)]
    const finalMessage = (data.initialMessage || data.conteudo || data.message || 'Discussão iniciada no fórum.').trim()
    const codigoExterno = 'thread-' + Date.now()

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      const [topicoResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO forum_topicos (codigo_externo, turma_id, estudante_id, autor_id, titulo, contexto_estudante_label, status)
        VALUES (?, ?, ?, ?, ?, ?, 'Aberto')
      `, [codigoExterno, turmaDbId, studentDbId, userId, finalTitle, studentContext])

      const topicoId = topicoResult.insertId

      for (const tag of finalTags) {
        await connection.query('INSERT INTO forum_topico_tags (topico_id, tag) VALUES (?, ?)', [topicoId, String(tag).trim()])
      }

      await connection.query(`
        INSERT INTO forum_mensagens (topico_id, autor_id, papel_autor, mensagem)
        VALUES (?, ?, 'Professora Regente', ?)
      `, [topicoId, userId, finalMessage])

      await connection.commit()

      const list = await this.listThreads()
      return list.find(t => t.numericId === topicoId)
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async replyThread(threadIdOrCode: string | number, message: string, role: string = 'Professora Regente', userId: number) {
    const [tRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM forum_topicos WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [threadIdOrCode, threadIdOrCode]
    )

    if (tRows.length === 0) {
      throw new Error('Tópico não encontrado')
    }

    const topicoId = tRows[0].id

    const [result] = await pool.query<ResultSetHeader>(`
      INSERT INTO forum_mensagens (topico_id, autor_id, papel_autor, mensagem)
      VALUES (?, ?, ?, ?)
    `, [topicoId, userId, role, message.trim()])

    const [userRows] = await pool.query<RowDataPacket[]>('SELECT nome FROM usuarios WHERE id = ?', [userId])
    const sender = userRows.length > 0 ? userRows[0].nome : 'Docente'

    return {
      id: `msg-${result.insertId}`,
      sender,
      role,
      initials: getInitials(sender),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: message.trim()
    }
  }
}
