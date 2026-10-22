import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'
import fs from 'fs'
import path from 'path'

export interface CreateGedDTO {
  title: string
  category: string
  format?: string
  tag?: string
  studentId?: string | number | null
  guidelines?: string
}

function getInitials(name: string): string {
  if (!name) return 'ES'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export class GedService {
  async list(filters?: { category?: string; studentId?: string; search?: string }) {
    let query = `
      SELECT 
        g.id,
        g.codigo_externo,
        g.categoria AS category,
        g.titulo AS title,
        g.formato AS format,
        g.total_downloads AS downloads,
        g.tag_inclusao AS tag,
        g.url_arquivo,
        g.tamanho_bytes,
        g.diretrizes_aplicacao AS guidelines,
        DATE_FORMAT(g.created_at, '%Y-%m-%d') AS createdAt,
        e.id AS studentNumericId,
        e.codigo_externo AS studentId,
        e.nome_completo AS studentName,
        e.perfil_inclusivo AS studentProfile,
        t.nome AS studentClass
      FROM ged_recursos g
      LEFT JOIN estudantes e ON e.id = g.estudante_id
      LEFT JOIN turmas t ON t.id = e.turma_id
      WHERE 1=1
    `
    const params: any[] = []

    if (filters?.category && filters.category !== 'Todos') {
      query += ' AND g.categoria = ?'
      params.push(filters.category)
    }

    if (filters?.studentId) {
      query += ' AND (e.codigo_externo = ? OR e.id = ?)'
      params.push(filters.studentId, filters.studentId)
    }

    if (filters?.search) {
      query += ' AND (g.titulo LIKE ? OR g.tag_inclusao LIKE ? OR e.nome_completo LIKE ?)'
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`)
    }

    query += ' ORDER BY g.created_at DESC'

    const [rows] = await pool.query<RowDataPacket[]>(query, params)

    return rows.map(r => {
      const sizeMB = (r.tamanho_bytes / (1024 * 1024)).toFixed(1)
      const fileSize = r.tamanho_bytes > 1024 * 1024 ? `${sizeMB} MB` : `${Math.round(r.tamanho_bytes / 1024)} KB`

      return {
        id: r.codigo_externo || `ged-${r.id}`,
        numericId: r.id,
        title: r.title,
        category: r.category,
        format: r.format,
        downloads: r.downloads || 0,
        tag: r.tag,
        studentId: r.studentId || null,
        studentName: r.studentName || null,
        studentClass: r.studentClass || null,
        studentInitials: r.studentName ? getInitials(r.studentName) : null,
        studentProfile: r.studentProfile || null,
        fileSize,
        fileName: path.basename(r.url_arquivo),
        urlArquivo: r.url_arquivo,
        createdAt: r.createdAt,
        guidelines: r.guidelines || 'Documento catalogado na Central GED.'
      }
    })
  }

  async create(data: CreateGedDTO, file: Express.Multer.File | undefined, userId: number) {
    const {
      title,
      category,
      format = 'PDF Acessível',
      tag = 'DUA & Acessibilidade',
      studentId,
      guidelines
    } = data

    // Resolver escola do usuário
    const [escolaRows] = await pool.query<RowDataPacket[]>('SELECT id FROM escolas LIMIT 1')
    const escolaId = escolaRows.length > 0 ? escolaRows[0].id : 1

    // Resolver estudante se houver
    let estudanteDbId: number | null = null
    if (studentId) {
      const [eRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM estudantes WHERE id = ? OR codigo_externo = ? LIMIT 1',
        [studentId, studentId]
      )
      if (eRows.length > 0) estudanteDbId = eRows[0].id
    }

    const codigoExterno = 'ged-' + Date.now()
    const urlArquivo = file ? `/uploads/ged/${file.filename}` : '/ged/documento-geral.pdf'
    const tamanhoBytes = file ? file.size : 1024 * 1024

    const [result] = await pool.query<ResultSetHeader>(`
      INSERT INTO ged_recursos (
        codigo_externo, autor_id, escola_id, estudante_id, categoria, titulo,
        formato, tag_inclusao, url_arquivo, tamanho_bytes, total_downloads, diretrizes_aplicacao
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `, [
      codigoExterno,
      userId,
      escolaId,
      estudanteDbId,
      category,
      title.trim(),
      format,
      tag.trim(),
      urlArquivo,
      tamanhoBytes,
      guidelines || 'Material adaptado catalogado na Central GED.'
    ])

    const list = await this.list()
    return list.find(d => d.numericId === result.insertId)
  }

  async incrementDownloads(idOrCode: string | number) {
    await pool.query(
      'UPDATE ged_recursos SET total_downloads = total_downloads + 1 WHERE CAST(id AS CHAR) = ? OR codigo_externo = ?',
      [idOrCode, idOrCode]
    )
    return { success: true }
  }

  async delete(idOrCode: string | number) {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, url_arquivo FROM ged_recursos WHERE CAST(id AS CHAR) = ? OR codigo_externo = ?',
      [idOrCode, idOrCode]
    )

    if (rows.length > 0) {
      const filePath = path.join(process.cwd(), rows[0].url_arquivo)
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
      } catch (e) {}

      await pool.query('DELETE FROM ged_recursos WHERE id = ?', [rows[0].id])
    }

    return { success: true }
  }
}
