import { RowDataPacket, ResultSetHeader } from 'mysql2'
import { pool } from '../../config/database'

export type PlanningCycleType =
  | 'Anual'
  | 'Bimestral / Trimestral'
  | 'Mensal / Semanal'
  | 'Diario / Plano de Aula'
  | 'PEI'
  | 'Mensal'
  | 'Semanal'
  | 'Semanario'

export interface CreatePlanDTO {
  title: string
  subject: string
  period?: string
  classTarget?: string
  classId?: string | number
  bncc?: string
  descriptionBncc?: string
  totalDurationMinutes?: number
  inclusionRating?: string
  type?: PlanningCycleType
  customFields?: Record<string, any>
  moment1?: string
  moment2?: string
  moment3?: string
  moments?: Array<{
    title: string
    duration: string
    type: string
    badgeColor?: string
    description: string
    activities?: Array<{ name: string; completed?: boolean }>
    exercises?: Array<{ name: string; type?: string }>
    agendaRequests?: Array<{ type: string; title: string }>
  }>
}

let schemaChecked = false

export class PlanejamentosService {
  private async ensureSchemaUpdated() {
    if (schemaChecked) return
    try {
      await pool.query(`
        ALTER TABLE planejamentos 
        MODIFY COLUMN tipo_ciclo ENUM(
          'Anual',
          'Bimestral / Trimestral',
          'Mensal / Semanal',
          'Diario / Plano de Aula',
          'PEI',
          'Mensal',
          'Semanal',
          'Semanario'
        ) NOT NULL DEFAULT 'Mensal / Semanal'
      `)
    } catch (e) {
      // Ignorar se já estiver atualizado
    }

    try {
      const [cols] = await pool.query<RowDataPacket[]>(`
        SHOW COLUMNS FROM planejamentos LIKE 'campos_especificos_json'
      `)
      if (cols.length === 0) {
        await pool.query(`
          ALTER TABLE planejamentos 
          ADD COLUMN campos_especificos_json JSON NULL COMMENT 'Campos únicos e estrutura específica conforme o tipo de planejamento' AFTER classificacao_inclusao
        `)
      }
    } catch (e) {
      // Ignorar caso já exista
    }

    schemaChecked = true
  }

  private parseCustomFields(raw: any): Record<string, any> {
    if (!raw) return {}
    if (typeof raw === 'object') return raw
    try {
      return JSON.parse(raw)
    } catch {
      return {}
    }
  }

  async list(cycleType?: string) {
    await this.ensureSchemaUpdated()

    let query = `
      SELECT 
        p.id,
        p.codigo_externo,
        p.titulo AS title,
        p.componente_curricular AS subject,
        p.periodo_letivo AS period,
        p.tipo_ciclo AS type,
        p.codigo_bncc AS bncc,
        p.descricao_bncc AS descriptionBncc,
        p.duracao_total_minutos AS totalDurationMinutes,
        p.status,
        p.classificacao_inclusao AS inclusionRating,
        p.campos_especificos_json AS customFields,
        t.nome AS className,
        t.codigo_externo AS classTarget
      FROM planejamentos p
      LEFT JOIN turmas t ON t.id = p.turma_id
    `
    const params: any[] = []

    if (cycleType) {
      query += ' WHERE p.tipo_ciclo = ?'
      params.push(cycleType)
    }

    query += ' ORDER BY p.created_at DESC'

    const [rows] = await pool.query<RowDataPacket[]>(query, params)

    return rows.map(r => {
      const parsedCf = this.parseCustomFields(r.customFields)
      const fallbackTarget = parsedCf?._classTarget || 'Vincular turma posteriormente no estúdio'
      return {
        id: r.codigo_externo || `plan-${r.id}`,
        numericId: r.id,
        title: r.title,
        subject: r.subject,
        period: r.period,
        type: r.type,
        classTarget: r.classTarget || r.className || fallbackTarget,
        className: r.className || fallbackTarget,
        bncc: r.bncc || 'Geral',
        descriptionBncc: r.descriptionBncc || '',
        totalDurationMinutes: r.totalDurationMinutes || 90,
        status: r.status,
        inclusionRating: r.inclusionRating,
        customFields: parsedCf
      }
    })
  }

