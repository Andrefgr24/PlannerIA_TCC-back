import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'
import { logAuditoria } from '../../middlewares/audit.middleware'

export interface CreateStudentDTO {
  name: string
  birthDate?: string
  classId?: string | number | null
  guardian?: string
  allergies?: string
  isPei?: boolean
  peiCid?: string
  peiSkills?: string
  peiBarriers?: string
  peiAssistive?: string
  peiGoals?: string
}

function getInitials(name: string): string {
  if (!name) return 'ES'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export class EstudantesService {
  async listStudents(filters?: { turmaId?: string; hasPei?: boolean; search?: string }) {
    let query = `
      SELECT 
        e.id,
        e.codigo_externo,
        e.nome_completo AS name,
        e.data_nascimento AS birthDate,
        e.alergias_restricoes AS allergies,
        e.possui_necessidades_especificas AS hasSpecialNeeds,
        e.perfil_inclusivo AS inclusiveProfile,
        t.id AS turma_db_id,
        t.codigo_externo AS classId,
        t.nome AS className,
        p.id AS pei_id,
        p.status AS peiStatus,
        p.data_ultima_revisao AS lastReview,
        p.cid_codigo,
        p.cid_descricao
      FROM estudantes e
      LEFT JOIN turmas t ON t.id = e.turma_id
      LEFT JOIN peis p ON p.estudante_id = e.id AND p.ano_vigencia = 2026
      WHERE e.status_matricula = 'Ativo'
    `
    const params: any[] = []

    if (filters?.turmaId) {
      query += ' AND (t.codigo_externo = ? OR t.id = ?)'
      params.push(filters.turmaId, filters.turmaId)
    }

    if (filters?.hasPei !== undefined) {
      query += ' AND e.possui_necessidades_especificas = ?'
      params.push(filters.hasPei ? 1 : 0)
    }

    if (filters?.search) {
      query += ' AND (e.nome_completo LIKE ? OR e.perfil_inclusivo LIKE ?)'
      params.push(`%${filters.search}%`, `%${filters.search}%`)
    }

    query += ' ORDER BY e.nome_completo ASC'

    const [rows] = await pool.query<RowDataPacket[]>(query, params)

    // Enriquecer cada estudante com contatos de responsáveis e detalhes PEI
    const enriched = await Promise.all(
      rows.map(async (row) => {
        // Buscar responsável
        const [respRows] = await pool.query<RowDataPacket[]>(`
          SELECT r.nome_completo, r.grau_parentesco, r.telefone
          FROM estudante_responsaveis er
          JOIN responsaveis r ON r.id = er.responsavel_id
          WHERE er.estudante_id = ?
          LIMIT 1
        `, [row.id])

        const guardian = respRows.length > 0
          ? `${respRows[0].nome_completo} (${respRows[0].grau_parentesco}) - ${respRows[0].telefone}`
          : 'Responsável não informado'

        let peiDetails = null

        if (row.hasSpecialNeeds && row.pei_id) {
          // Barreiras
          const [barriersRows] = await pool.query<RowDataPacket[]>(
            'SELECT descricao FROM pei_barreiras WHERE pei_id = ?',
            [row.pei_id]
          )

          // Tecnologias Assistivas
          const [techRows] = await pool.query<RowDataPacket[]>(
            'SELECT nome_recurso FROM pei_tecnologias_assistivas WHERE pei_id = ?',
            [row.pei_id]
          )

          // Adaptações
          const [adapRows] = await pool.query<RowDataPacket[]>(
            'SELECT metodologia, avaliacao, acessibilidade_fisica, suporte_socioemocional FROM pei_adaptacoes WHERE pei_id = ?',
            [row.pei_id]
          )

          // Metas do PEI e do Estudante
          peiDetails = {
            cid: row.cid_codigo ? `${row.cid_codigo} (${row.cid_descricao || ''})` : 'Em Avaliação Diagnóstica',
            barriers: barriersRows.map(b => b.descricao),
            assistiveTech: techRows.map(t => t.nome_recurso),
            adaptations: adapRows.length > 0 ? {
              methodology: adapRows[0].metodologia,
              evaluation: adapRows[0].avaliacao,
              accessibility: adapRows[0].acessibilidade_fisica,
              socialEmotional: adapRows[0].suporte_socioemocional
            } : null,
            goals: [] as string[]
          }
        }

        // Buscar todas as metas do estudante (com ou sem PEI)
        const [metasRows] = await pool.query<RowDataPacket[]>(`
          SELECT id, descricao_meta, prazo_estimado, status_meta, tipo_desenvolvimento
          FROM pei_metas
          WHERE estudante_id = ? OR (pei_id IS NOT NULL AND pei_id = ?)
          ORDER BY id ASC
        `, [row.id, row.pei_id || 0])

        const goalsList = metasRows.map(m => ({
          id: m.id,
          description: m.descricao_meta,
          deadline: m.prazo_estimado || '1º Semestre',
          status: m.status_meta,
          type: m.tipo_desenvolvimento || (row.hasSpecialNeeds ? 'Desenvolvimento PEI' : 'Desenvolvimento Típico')
        }))

        if (peiDetails) {
          peiDetails.goals = goalsList.map(g => g.description)
        }

        const goalsCompleted = metasRows.filter(m => m.status_meta === 'Atingida').length
        const totalGoals = metasRows.length

        return {
          id: row.codigo_externo || `alu-${row.id}`,
          numericId: row.id,
          name: row.name,
          initials: getInitials(row.name),
          birthDate: row.birthDate ? String(row.birthDate).split('T')[0] : '2015-05-15',
          turmaDbId: row.turma_db_id,
          classId: row.classId || '',
          className: row.className || 'Sem turma',
          guardian,
          allergies: row.allergies || 'Sem alergias registradas',
          hasSpecialNeeds: Boolean(row.hasSpecialNeeds),
          inclusiveProfile: row.inclusiveProfile,
          peiStatus: row.peiStatus || (row.hasSpecialNeeds ? 'Atualizado' : 'Não Aplicável'),
          lastReview: row.lastReview ? String(row.lastReview).split('T')[0] : 'N/A',
          peiDetails,
          goals: goalsList,
          goalsCompleted,
          totalGoals: totalGoals > 0 ? totalGoals : 1
        }
      })
    )

    return enriched
  }

  async getStudentById(idOrCode: string | number) {
    const list = await this.listStudents()
    const student = list.find(s => s.id === idOrCode || s.numericId === Number(idOrCode))
    if (!student) {
      const err: any = new Error('Estudante não encontrado.')
      err.status = 404
      throw err
    }
    return student
  }

  async createStudent(data: CreateStudentDTO, userId: number, ip: string = '127.0.0.1') {
    const {
      name,
      birthDate = '2015-05-15',
      classId,
      guardian = 'Responsável Padrão - (11) 98765-4321',
      allergies = 'Sem observações',
      isPei = false,
      peiCid = '',
      peiSkills = '',
      peiBarriers = '',
      peiAssistive = '',
      peiGoals = ''
    } = data

    const effectiveClassId = classId || (data as any).turmaId
    const hasPeiFinal = Boolean(isPei || (data as any).hasSpecialNeeds || (data as any).peiDetails)
    const finalPeiCid = peiCid || (data as any).peiDetails?.cid || (data as any).inclusiveProfile || 'F84.0'
    const finalPeiBarriers = peiBarriers || (Array.isArray((data as any).peiDetails?.barriers) ? (data as any).peiDetails.barriers.join('; ') : '')
    const finalPeiAssistive = peiAssistive || (Array.isArray((data as any).peiDetails?.assistiveTech) ? (data as any).peiDetails.assistiveTech.join('; ') : '')
    const finalPeiSkills = peiSkills || (data as any).peiDetails?.methodology || ''

    // 1. Resolver turma_id
    let turmaDbId: number = 0
    if (effectiveClassId) {
      let candidateId: number | null = null
      if (typeof effectiveClassId === 'string' && effectiveClassId.startsWith('turma-')) {
        const potentialNum = effectiveClassId.replace('turma-', '')
        if (/^\d+$/.test(potentialNum)) candidateId = Number(potentialNum)
      } else if (!isNaN(Number(effectiveClassId))) {
        candidateId = Number(effectiveClassId)
      }

      const [tRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? OR id = ? OR nome LIKE ? LIMIT 1',
        [String(effectiveClassId), String(effectiveClassId), candidateId || 0, `%${effectiveClassId}%`]
      )
      if (tRows.length > 0) turmaDbId = tRows[0].id
    }

    if (!turmaDbId) {
      const [firstT] = await pool.query<RowDataPacket[]>('SELECT id FROM turmas ORDER BY id ASC LIMIT 1')
      if (firstT.length > 0) turmaDbId = firstT[0].id
    }

    // Obter escola
    const [escolaRows] = await pool.query<RowDataPacket[]>('SELECT id FROM escolas LIMIT 1')
    const escolaId = escolaRows.length > 0 ? escolaRows[0].id : 1

    const codigoExterno = 'alu-' + Date.now()
    const perfilInclusivo = hasPeiFinal ? (finalPeiCid?.trim() || (data as any).inclusiveProfile || 'PEI Cadastrado') : 'Desenvolvimento Típico'

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      // 2. Inserir Estudante
      const [studentResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO estudantes (
          codigo_externo, turma_id, escola_id, nome_completo, data_nascimento,
          alergias_restricoes, possui_necessidades_especificas, perfil_inclusivo, status_matricula
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Ativo')
      `, [
        codigoExterno,
        turmaDbId,
        escolaId,
        name.trim(),
        birthDate,
        allergies,
        hasPeiFinal ? 1 : 0,
        perfilInclusivo
      ])

      const estudanteId = studentResult.insertId

      // 3. Cadastrar Responsável
      let respNome = guardian
      let respParentesco = 'Responsável'
      let respTelefone = '(11) 99999-9999'

      const match = guardian.match(/^(.*?)(?:\s*\((.*?)\))?\s*(?:-\s*(.*))?$/)
      if (match) {
        respNome = match[1]?.trim() || guardian
        respParentesco = match[2]?.trim() || 'Responsável'
        respTelefone = match[3]?.trim() || '(11) 99999-9999'
      }

      const [respResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO responsaveis (nome_completo, grau_parentesco, telefone)
        VALUES (?, ?, ?)
      `, [respNome, respParentesco, respTelefone])

      await connection.query(`
        INSERT INTO estudante_responsaveis (estudante_id, responsavel_id, principal_contato)
        VALUES (?, ?, TRUE)
      `, [estudanteId, respResult.insertId])

      // 4. Se for protocolo PEI, inserir diretrizes completas
      if (hasPeiFinal) {
        const [peiResult] = await connection.query<ResultSetHeader>(`
          INSERT INTO peis (estudante_id, ano_vigencia, versao, status, data_ultima_revisao, cid_codigo, cid_descricao)
          VALUES (?, 2026, '1.0', 'Atualizado', CURDATE(), ?, ?)
        `, [estudanteId, finalPeiCid.split(' ')[0] || 'CID', finalPeiCid])

        const peiId = peiResult.insertId

        // Barreiras
        if (finalPeiBarriers.trim()) {
          const barriersList = finalPeiBarriers.split(/[\n,;]+/).map((b: string) => b.trim()).filter(Boolean)
          for (const b of barriersList) {
            await connection.query(
              'INSERT INTO pei_barreiras (pei_id, categoria, descricao) VALUES (?, ?, ?)',
              [peiId, 'Sensorial', b]
            )
          }
        }

        // Recursos Assistivos
        if (finalPeiAssistive.trim()) {
          const techList = finalPeiAssistive.split(/[\n,;]+/).map((t: string) => t.trim()).filter(Boolean)
          for (const t of techList) {
            await connection.query(
              'INSERT INTO pei_tecnologias_assistivas (pei_id, nome_recurso, descricao_uso) VALUES (?, ?, ?)',
              [peiId, t, 'Protocolo de adaptação em sala de aula']
            )
          }
        }

        // Matriz de Adaptações
        await connection.query(`
          INSERT INTO pei_adaptacoes (pei_id, metodologia, avaliacao, acessibilidade_fisica, suporte_socioemocional)
          VALUES (?, ?, ?, ?, ?)
        `, [
          peiId,
          finalPeiSkills ? `Potencialidades ativas: ${finalPeiSkills}` : 'Adaptação curricular DUA.',
          'Avaliação formativa com tempo estendido.',
          'Assento posicionado estrategicamente na sala.',
          'Espaço de regulação e suporte individualizado.'
        ])

        // Auditoria LGPD
        await logAuditoria(userId, 'CADASTRO_PEI_SENSIVEL', 'peis', peiId, { estudanteId, nome: name }, ip)
      }

      // 5. Inserir Metas de Aprendizagem (Tanto para com PEI quanto sem PEI)
      const peiIdFinal = hasPeiFinal ? (await pool.query<RowDataPacket[]>('SELECT id FROM peis WHERE estudante_id = ? ORDER BY id DESC LIMIT 1', [estudanteId]))[0]?.[0]?.id || null : null
      const devType = (data as any).goalType || (hasPeiFinal ? 'Desenvolvimento PEI' : 'Desenvolvimento Típico')
      const rawGoals = (data as any).goals || peiGoals || (data as any).goalsList || ''
      let goalsToInsert: Array<{ desc: string; deadline?: string; type?: string }> = []

      if (Array.isArray(rawGoals)) {
        goalsToInsert = rawGoals.map((g: any) => typeof g === 'string' ? { desc: g, type: devType } : { desc: g.description || g.desc, deadline: g.deadline, type: g.type || devType })
      } else if (typeof rawGoals === 'string' && rawGoals.trim()) {
        goalsToInsert = rawGoals.split(/[\n;]+/).map(g => g.trim()).filter(Boolean).map(g => ({ desc: g, type: devType }))
      }

      for (const g of goalsToInsert) {
        if (!g.desc) continue
        await connection.query(
          'INSERT INTO pei_metas (pei_id, estudante_id, descricao_meta, prazo_estimado, status_meta, tipo_desenvolvimento) VALUES (?, ?, ?, ?, ?, ?)',
          [peiIdFinal, estudanteId, g.desc, g.deadline || '1º Semestre', 'Em Progresso', g.type || devType]
        )
      }

      await connection.commit()

      return this.getStudentById(estudanteId)
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async updateStudent(idOrCode: string | number, data: any, userId: number, ip: string = '127.0.0.1') {
    // 1. Localizar estudante
    const [eRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, turma_id FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [idOrCode, idOrCode]
    )

    if (eRows.length === 0) {
      const err: any = new Error('Estudante não encontrado para atualização.')
      err.status = 404
      throw err
    }

    const estudanteId = eRows[0].id

    const {
      name,
      birthDate,
      classId,
      guardian,
      allergies,
      isPei,
      hasSpecialNeeds,
      inclusiveProfile,
      peiCid,
      peiSkills,
      peiBarriers,
      peiAssistive,
      peiGoals,
      goals
    } = data

    const hasPeiFinal = Boolean(isPei || hasSpecialNeeds || (data.peiDetails && Object.keys(data.peiDetails).length > 0))
    const finalPeiCid = peiCid || data.peiDetails?.cid || inclusiveProfile || 'F84.0'
    const finalPeiBarriers = peiBarriers || (Array.isArray(data.peiDetails?.barriers) ? data.peiDetails.barriers.join('; ') : '')
    const finalPeiAssistive = peiAssistive || (Array.isArray(data.peiDetails?.assistiveTech) ? data.peiDetails.assistiveTech.join('; ') : '')
    const finalPeiSkills = peiSkills || data.peiDetails?.adaptations?.methodology || ''

    // Resolver turma
    let turmaDbId = eRows[0].turma_id
    const effectiveClassId = classId || data.turmaId
    if (effectiveClassId) {
      let candidateId: number | null = null
      if (typeof effectiveClassId === 'string' && effectiveClassId.startsWith('turma-')) {
        const potentialNum = effectiveClassId.replace('turma-', '')
        if (/^\d+$/.test(potentialNum)) candidateId = Number(potentialNum)
      } else if (!isNaN(Number(effectiveClassId))) {
        candidateId = Number(effectiveClassId)
      }

      const [tRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? OR id = ? LIMIT 1',
        [String(effectiveClassId), String(effectiveClassId), candidateId || 0]
      )
      if (tRows.length > 0) turmaDbId = tRows[0].id
    }

    const perfilInclusivo = hasPeiFinal ? (finalPeiCid?.trim() || inclusiveProfile || 'PEI Cadastrado') : 'Desenvolvimento Típico'

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      // 2. Atualizar dados básicos do estudante
      await connection.query(`
        UPDATE estudantes
        SET 
          nome_completo = COALESCE(?, nome_completo),
          data_nascimento = COALESCE(?, data_nascimento),
          turma_id = ?,
          alergias_restricoes = COALESCE(?, alergias_restricoes),
          possui_necessidades_especificas = ?,
          perfil_inclusivo = ?
        WHERE id = ?
      `, [
        name ? name.trim() : null,
        birthDate || null,
        turmaDbId,
        allergies !== undefined ? allergies : null,
        hasPeiFinal ? 1 : 0,
        perfilInclusivo,
        estudanteId
      ])

      // 3. Atualizar Responsável
      if (guardian) {
        let respNome = guardian
        let respParentesco = 'Responsável'
        let respTelefone = '(11) 99999-9999'

        const match = guardian.match(/^(.*?)(?:\s*\((.*?)\))?\s*(?:-\s*(.*))?$/)
        if (match) {
          respNome = match[1]?.trim() || guardian
          respParentesco = match[2]?.trim() || 'Responsável'
          respTelefone = match[3]?.trim() || '(11) 99999-9999'
        }

        const [existingResp] = await connection.query<RowDataPacket[]>(`
          SELECT r.id FROM estudante_responsaveis er
          JOIN responsaveis r ON r.id = er.responsavel_id
          WHERE er.estudante_id = ? LIMIT 1
        `, [estudanteId])

        if (existingResp.length > 0) {
          await connection.query(`
            UPDATE responsaveis
            SET nome_completo = ?, grau_parentesco = ?, telefone = ?
            WHERE id = ?
          `, [respNome, respParentesco, respTelefone, existingResp[0].id])
        } else {
          const [respResult] = await connection.query<ResultSetHeader>(`
            INSERT INTO responsaveis (nome_completo, grau_parentesco, telefone)
            VALUES (?, ?, ?)
          `, [respNome, respParentesco, respTelefone])

          await connection.query(`
            INSERT INTO estudante_responsaveis (estudante_id, responsavel_id, principal_contato)
            VALUES (?, ?, TRUE)
          `, [estudanteId, respResult.insertId])
        }
      }

      // 4. Se tiver PEI
      let peiId: number | null = null
      if (hasPeiFinal) {
        const [existingPei] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM peis WHERE estudante_id = ? ORDER BY id DESC LIMIT 1',
          [estudanteId]
        )

        if (existingPei.length > 0) {
          peiId = existingPei[0].id
          await connection.query(`
            UPDATE peis
            SET data_ultima_revisao = CURDATE(), cid_codigo = ?, cid_descricao = ?
            WHERE id = ?
          `, [finalPeiCid.split(' ')[0] || 'CID', finalPeiCid, peiId])
        } else {
          const [peiResult] = await connection.query<ResultSetHeader>(`
            INSERT INTO peis (estudante_id, ano_vigencia, versao, status, data_ultima_revisao, cid_codigo, cid_descricao)
            VALUES (?, 2026, '1.0', 'Atualizado', CURDATE(), ?, ?)
          `, [estudanteId, finalPeiCid.split(' ')[0] || 'CID', finalPeiCid])
          peiId = peiResult.insertId
        }

        if (peiId) {
          // Atualizar barreiras se vierem
          if (finalPeiBarriers !== undefined) {
            await connection.query('DELETE FROM pei_barreiras WHERE pei_id = ?', [peiId])
            if (finalPeiBarriers.trim()) {
              const barriersList = finalPeiBarriers.split(/[\n,;]+/).map((b: string) => b.trim()).filter(Boolean)
              for (const b of barriersList) {
                await connection.query(
                  'INSERT INTO pei_barreiras (pei_id, categoria, descricao) VALUES (?, ?, ?)',
                  [peiId, 'Sensorial', b]
                )
              }
            }
          }

          // Atualizar assistivas se vierem
          if (finalPeiAssistive !== undefined) {
            await connection.query('DELETE FROM pei_tecnologias_assistivas WHERE pei_id = ?', [peiId])
            if (finalPeiAssistive.trim()) {
              const techList = finalPeiAssistive.split(/[\n,;]+/).map((t: string) => t.trim()).filter(Boolean)
              for (const t of techList) {
                await connection.query(
                  'INSERT INTO pei_tecnologias_assistivas (pei_id, nome_recurso, descricao_uso) VALUES (?, ?, ?)',
                  [peiId, t, 'Protocolo de adaptação em sala de aula']
                )
              }
            }
          }

          // Atualizar adaptações
          await connection.query(`
            INSERT INTO pei_adaptacoes (pei_id, metodologia, avaliacao, acessibilidade_fisica, suporte_socioemocional)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              metodologia = VALUES(metodologia),
              avaliacao = VALUES(avaliacao),
              acessibilidade_fisica = VALUES(acessibilidade_fisica),
              suporte_socioemocional = VALUES(suporte_socioemocional)
          `, [
            peiId,
            finalPeiSkills ? `Potencialidades ativas: ${finalPeiSkills}` : 'Adaptação curricular DUA.',
            'Avaliação formativa com tempo estendido.',
            'Assento posicionado estrategicamente na sala.',
            'Espaço de regulação e suporte individualizado.'
          ])
        }
      }

      // 5. Atualizar Metas se fornecidas
      const devType = data.goalType || (hasPeiFinal ? 'Desenvolvimento PEI' : 'Desenvolvimento Típico')
      const rawGoals = goals !== undefined ? goals : (peiGoals !== undefined ? peiGoals : data.goalsList)
      if (rawGoals !== undefined || data.hasGoals === false) {
        let goalsToInsert: Array<{ desc: string; deadline?: string; type?: string }> = []
        if (data.hasGoals !== false && rawGoals) {
          if (Array.isArray(rawGoals)) {
            goalsToInsert = rawGoals.map((g: any) => typeof g === 'string' ? { desc: g, type: devType } : { desc: g.description || g.desc, deadline: g.deadline, type: g.type || devType })
          } else if (typeof rawGoals === 'string' && rawGoals.trim()) {
            goalsToInsert = rawGoals.split(/[\n;]+/).map(g => g.trim()).filter(Boolean).map(g => ({ desc: g, type: devType }))
          }
        }

        // Substituir metas existentes se novas forem fornecidas ou se hasGoals foi desmarcado
        if (goalsToInsert.length > 0 || data.hasGoals === false) {
          await connection.query('DELETE FROM pei_metas WHERE estudante_id = ? OR (pei_id IS NOT NULL AND pei_id = ?)', [estudanteId, peiId || 0])
          for (const g of goalsToInsert) {
            if (!g.desc) continue
            await connection.query(
              'INSERT INTO pei_metas (pei_id, estudante_id, descricao_meta, prazo_estimado, status_meta, tipo_desenvolvimento) VALUES (?, ?, ?, ?, ?, ?)',
              [peiId, estudanteId, g.desc, g.deadline || '1º Semestre', 'Em Progresso', g.type || devType]
            )
          }
        }
      }

      await connection.commit()
      await logAuditoria(userId, 'ATUALIZACAO_ESTUDANTE', 'estudantes', estudanteId, { nome: name }, ip)

      return this.getStudentById(estudanteId)
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async deleteStudent(idOrCode: string | number, userId: number, ip: string = '127.0.0.1') {
    const [eRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, nome_completo FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [idOrCode, idOrCode]
    )

    if (eRows.length === 0) {
      const err: any = new Error('Estudante não encontrado para exclusão.')
      err.status = 404
      throw err
    }

    const estudanteId = eRows[0].id
    const studentName = eRows[0].nome_completo

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      // Limpar metas associadas diretamente ao estudante
      await connection.query('DELETE FROM pei_metas WHERE estudante_id = ?', [estudanteId])

      // Excluir estudante (o banco fará cascade em peis, responsaveis vinculados, etc)
      await connection.query('DELETE FROM estudantes WHERE id = ?', [estudanteId])

      await connection.commit()
      await logAuditoria(userId, 'EXCLUSAO_ESTUDANTE', 'estudantes', estudanteId, { nome: studentName }, ip)

      return { success: true, message: `Estudante "${studentName}" excluído com sucesso.` }
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async updateGoalStatus(goalId: number, status: 'Em Progresso' | 'Atingida' | 'Nao Iniciada' | 'Parcialmente Atingida') {
    const dataConclusao = status === 'Atingida' ? new Date().toISOString().split('T')[0] : null
    await pool.query(
      'UPDATE pei_metas SET status_meta = ?, data_conclusao = ? WHERE id = ?',
      [status, dataConclusao, goalId]
    )
    return { success: true, goalId, status }
  }

  async createGoal(studentIdOrCode: string | number, data: { description: string; deadline?: string; type?: string }) {
    const [eRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, possui_necessidades_especificas FROM estudantes WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? LIMIT 1',
      [studentIdOrCode, studentIdOrCode]
    )

    if (eRows.length === 0) {
      throw new Error('Estudante não encontrado.')
    }

    const estudanteId = eRows[0].id
    const hasSpecial = Boolean(eRows[0].possui_necessidades_especificas)

    // Buscar se tem PEI
    const [pRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM peis WHERE estudante_id = ? ORDER BY id DESC LIMIT 1',
      [estudanteId]
    )
    const peiId = pRows.length > 0 ? pRows[0].id : null

    const tipoDev = data.type || (hasSpecial ? 'Desenvolvimento PEI' : 'Desenvolvimento Típico')

    const [res] = await pool.query<ResultSetHeader>(
      'INSERT INTO pei_metas (pei_id, estudante_id, descricao_meta, prazo_estimado, status_meta, tipo_desenvolvimento) VALUES (?, ?, ?, ?, ?, ?)',
      [peiId, estudanteId, data.description.trim(), data.deadline || '1º Semestre', 'Em Progresso', tipoDev]
    )

    return {
      id: res.insertId,
      description: data.description.trim(),
      deadline: data.deadline || '1º Semestre',
      status: 'Em Progresso',
      type: tipoDev
    }
  }
}