  async getById(idOrCode: string | number) {
    await this.ensureSchemaUpdated()

    const [planRows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        p.*,
        t.nome AS className,
        t.codigo_externo AS classTarget
      FROM planejamentos p
      LEFT JOIN turmas t ON t.id = p.turma_id
      WHERE CAST(p.id AS CHAR) = ? OR p.codigo_externo = ?
      LIMIT 1
    `, [idOrCode, idOrCode])

    if (planRows.length === 0) {
      const err: any = new Error('Planejamento não encontrado')
      err.status = 404
      throw err
    }

    const plan = planRows[0]

    // Buscar momentos DUA
    const [momentsRows] = await pool.query<RowDataPacket[]>(`
      SELECT * FROM planejamento_momentos 
      WHERE planejamento_id = ? 
      ORDER BY ordem_sequencia ASC
    `, [plan.id])

    const moments = await Promise.all(
      momentsRows.map(async (m) => {
        const [atividades] = await pool.query<RowDataPacket[]>(
          'SELECT descricao AS name, concluida AS completed FROM momento_atividades WHERE momento_id = ? ORDER BY ordem ASC',
          [m.id]
        )

        const [exercicios] = await pool.query<RowDataPacket[]>(
          'SELECT titulo AS name, versao_tipo AS type FROM momento_exercicios WHERE momento_id = ? ORDER BY ordem ASC',
          [m.id]
        )

        const [pedidos] = await pool.query<RowDataPacket[]>(
          'SELECT tipo_solicitacao AS type, descricao AS title, status_atendimento AS status FROM momento_pedidos_agenda WHERE momento_id = ?',
          [m.id]
        )

        return {
          id: `mom-${m.id}`,
          title: m.titulo,
          duration: `${m.duracao_minutos} min`,
          type: m.tipo_momento,
          badgeColor: m.badge_color || 'bg-brand-100 text-brand-800 border-brand-200',
          description: m.descricao,
          activities: atividades.map(a => ({ name: a.name, completed: Boolean(a.completed) })),
          exercises: exercicios.map(e => ({ name: e.name, type: e.type })),
          agendaRequests: pedidos.map(p => ({ type: p.type, title: p.title, status: p.status }))
        }
      })
    )

    const parsedCustomFields = this.parseCustomFields(plan.campos_especificos_json)
    const fallbackTarget = parsedCustomFields?._classTarget || 'Vincular turma posteriormente no estúdio'

    return {
      id: plan.codigo_externo,
      numericId: plan.id,
      title: plan.titulo,
      subject: plan.componente_curricular,
      period: plan.periodo_letivo,
      type: plan.tipo_ciclo,
      bncc: plan.codigo_bncc || 'Geral',
      axisBncc: `${plan.codigo_bncc || 'Geral'}${plan.descricao_bncc ? ' - ' + plan.descricao_bncc : ''}`,
      className: plan.className || fallbackTarget,
      classTarget: plan.classTarget || plan.className || fallbackTarget,
      status: plan.status,
      inclusionRating: plan.classificacao_inclusao,
      totalDuration: `${plan.duracao_total_minutos} minutos`,
      totalDurationMinutes: plan.duracao_total_minutos,
      customFields: parsedCustomFields,
      moments
    }
  }

  private buildMomentsForType(
    type: string,
    cf: Record<string, any>,
    moment1?: string,
    moment2?: string,
    moment3?: string
  ) {
    const normalized = (type || '').toLowerCase()

    if (normalized === 'anual') {
      return [
        {
          title: '1. Objetivos Gerais & Alinhamento Macro (BNCC / PPP)',
          type: 'Introducao',
          dur: 800,
          badge: 'bg-brand-100 text-brand-800 border-brand-200',
          desc: cf.objetivosGerais || moment1 || 'Metas gerais da disciplina para o ano letivo alinhadas à BNCC e ao PPP da escola.',
          activities: cf.identificacao ? [{ name: `Identificação: ${cf.identificacao}`, completed: true }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '2. Conteúdos por Eixos Temáticos & Metodologia Geral',
          type: 'Atividade Pratica',
          dur: 800,
          badge: 'bg-amber-100 text-amber-800 border-amber-200',
          desc: [cf.conteudosEixos, cf.metodologiaGeral].filter(Boolean).join(' | Metodologia: ') || moment2 || 'Distribuição dos grandes blocos de conteúdo pelos meses com margem de flexibilidade.',
          activities: cf.conteudosEixos ? [{ name: `Eixos Temáticos: ${cf.conteudosEixos.slice(0, 200)}`, completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '3. Sistema Geral de Avaliação & Referências Bibliográficas',
          type: 'Fechamento',
          dur: 800,
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          desc: [cf.sistemaAvaliacao, cf.referenciasBibliograficas].filter(Boolean).join(' | Referências: ') || moment3 || 'Avaliação diagnóstica, formativa e somativa ao longo do ano.',
          activities: [],
          exercises: cf.sistemaAvaliacao ? [{ name: cf.sistemaAvaliacao.slice(0, 200), type: 'Avaliação Anual' }] : [],
          agenda: []
        }
      ]
    }

    if (normalized.includes('bimestral') || normalized.includes('trimestral')) {
      return [
        {
          title: '1. Objetivos Específicos & Detalhamento de Conteúdos do Ciclo',
          type: 'Introducao',
          dur: 200,
          badge: 'bg-amber-100 text-amber-800 border-amber-200',
          desc: [cf.objetivosEspecificos, cf.detalhamentoConteudos].filter(Boolean).join(' | Conteúdos: ') || moment1 || 'Recorte tático das habilidades do Plano Anual previstas para o período.',
          activities: cf.detalhamentoConteudos ? [{ name: cf.detalhamentoConteudos.slice(0, 220), completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '2. Cronograma Semanal de Aulas & Estratégias Metodológicas',
          type: 'Atividade Pratica',
          dur: 200,
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          desc: [cf.cronogramaSemanas, cf.estrategiasMetodologicas].filter(Boolean).join(' | Estratégias: ') || moment2 || 'Distribuição dos conteúdos pelas semanas úteis do bimestre/trimestre.',
          activities: cf.cronogramaSemanas ? [{ name: cf.cronogramaSemanas.slice(0, 220), completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '3. Instrumentos, Datas & Critérios de Avaliação (Pesos)',
          type: 'Exercicio / Fixacao',
          dur: 200,
          badge: 'bg-blue-100 text-blue-800 border-blue-200',
          desc: [cf.instrumentosAvaliacao, cf.criteriosPesosAvaliacao].filter(Boolean).join(' | Critérios e Pesos: ') || moment3 || 'Provas, seminários, trabalhos, relatórios e critérios de peso.',
          activities: [],
          exercises: cf.instrumentosAvaliacao ? [{ name: cf.instrumentosAvaliacao.slice(0, 220), type: 'Avaliação do Ciclo' }] : [],
          agenda: []
        }
      ]
    }

    if (normalized.includes('diario') || normalized.includes('plano de aula') || normalized === 'semanario') {
      return [
        {
          title: '1. Engajamento Inicial (Introdução da Aula)',
          type: 'Acolhida',
          dur: 10,
          badge: 'bg-amber-100 text-amber-800 border-amber-200',
          desc: cf.passoIntroducao || cf.objetivoAprendizagem || moment1 || 'Momento inicial para chamar a atenção, ativar conhecimentos prévios e apresentar o objetivo da aula.',
          activities: cf.objetivoAprendizagem ? [{ name: `Objetivo: ${cf.objetivoAprendizagem.slice(0, 220)}`, completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '2. Desenvolvimento (Explicação & Prática)',
          type: 'Atividade Pratica',
          dur: 30,
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          desc: cf.passoDesenvolvimento || moment2 || 'Mediação conceitual e atividade prática com recursos didáticos multimodais.',
          activities: cf.recursosDidaticos ? [{ name: `Recursos Didáticos: ${cf.recursosDidaticos.slice(0, 220)}`, completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '3. Fechamento (Sistematização & Avaliação Rápida)',
          type: 'Fechamento',
          dur: 10,
          badge: 'bg-purple-100 text-purple-800 border-purple-200',
          desc: [cf.passoConclusao, cf.avaliacaoRapidaAula].filter(Boolean).join(' | Checagem Rápida: ') || moment3 || 'Sistematização final e checagem rápida do entendimento dos alunos.',
          activities: [],
          exercises: cf.avaliacaoRapidaAula ? [{ name: cf.avaliacaoRapidaAula.slice(0, 220), type: 'Checagem Rápida' }] : [],
          agenda: []
        }
      ]
    }

    if (normalized === 'pei') {
      return [
        {
          title: '1. Avaliação Diagnóstica (Linha de Base) & Histórico Colaborativo',
          type: 'Acolhida',
          dur: 30,
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          desc: [cf.dadosHistoricoAluno, cf.avaliacaoLinhaBase].filter(Boolean).join(' | Linha de Base: ') || moment1 || 'Mapeamento colaborativo (Regente, AEE, Coordenação, Família e Saúde) das habilidades atuais e barreiras.',
          activities: cf.equipeColaborativa ? [{ name: `Equipe Colaborativa: ${cf.equipeColaborativa.slice(0, 200)}`, completed: true }] : [],
          exercises: [],
          agenda: cf.cronogramaRevisaoPei ? [{ type: 'AEE' as const, title: `Revisão PEI: ${cf.cronogramaRevisaoPei.slice(0, 200)}` }] : []
        },
        {
          title: '2. Objetivos Individuais, Metodologias Adaptadas & Tecnologia Assistiva',
          type: 'Atividade Pratica',
          dur: 40,
          badge: 'bg-brand-100 text-brand-800 border-brand-200',
          desc: [cf.objetivosIndividuaisPorte, cf.metodologiasAdaptadas, cf.tecnologiaAssistiva].filter(Boolean).join(' | ') || moment2 || 'Metas de curto, médio e longo prazo, adaptações de pequeno/grande porte e recursos assistivos.',
          activities: cf.tecnologiaAssistiva ? [{ name: `Tecnologia Assistiva: ${cf.tecnologiaAssistiva.slice(0, 200)}`, completed: false }] : [],
          exercises: [],
          agenda: []
        },
        {
          title: '3. Critérios Específicos de Avaliação & Cronograma de Revisão',
          type: 'Fechamento',
          dur: 20,
          badge: 'bg-purple-100 text-purple-800 border-purple-200',
          desc: [cf.criteriosAvaliacaoPei, cf.cronogramaRevisaoPei].filter(Boolean).join(' | Revisão: ') || moment3 || 'Avaliação pautada no próprio progresso do estudante em relação às metas do PEI.',
          activities: [],
          exercises: cf.criteriosAvaliacaoPei ? [{ name: cf.criteriosAvaliacaoPei.slice(0, 220), type: 'Avaliação PEI Individualizada' }] : [],
          agenda: []
        }
      ]
    }

    // Default: Mensal / Semanal (A Rotina e a Operação)
    return [
      {
        title: '1. Revisão / Ajuste de Ritmo & Divisão Semanal de Conteúdos',
        type: 'Acolhida',
        dur: 25,
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        desc: [cf.revisaoAjusteRitmo, cf.divisaoSemanalConteudos].filter(Boolean).join(' | Cronograma da Semana: ') || moment1 || 'Quebra do plano bimestral em blocos de aulas por dia da semana, ajustando o ritmo conforme o aprendizado real da turma.',
        activities: cf.divisaoSemanalConteudos ? [{ name: cf.divisaoSemanalConteudos.slice(0, 220), completed: false }] : [],
        exercises: [],
        agenda: []
      },
      {
        title: '2. Materiais de Apoio, Livros Didáticos & Páginas Trabalhadas',
        type: 'Introducao',
        dur: 35,
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        desc: cf.materiaisLivrosPaginas || moment2 || 'Páginas de livros didáticos, apostilas e textos de apoio utilizados na semana.',
        activities: cf.materiaisLivrosPaginas ? [{ name: `Materiais e Páginas: ${cf.materiaisLivrosPaginas.slice(0, 200)}`, completed: false }] : [],
        exercises: [],
        agenda: []
      },
      {
        title: '3. Tarefas Extraclasse & Previsão de Recursos Físicos / Espaços',
        type: 'Atividade Pratica',
        dur: 30,
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        desc: [cf.tarefasExtraclasse, cf.previsaoRecursosFisicos].filter(Boolean).join(' | Recursos Físicos: ') || moment3 || 'Atividades para casa e previsão de reservas (laboratório, quadra, projetor, cópias na secretaria).',
        activities: [],
        exercises: cf.tarefasExtraclasse ? [{ name: cf.tarefasExtraclasse.slice(0, 220), type: 'Tarefa de Casa / Extraclasse' }] : [],
        agenda: cf.previsaoRecursosFisicos ? [{ type: 'Laboratorio' as const, title: cf.previsaoRecursosFisicos.slice(0, 220) }] : []
      }
    ]
  }

  async create(data: CreatePlanDTO, userId: number) {
    await this.ensureSchemaUpdated()

    const {
      title,
      subject,
      period = '1º Bimestre - Semana 4',
      classTarget = '5º Ano A',
      classId,
      bncc = 'EF05CI02',
      descriptionBncc = '',
      totalDurationMinutes,
      inclusionRating = 'Totalmente Adaptado (DUA)',
      type = 'Mensal / Semanal',
      customFields = {},
      moment1,
      moment2,
      moment3,
      moments
    } = data

    const finalSubject = subject || (data as any).topic || 'Ciências da Natureza'
    const finalBncc = Array.isArray((data as any).bnccCodes)
      ? (data as any).bnccCodes.join(', ')
      : bncc

    // Validação estrita para planejamentos do tipo PEI
    if (type === 'PEI' || String(type).toLowerCase() === 'pei') {
      const targetStr = String(classTarget || '').trim()
      if (targetStr) {
        const cleanName = targetStr
          .replace(/^Individual\s*\(/i, '')
          .replace(/\s*-\s*(PEI|Geral)\)$/i, '')
          .split(' - ')[0]
          .trim()

        const [stRows] = await pool.query<RowDataPacket[]>(`
          SELECT e.*, p.id AS pei_id, p.cid_codigo
          FROM estudantes e
          LEFT JOIN peis p ON p.estudante_id = e.id
          WHERE e.nome_completo LIKE ? OR ? LIKE CONCAT("%", e.nome_completo, "%")
          LIMIT 1
        `, [`%${cleanName}%`, targetStr])

        if (stRows.length > 0) {
          const st = stRows[0]
          const hasSpecial = Boolean(st.possui_necessidades_especificas)
          const prof = String(st.perfil_inclusivo || '').toLowerCase().trim()
          const isTyp = !prof || prof === 'desenvolvimento típico' || prof === 'regular'
          const hasPei = Boolean(st.pei_id)
          const hasCid = Boolean(st.cid_codigo && String(st.cid_codigo).trim())

          let hasBarriersOrTech = false
          if (st.pei_id) {
            const [b] = await pool.query<RowDataPacket[]>('SELECT id FROM pei_barreiras WHERE pei_id = ? LIMIT 1', [st.pei_id])
            const [t] = await pool.query<RowDataPacket[]>('SELECT id FROM pei_tecnologias_assistivas WHERE pei_id = ? LIMIT 1', [st.pei_id])
            hasBarriersOrTech = b.length > 0 || t.length > 0
          }

          const hasSufficient = hasBarriersOrTech || hasCid || (!isTyp && hasSpecial) || hasPei
          if (!hasSufficient) {
            const error: any = new Error('esse aluno não possuí informações suficientes para que possamos realizar o pei')
            error.status = 400
            throw error
          }
        } else {
          const error: any = new Error('esse aluno não possuí informações suficientes para que possamos realizar o pei')
          error.status = 400
          throw error
        }
      } else {
        const error: any = new Error('esse aluno não possuí informações suficientes para que possamos realizar o pei')
        error.status = 400
        throw error
      }
    }

    // Resolver turma com inteligência e tolerância a exclusões
    let turmaDbId: number | null = null

    const isPostponed =
      classTarget === 'Vincular turma posteriormente no estúdio' ||
      (data as any).postponeClassBinding === true ||
      classId === 'postergada' ||
      classId === 'vincular_depois' ||
      classId === 'none'

    if (!isPostponed) {
      const rawClassId = classId || (data as any).turmaId
      if (rawClassId) {
        const [tRows] = await pool.query<RowDataPacket[]>(
          'SELECT id FROM turmas WHERE CAST(id AS CHAR) = ? OR codigo_externo = ? OR nome LIKE ? LIMIT 1',
          [String(rawClassId), String(rawClassId), `%${rawClassId}%`]
        )
        if (tRows.length > 0) {
          turmaDbId = Number(tRows[0].id)
        }
      }

      if (!turmaDbId && classTarget) {
        const cleanTarget = String(classTarget)
          .replace(/^Individual\s*\(/i, '')
          .replace(/\s*-\s*PEI\)$/i, '')
          .split(' - ')[0]
          .trim()

        if (cleanTarget && cleanTarget !== 'Vincular turma posteriormente no estúdio') {
          const [tRows] = await pool.query<RowDataPacket[]>(
            'SELECT id FROM turmas WHERE nome LIKE ? OR ? LIKE CONCAT("%", nome, "%") LIMIT 1',
            [`%${cleanTarget}%`, String(classTarget)]
          )
          if (tRows.length > 0) {
            turmaDbId = Number(tRows[0].id)
          } else {
            const [stRows] = await pool.query<RowDataPacket[]>(
              'SELECT turma_id FROM estudantes WHERE nome_completo LIKE ? OR ? LIKE CONCAT("%", nome_completo, "%") LIMIT 1',
              [`%${cleanTarget}%`, String(classTarget)]
            )
            if (stRows.length > 0 && stRows[0].turma_id) {
              turmaDbId = Number(stRows[0].turma_id)
            }
          }
        }
      }

      if (!turmaDbId) {
        const [firstTurma] = await pool.query<RowDataPacket[]>(
          'SELECT id FROM turmas ORDER BY id ASC LIMIT 1'
        )
        if (firstTurma.length > 0) {
          turmaDbId = Number(firstTurma[0].id)
        }
      }
    }

    const codigoExterno = 'plan-' + Date.now()
    const defaultDuration =
      totalDurationMinutes ||
      (type === 'Anual' ? 2400 :
       type === 'Bimestral / Trimestral' ? 600 :
       type === 'Diario / Plano de Aula' ? 50 : 90)

    const connection = await pool.getConnection()
    try {
      await connection.beginTransaction()

      const finalCustomFields: Record<string, any> = { ...(customFields || {}) }
      if (isPostponed || !turmaDbId) {
        finalCustomFields._classTarget = 'Vincular turma posteriormente no estúdio'
      } else if (classTarget) {
        finalCustomFields._classTarget = classTarget
      }

      if ((data as any).adaptedForStudent) {
        finalCustomFields._adaptedForStudent = (data as any).adaptedForStudent
      }
      if ((data as any).studentAdaptations) {
        finalCustomFields._studentAdaptations = (data as any).studentAdaptations
      }
      if ((data as any).consolidatedDocument) {
        finalCustomFields._consolidatedDocument = (data as any).consolidatedDocument
      }

      // 1. Inserir planejamento com campos específicos do tipo
      const [planResult] = await connection.query<ResultSetHeader>(`
        INSERT INTO planejamentos (
          codigo_externo, turma_id, autor_id, titulo, componente_curricular,
          periodo_letivo, tipo_ciclo, codigo_bncc, descricao_bncc, duracao_total_minutos,
          classificacao_inclusao, campos_especificos_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Em Execucao')
      `, [
        codigoExterno,
        turmaDbId,
        userId,
        (title || 'Planejamento Pedagógico').trim(),
        finalSubject,
        period || 'Período Letivo Atual',
        type || 'Mensal / Semanal',
        finalBncc || 'EF05CI02',
        descriptionBncc || null,
        defaultDuration,
        inclusionRating || 'Totalmente Adaptado (DUA)',
        Object.keys(finalCustomFields).length > 0 ? JSON.stringify(finalCustomFields) : null
      ])

      const planId = planResult.insertId

      // 2. Vincular alunos com PEI da turma (se turmaDbId for válido)
      if (turmaDbId) {
        const [peiStudents] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM estudantes WHERE turma_id = ? AND possui_necessidades_especificas = 1',
          [turmaDbId]
        )
        for (const st of peiStudents) {
          await connection.query(
            'INSERT INTO planejamento_estudantes_pei (planejamento_id, estudante_id) VALUES (?, ?)',
            [planId, st.id]
          )
        }
      }

      // 3. Inserir momentos didáticos
      if (moments && moments.length > 0) {
        for (let i = 0; i < moments.length; i++) {
          const m = moments[i]
          const durMinutes = parseInt(String(m.duration)) || 15
          const mTitle = String(m.title || `Momento ${i + 1}`).substring(0, 250)
          const mType = String(m.type || 'Atividade Pratica').substring(0, 95)
          const mDesc = String(m.description || m.title || 'Momento pedagógico planejado.')
          const [mResult] = await connection.query<ResultSetHeader>(`
            INSERT INTO planejamento_momentos (
              planejamento_id, ordem_sequencia, titulo, tipo_momento, duracao_minutos, badge_color, descricao
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `, [planId, i + 1, mTitle, mType, durMinutes, m.badgeColor || 'bg-brand-100', mDesc])

          const momId = mResult.insertId

          if (Array.isArray(m.activities)) {
            for (let a = 0; a < m.activities.length; a++) {
              const act: any = m.activities[a]
              const actName = typeof act === 'string' ? act : (act?.name || act?.descricao || '')
              if (!actName) continue
              await connection.query(
                'INSERT INTO momento_atividades (momento_id, ordem, descricao, concluida) VALUES (?, ?, ?, ?)',
                [momId, a + 1, actName, act?.completed ? 1 : 0]
              )
            }
          }

          if (Array.isArray(m.exercises)) {
            for (let e = 0; e < m.exercises.length; e++) {
              const ex: any = m.exercises[e]
              const exName = typeof ex === 'string' ? ex : (ex?.name || ex?.titulo || '')
              if (!exName) continue
              await connection.query(
                'INSERT INTO momento_exercicios (momento_id, ordem, titulo, versao_tipo) VALUES (?, ?, ?, ?)',
                [momId, e + 1, exName, ex?.type || 'Regular']
              )
            }
          }

          if (Array.isArray(m.agendaRequests)) {
            for (const rawReq of m.agendaRequests) {
              const req: any = rawReq
              const reqTitle = typeof req === 'string' ? req : (req?.title || req?.descricao || '')
              if (!reqTitle) continue
              await connection.query(
                'INSERT INTO momento_pedidos_agenda (momento_id, tipo_solicitacao, descricao, status_atendimento) VALUES (?, ?, ?, ?)',
                [momId, req?.type || 'Agenda / Diario', reqTitle, 'Pendente']
              )
            }
          }
        }
      } else {
        const generatedMoments = this.buildMomentsForType(type, customFields || {}, moment1, moment2, moment3)

        for (let i = 0; i < generatedMoments.length; i++) {
          const dm = generatedMoments[i]
          const [mResult] = await connection.query<ResultSetHeader>(`
            INSERT INTO planejamento_momentos (
              planejamento_id, ordem_sequencia, titulo, tipo_momento, duracao_minutos, badge_color, descricao
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `, [planId, i + 1, dm.title, dm.type, dm.dur, dm.badge, dm.desc])

          const momId = mResult.insertId

          if (dm.activities && dm.activities.length > 0) {
            for (let a = 0; a < dm.activities.length; a++) {
              await connection.query(
                'INSERT INTO momento_atividades (momento_id, ordem, descricao, concluida) VALUES (?, ?, ?, ?)',
                [momId, a + 1, dm.activities[a].name, dm.activities[a].completed ? 1 : 0]
              )
            }
          }

          if (dm.exercises && dm.exercises.length > 0) {
            for (let e = 0; e < dm.exercises.length; e++) {
              await connection.query(
                'INSERT INTO momento_exercicios (momento_id, ordem, titulo, versao_tipo) VALUES (?, ?, ?, ?)',
                [momId, e + 1, dm.exercises[e].name, dm.exercises[e].type || 'Regular']
              )
            }
          }

          if (dm.agenda && dm.agenda.length > 0) {
            for (const req of dm.agenda) {
              await connection.query(
                'INSERT INTO momento_pedidos_agenda (momento_id, tipo_solicitacao, descricao, status_atendimento) VALUES (?, ?, ?, ?)',
                [momId, req.type, req.title, 'Pendente']
              )
            }
          }
        }
      }

      await connection.commit()

      return this.getById(planId)
    } catch (err) {
      await connection.rollback()
      throw err
    } finally {
      connection.release()
    }
  }

  async updateTurma(idOrCode: string | number, turmaId: number | null) {
    await this.ensureSchemaUpdated()

    let validTurmaId: number | null = null
    if (turmaId) {
      const [tRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM turmas WHERE id = ? LIMIT 1',
        [turmaId]
      )
      if (tRows.length > 0) {
        validTurmaId = Number(tRows[0].id)
      }
    }

    const [result] = await pool.query<ResultSetHeader>(
      'UPDATE planejamentos SET turma_id = ? WHERE CAST(id AS CHAR) = ? OR codigo_externo = ?',
      [validTurmaId, idOrCode, idOrCode]
    )

    if (result.affectedRows === 0) {
      const err: any = new Error('Planejamento não encontrado')
      err.status = 404
      throw err
    }

    return this.getById(idOrCode)
  }
}

