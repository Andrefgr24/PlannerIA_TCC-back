import { RowDataPacket, ResultSetHeader } from 'mysql2'
import fs from 'fs'
import mammoth from 'mammoth'
import { pool } from '../../config/database'
import { env } from '../../config/env'
import {
  BUSSOLA_SCREENS_CONTEXT,
  BNCC_AND_PEDAGOGICAL_RULES,
  searchCadernosPei
} from './knowledge/bussola-knowledge'

export interface ScreenContextPayload {
  routePath?: string
  routeName?: string
  screenTitle?: string
  activeEntity?: string
}

export class IaService {
  private get apiKey(): string {
    return env.GEMINI_API_KEY
  }

  private get modelName(): string {
    return env.GEMINI_MODEL || 'gemini-flash-latest'
  }

  private async callGemini(options: {
    systemInstruction: string
    contents: Array<{ role?: string; parts: Array<any> }>
    temperature?: number
    responseMimeType?: string
  }): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY não configurada.')
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.modelName}:generateContent`
    const body: any = {
      systemInstruction: {
        parts: [{ text: options.systemInstruction }]
      },
      contents: options.contents,
      generationConfig: {
        temperature: options.temperature ?? 0.4
      }
    }

    if (options.responseMimeType) {
      body.generationConfig.responseMimeType = options.responseMimeType
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-goog-api-key': this.apiKey
      },
      body: JSON.stringify(body)
    })

    if (!res.ok) {
      const errBody = await res.text()
      throw new Error(`Gemini API HTTP ${res.status}: ${errBody}`)
    }

    const data: any = await res.json()
    const parts = data?.candidates?.[0]?.content?.parts || []
    const textPart = parts.find((p: any) => typeof p.text === 'string')
    return textPart?.text || ''
  }

  /**
   * Coleta todo o contexto vivo do banco de dados (turmas, estudantes com PEI, barreiras,
   * tecnologias assistivas, scores de adaptação, planejamentos recentes e GED).
   */
  private async buildDatabaseContext(): Promise<string> {
    try {
      const [turmas] = await pool.query<RowDataPacket[]>(`
        SELECT id, nome, turno, etapa_ensino, sala_ambiente, caracteristicas
        FROM turmas
        ORDER BY nome ASC
      `)

      const [estudantes] = await pool.query<RowDataPacket[]>(`
        SELECT 
          e.id, e.codigo_externo, e.nome_completo, e.perfil_inclusivo, e.possui_necessidades_especificas,
          t.nome AS turma_nome,
          p.id AS pei_id, p.cid_codigo, p.cid_descricao, p.status AS pei_status,
          pa.metodologia, pa.avaliacao, pa.acessibilidade_fisica, pa.suporte_socioemocional
        FROM estudantes e
        LEFT JOIN turmas t ON t.id = e.turma_id
        LEFT JOIN peis p ON p.estudante_id = e.id
        LEFT JOIN pei_adaptacoes pa ON pa.pei_id = p.id
        WHERE e.status_matricula = 'Ativo'
        ORDER BY e.possui_necessidades_especificas DESC, e.nome_completo ASC
      `)

      const studentSummaries: string[] = []
      for (const st of estudantes) {
        if (st.possui_necessidades_especificas && st.pei_id) {
          const [barreiras] = await pool.query<RowDataPacket[]>(
            'SELECT categoria, descricao FROM pei_barreiras WHERE pei_id = ?',
            [st.pei_id]
          )
          const [tecnologias] = await pool.query<RowDataPacket[]>(
            'SELECT nome_recurso FROM pei_tecnologias_assistivas WHERE pei_id = ?',
            [st.pei_id]
          )
          const [metas] = await pool.query<RowDataPacket[]>(
            'SELECT descricao_meta, status_meta FROM pei_metas WHERE pei_id = ?',
            [st.pei_id]
          )
          const [scores] = await pool.query<RowDataPacket[]>(
            'SELECT titulo_procedimento, score FROM adaptacao_avaliacoes WHERE estudante_id = ? ORDER BY created_at DESC LIMIT 4',
            [st.id]
          )

          studentSummaries.push(
            `- **${st.nome_completo}** (Turma: ${st.turma_nome || 'Sem turma'} | Perfil: ${st.perfil_inclusivo} | CID: ${st.cid_codigo || 'N/A'} - ${st.cid_descricao || ''}):
   • Barreiras: ${barreiras.map(b => `${b.categoria}: ${b.descricao}`).join('; ') || 'Não informadas'}
   • Tecnologias Assistivas: ${tecnologias.map(t => t.nome_recurso).join(', ') || 'Não informadas'}
   • Adaptação Metodológica: ${st.metodologia || 'DUA padrão'} | Avaliação: ${st.avaliacao || 'Adaptada'}
   • Metas PEI: ${metas.map(m => `${m.descricao_meta} (${m.status_meta})`).join('; ') || 'Em definição'}
   • Scores de Adaptações Testadas: ${scores.map(s => `${s.titulo_procedimento} (Score ${s.score}/5)`).join(', ') || 'Sem avaliações'}`
          )
        } else {
          studentSummaries.push(
            `- ${st.nome_completo} (Turma: ${st.turma_nome || 'Sem turma'} | Perfil Regular)`
          )
        }
      }

      const [planos] = await pool.query<RowDataPacket[]>(`
        SELECT p.titulo, p.tipo_ciclo, p.componente_curricular, p.periodo_letivo, p.codigo_bncc, t.nome AS turma_nome
        FROM planejamentos p
        LEFT JOIN turmas t ON t.id = p.turma_id
        ORDER BY p.created_at DESC
        LIMIT 8
      `)

      const [ged] = await pool.query<RowDataPacket[]>(`
        SELECT titulo, categoria, formato, tag_inclusao
        FROM ged_recursos
        ORDER BY created_at DESC
        LIMIT 8
      `)

      return `
### DADOS REAIS ATUAIS CADASTRADOS NA PLATAFORMA BÚSSOLA:

**Turmas Cadastradas (${turmas.length}):**
${turmas.map(t => `- ${t.nome} (${t.turno} - ${t.etapa_ensino}) | Sala: ${t.sala_ambiente || 'Padrão'} | Características: ${t.caracteristicas || 'Turma inclusiva'}`).join('\n') || 'Nenhuma turma cadastrada.'}

**Estudantes e Protocolos PEI (${estudantes.length}):**
${studentSummaries.join('\n') || 'Nenhum estudante cadastrado.'}

**Últimos Planejamentos DUA/PEI (${planos.length}):**
${planos.map(p => `- [${p.tipo_ciclo}] "${p.titulo}" | Disciplina: ${p.componente_curricular} | Turma: ${p.turma_nome || 'Geral'} | Período: ${p.periodo_letivo} | BNCC: ${p.codigo_bncc}`).join('\n') || 'Nenhum planejamento cadastrado.'}

**Documentos e Modelos na Central GED (${ged.length}):**
${ged.map(g => `- "${g.titulo}" (${g.categoria} | ${g.formato} | Tag: ${g.tag_inclusao})`).join('\n') || 'Nenhum documento no GED.'}
`
    } catch (err) {
      console.warn('⚠️ Falha parcial ao montar contexto do banco para IA:', err)
      return ''
    }
  }

  async listConversations(userId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        c.id,
        c.titulo AS title,
        c.categoria AS category,
        DATE_FORMAT(c.updated_at, '%H:%i') AS time,
        COALESCE(
          (SELECT m.texto FROM ia_mensagens m WHERE m.conversa_id = c.id ORDER BY m.created_at DESC LIMIT 1),
          'Início da conversa'
        ) AS lastMessage
      FROM ia_conversas c
      WHERE c.usuario_id = ?
      ORDER BY c.updated_at DESC
    `, [userId])

    return rows.map(r => ({
      id: r.id,
      title: r.title,
      category: r.category,
      time: r.time,
      lastMessage: r.lastMessage
    }))
  }

  async createConversation(title: string, category: string = 'DUA / BNCC / PEI', userId: number) {
    const [result] = await pool.query<ResultSetHeader>(`
      INSERT INTO ia_conversas (usuario_id, titulo, categoria)
      VALUES (?, ?, ?)
    `, [userId, title, category])

    const welcomeText =
      'Olá! Sou a JESS, sua copiloto pedagógica e especialista em BNCC, DUA e Educação Inclusiva (PEI) na plataforma Bússola.\n\n' +
      'Você pode me enviar códigos da BNCC (ex: EF05CI02, EF01MA06, EI02CG01, EM13LGG101) para decodificação oficial completa com plano de ação e adaptações PEI em 3 níveis, tirar dúvidas sobre qualquer tela da plataforma ou pedir adaptações para seus estudantes cadastrados!'

    await pool.query(`
      INSERT INTO ia_mensagens (conversa_id, remetente, texto)
      VALUES (?, 'jess', ?)
    `, [result.insertId, welcomeText])

    return {
      id: result.insertId,
      title,
      category,
      time: 'Agora',
      lastMessage: welcomeText
    }
  }

  async getMessages(conversationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT id, remetente AS sender, texto AS text, card_data_json AS cardData
      FROM ia_mensagens
      WHERE conversa_id = ?
      ORDER BY created_at ASC
    `, [conversationId])

    return rows.map(r => ({
      id: `msg-${r.id}`,
      sender: r.sender,
      text: r.text,
      cardData: typeof r.cardData === 'string' ? JSON.parse(r.cardData) : r.cardData
    }))
  }

  async sendMessage(
    conversationId: number,
    userText: string,
    screenContext?: ScreenContextPayload
  ) {
    // 1. Gravar mensagem do usuário
    await pool.query(`
      INSERT INTO ia_mensagens (conversa_id, remetente, texto)
      VALUES (?, 'user', ?)
    `, [conversationId, userText])

    // Atualizar timestamp e título da conversa se ainda for genérico
    const cleanTitle = userText.length > 48 ? userText.slice(0, 45) + '...' : userText
    await pool.query(`
      UPDATE ia_conversas
      SET updated_at = CURRENT_TIMESTAMP,
          titulo = CASE WHEN titulo IN ('Nova Conversa', 'Nova Consulta Pedagógica') THEN ? ELSE titulo END
      WHERE id = ?
    `, [cleanTitle, conversationId])

    // 2. Buscar histórico recente da conversa para manter memória multi-turn
    const [historyRows] = await pool.query<RowDataPacket[]>(`
      SELECT remetente, texto
      FROM ia_mensagens
      WHERE conversa_id = ?
      ORDER BY created_at DESC
      LIMIT 10
    `, [conversationId])
    const chronological = historyRows.reverse()

    // 3. Montar contexto vivo do banco + Cadernos Pedagógicos PNEEI/MEC + Tela Atual
    const dbContext = await this.buildDatabaseContext()
    const cadernosExcerpts = searchCadernosPei(userText, 4)

    const currentScreenDescription = screenContext?.routePath
      ? `\n### TELA ATUAL ONDE O PROFESSOR ESTÁ NAVEGANDO AGORA:\n- Rota: ${screenContext.routePath} (${screenContext.screenTitle || screenContext.routeName || 'Plataforma Bússola'})\n- Contexto adicional da tela: ${screenContext.activeEntity || 'Navegação geral'}\n`
      : ''

    const systemInstruction = `
${BNCC_AND_PEDAGOGICAL_RULES}

${BUSSOLA_SCREENS_CONTEXT}
${currentScreenDescription}
${dbContext}

${cadernosExcerpts ? `### TRECHOS OFICIAIS DOS CADERNOS PEDAGÓGICOS DA PNEEI (MEC/SECADI) RELEVANTES PARA ESTA CONSULTA:\n${cadernosExcerpts}\n` : ''}

### INSTRUÇÃO DE FORMATO DE RESPOSTA JSON:
Retorne SEMPRE um objeto JSON válido (sem blocos markdown \`\`\`json ao redor, ou apenas o JSON puro) no seguinte formato:
{
  "replyText": "Texto completo da sua resposta em português. IMPORTANTE: Se o usuário informou qualquer código da BNCC (ex: EF01MA06, EI02CG01, EM13LGG101, EF05CI02), o campo replyText DEVE seguir ESTRITAMENTE a estrutura exigida: 1. Decodificação da Habilidade (Código, Etapa / Ano / Disciplina, Descrição Oficial exata), 2. Procedimentos e Ações Didáticas (Ação Central, Metodologia, Critério de Êxito, Passo a Passo Rápido: Introdução, Desenvolvimento, Fechamento/Avaliação, Recursos), 3. Adaptações Sugeridas (PEI) divididas em Acesso e Material, Cognitiva e Complexidade, Engajamento e Comportamento.",
  "cardData": {
    "title": "Título curto da Rota Pedagógica ou Síntese de Ação",
    "points": [
      "Ponto prático 1 resumido",
      "Ponto prático 2 resumido",
      "Ponto prático 3 resumido"
    ]
  }
}
`

    let replyText = ''
    let cardData: any = null

    try {
      const contents = chronological.map(row => ({
        role: row.remetente === 'user' ? 'user' : 'model',
        parts: [{ text: row.texto }]
      }))

      const rawResponse = await this.callGemini({
        systemInstruction,
        contents,
        temperature: 0.35,
        responseMimeType: 'application/json'
      })

      const cleaned = rawResponse.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
      try {
        const parsed = JSON.parse(cleaned)
        replyText = parsed.replyText || parsed.text || cleaned
        cardData = parsed.cardData || null
      } catch {
        replyText = rawResponse.trim()
      }
    } catch (err: any) {
      console.warn('⚠️ Erro ao consultar Gemini API no chat, usando fallback pedagógico:', err.message)
    }

    if (!replyText) {
      replyText =
        'Compreendi sua solicitação! Recomendo estruturar a atividade aplicando o Desenho Universal para a Aprendizagem (DUA) em três níveis de inclusão (Acesso/Material, Cognitiva/Complexidade e Engajamento/Comportamento).'
      cardData = {
        title: 'Rota Pedagógica Sugerida pela JESS',
        points: [
          'Acesso e Material: Recursos visuais ampliados e comunicação alternativa (CAA)',
          'Cognitiva e Complexidade: Instruções divididas em micro-etapas objetivas',
          'Engajamento e Comportamento: Antecipação visual da rotina e Time Timer'
        ]
      }
    }

    const [result] = await pool.query<ResultSetHeader>(`
      INSERT INTO ia_mensagens (conversa_id, remetente, texto, card_data_json)
      VALUES (?, 'jess', ?, ?)
    `, [conversationId, replyText, cardData ? JSON.stringify(cardData) : null])

    return {
      id: `msg-${result.insertId}`,
      sender: 'jess',
      text: replyText,
      cardData
    }
  }

  /**
   * Decodifica um ou mais códigos BNCC seguindo estritamente as Regras 1, 2 e 3
   * e retorna também sugestões estruturadas para preencher o planejamento.
   */
  async decodeBnccCode(bnccInput: string, subject?: string, classTarget?: string) {
    const dbContext = await this.buildDatabaseContext()
    const cadernosExcerpts = searchCadernosPei(bnccInput + ' ' + (subject || ''), 3)

    const systemInstruction = `
${BNCC_AND_PEDAGOGICAL_RULES}
${dbContext}
${cadernosExcerpts ? `\n### REFERÊNCIAS DOS CADERNOS DO PEI (MEC):\n${cadernosExcerpts}` : ''}

Sua tarefa é decodificar o(s) código(s) da BNCC informado(s) pelo professor e retornar um JSON estruturado contendo tanto o texto formatado exigido (1. Decodificação da Habilidade, 2. Procedimentos e Ações Didáticas, 3. Adaptações Sugeridas PEI) quanto os campos práticos para preenchimento automático no Estúdio de Planejamento da Bússola.
`

    const prompt = `
Código(s) BNCC fornecido(s): "${bnccInput}"
Disciplina selecionada: "${subject || 'Não informada'}"
Turma / Estudante alvo: "${classTarget || 'Turma Inclusiva'}"

Retorne APENAS um JSON válido com a seguinte estrutura:
{
  "formattedAnalysis": "Texto completo seguindo ESTRITAMENTE o Formato de Saída Exigido:\n1. Decodificação da Habilidade\nCódigo: ...\nEtapa / Ano / Disciplina: ...\nDescrição Oficial: \"...\"\n\n2. Procedimentos e Ações Didáticas\nAção Central: ...\nMetodologia/Abordagem: ...\nCritério de Êxito: ...\nPasso a Passo Rápido:\n- Introdução: ...\n- Desenvolvimento: ...\n- Fechamento/Avaliação: ...\nRecursos: ...\n\n3. Adaptações Sugeridas (PEI)\n- Acesso e Material: ...\n- Cognitiva e Complexidade: ...\n- Engajamento e Comportamento: ...",
  "decodedSkills": [
    {
      "code": "Código BNCC",
      "stageYearSubject": "Etapa / Ano / Disciplina",
      "officialDescription": "Texto oficial exato da habilidade na BNCC",
      "centralAction": "Ação central em sala de aula",
      "methodology": "Metodologia/abordagem recomendada",
      "successCriteria": "Critério de êxito observável",
      "steps": {
        "introduction": "Passo de introdução",
        "development": "Passo de desenvolvimento",
        "closing": "Passo de fechamento/avaliação"
      },
      "resources": "Lista de materiais e recursos didáticos",
      "adaptations": {
        "accessAndMaterial": "Adaptação de Acesso e Material (deficiência visual, auditiva ou motora)",
        "cognitiveAndComplexity": "Adaptação Cognitiva e de Complexidade (deficiência intelectual ou transtornos de aprendizagem)",
        "engagementAndBehavior": "Adaptação de Engajamento e Comportamento (TEA, TDAH ou Altas Habilidades)"
      }
    }
  ],
  "suggestedPlanFields": {
    "title": "Sugestão de título para a aula/planejamento",
    "subject": "Matemática | Língua Portuguesa | Ciências da Natureza | História & Geografia | Arte / Projetos | Educação Física | Multidisciplinar / AEE",
    "objetivoAprendizagem": "Objetivo claro baseado na habilidade BNCC",
    "passoIntroducao": "Introdução sugerida",
    "passoDesenvolvimento": "Desenvolvimento sugerido",
    "passoConclusao": "Fechamento sugerido",
    "recursosDidaticos": "Recursos sugeridos",
    "avaliacaoRapidaAula": "Critério de êxito e checagem rápida"
  }
}
`

    const raw = await this.callGemini({
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      temperature: 0.25,
      responseMimeType: 'application/json'
    })

    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    return JSON.parse(cleaned)
  }

  /**
   * Fluxo 1 do Planejamento: "A partir de um modelo (documento em PDF ou Docx)"
   * Lê o arquivo enviado, identifica Tipo, Atividades/Momentos, Datas, Códigos BNCC e
   * campos específicos para abrir o editor preenchido.
   */
  async parsePlanningModelFile(filePath: string, originalName: string, mimeType: string) {
    let extractedText = ''
    let inlinePdfPart: any = null

    try {
      const ext = originalName.toLowerCase().split('.').pop() || ''
      if (ext === 'docx') {
        const result = await mammoth.extractRawText({ path: filePath })
        extractedText = result.value || ''
      } else if (ext === 'pdf' || mimeType === 'application/pdf') {
        const fileBuffer = fs.readFileSync(filePath)
        inlinePdfPart = {
          inlineData: {
            mimeType: 'application/pdf',
            data: fileBuffer.toString('base64')
          }
        }
      } else {
        extractedText = fs.readFileSync(filePath, 'utf-8')
      }
    } finally {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
      } catch {}
    }

    const systemInstruction = `
${BNCC_AND_PEDAGOGICAL_RULES}
${BUSSOLA_SCREENS_CONTEXT}

Você está executando o **Fluxo 1 do Estúdio de Planejamento da Bússola: Leitura de Modelo de Planejamento (.PDF ou .DOCX)**.
Sua função é ler atentamente o documento enviado pelo professor e identificar com máxima precisão:
1. **Tipo de Planejamento** dentre os 5 padrões da plataforma:
   - "anual" (Planejamento Anual - Visão Macro)
   - "bimestral_trimestral" (Bimestral ou Trimestral - Recorte Tático)
   - "mensal_semanal" (Mensal e Semanal - Rotina e Operação)
   - "diario" (Diário / Plano de Aula - Passo a Passo)
   - "pei" (PEI - Plano Educacional Individualizado)
2. **Título / Tema do Planejamento**
3. **Disciplina / Componente Curricular** (deve ser mapeado para uma das opções: "Matemática", "Língua Portuguesa", "Ciências da Natureza", "História & Geografia", "Arte / Projetos", "Educação Física" ou "Multidisciplinar / AEE")
4. **Datas / Período Letivo / Duração** encontrados no documento
5. **Códigos BNCC** presentes no documento (ou inferidos do conteúdo caso o documento mencione habilidades sem o código explícito), incluindo a decodificação completa segundo as Regras 1, 2 e 3!
6. **Atividades e Momentos de Aprendizagem** identificados no documento para que o professor possa editá-los ou acrescentar novos no editor da plataforma.
7. **Campos Específicos (customFields)** preenchidos a partir do documento conforme o tipo identificado.
`

    const userPrompt = `
Analise o documento de modelo de planejamento enviado ("${originalName}")${extractedText ? ` cujo conteúdo textual é:\n\n"""\n${extractedText.slice(0, 28000)}\n"""` : ' (em anexo como PDF)'}.

Retorne APENAS um objeto JSON válido com a seguinte estrutura:
{
  "planType": "anual | bimestral_trimestral | mensal_semanal | diario | pei",
  "planTypeLabel": "Planejamento Anual | Bimestral ou Trimestral | Mensal e Semanal | Diário / Plano de Aula | PEI - Individualizado",
  "title": "Título identificado no documento",
  "subject": "Matemática | Língua Portuguesa | Ciências da Natureza | História & Geografia | Arte / Projetos | Educação Física | Multidisciplinar / AEE",
  "period": "Datas, bimestre, semana ou carga horária identificados",
  "bncc": "Códigos BNCC separados por vírgula (ex: EF05CI02, EF05MA07)",
  "identifiedDates": ["Lista de datas ou períodos identificados no documento"],
  "summary": "Resumo claro do que a JESS identificou no modelo enviado",
  "bnccFormattedAnalysis": "Se houver códigos BNCC, apresente aqui a Decodificação Completa seguindo estritamente: 1. Decodificação da Habilidade, 2. Procedimentos e Ações Didáticas, 3. Adaptações Sugeridas (PEI)",
  "customFields": {
    "identificacao": "",
    "objetivosGerais": "",
    "competenciasBncc": "",
    "conteudosEixos": "",
    "metodologiaGeral": "",
    "sistemaAvaliacao": "",
    "referenciasBibliograficas": "",
    "objetivosEspecificos": "",
    "detalhamentoConteudos": "",
    "cronogramaSemanas": "",
    "estrategiasMetodologicas": "",
    "instrumentosAvaliacao": "",
    "criteriosPesosAvaliacao": "",
    "divisaoSemanalConteudos": "",
    "revisaoAjusteRitmo": "",
    "materiaisLivrosPaginas": "",
    "tarefasExtraclasse": "",
    "previsaoRecursosFisicos": "",
    "objetivoAprendizagem": "",
    "cronogramaInternoTempo": "",
    "passoIntroducao": "",
    "passoDesenvolvimento": "",
    "passoConclusao": "",
    "recursosDidaticos": "",
    "avaliacaoRapidaAula": "",
    "equipeColaborativa": "",
    "dadosHistoricoAluno": "",
    "avaliacaoLinhaBase": "",
    "objetivosIndividuaisPorte": "",
    "metodologiasAdaptadas": "",
    "tecnologiaAssistiva": "",
    "criteriosAvaliacaoPei": "",
    "cronogramaRevisaoPei": ""
  },
  "moments": [
    {
      "id": "mom-1",
      "title": "Nome do Momento ou Etapa identificada",
      "duration": "20 min",
      "type": "Acolhida | Introducao | Atividade Pratica | Exercicio / Fixacao | Fechamento",
      "description": "Procedimento didático detalhado deste momento",
      "activities": [
        { "name": "Descrição da atividade identificada no documento", "completed": false }
      ],
      "exercises": [
        { "name": "Exercício ou avaliação identificada", "type": "Regular" }
      ],
      "agendaRequests": []
    }
  ]
}
`

    const parts: any[] = []
    if (inlinePdfPart) {
      parts.push(inlinePdfPart)
    }
    parts.push({ text: userPrompt })

    const raw = await this.callGemini({
      systemInstruction,
      contents: [{ role: 'user', parts }],
      temperature: 0.25,
      responseMimeType: 'application/json'
    })

    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    return JSON.parse(cleaned)
  }

  /**
   * Adapta todas as atividades/momentos e campos de um planejamento (ou constrói o PEI desde o início)
   * para um estudante específico cadastrado no banco de dados.
   */
  async adaptPlanningForStudent(payload: {
    planData: any
    studentQuery?: string
    studentId?: string | number
  }) {
    const { planData = {}, studentQuery = '', studentId } = payload

    // Buscar dados completos do estudante no banco
    let studentRow: RowDataPacket | null = null
    const searchParam = String(studentId || studentQuery || '').trim()

    if (searchParam) {
      const [rows] = await pool.query<RowDataPacket[]>(`
        SELECT 
          e.*,
          t.nome AS turma_nome,
          t.etapa_ensino AS turma_etapa,
          p.id AS pei_id,
          p.cid_codigo,
          p.cid_descricao,
          p.status AS pei_status,
          pa.metodologia,
          pa.avaliacao,
          pa.acessibilidade_fisica,
          pa.suporte_socioemocional
        FROM estudantes e
        LEFT JOIN turmas t ON t.id = e.turma_id
        LEFT JOIN peis p ON p.estudante_id = e.id
        LEFT JOIN pei_adaptacoes pa ON pa.pei_id = p.id
        WHERE CAST(e.id AS CHAR) = ?
           OR e.codigo_externo = ?
           OR e.nome_completo LIKE ?
        ORDER BY e.possui_necessidades_especificas DESC
        LIMIT 1
      `, [searchParam, searchParam, `%${searchParam}%`])

      if (rows.length > 0) {
        studentRow = rows[0]
      } else {
        const error: any = new Error('esse aluno não possuí informações suficientes para que possamos realizar o pei')
        error.status = 400
        throw error
      }
    }

    let studentDetailsText = `Estudante informado pelo professor: "${studentQuery || 'Estudante Público-Alvo da Educação Especial'}"`
    let studentMeta: any = {
      name: studentQuery || 'Estudante PEI',
      inclusiveProfile: 'Educação Inclusiva / PEI',
      className: planData.classTarget || 'Turma Regular',
      cid: '',
      barriers: [],
      assistiveTech: [],
      goals: [],
      scores: []
    }

    if (studentRow) {
      const [barreiras] = studentRow.pei_id
        ? await pool.query<RowDataPacket[]>('SELECT categoria, descricao FROM pei_barreiras WHERE pei_id = ?', [studentRow.pei_id])
        : [[]]
      const [tecnologias] = studentRow.pei_id
        ? await pool.query<RowDataPacket[]>('SELECT nome_recurso, descricao_uso FROM pei_tecnologias_assistivas WHERE pei_id = ?', [studentRow.pei_id])
        : [[]]
      const [metas] = studentRow.pei_id
        ? await pool.query<RowDataPacket[]>('SELECT descricao_meta, status_meta, criterio_avaliacao FROM pei_metas WHERE pei_id = ?', [studentRow.pei_id])
        : [[]]
      const [scores] = await pool.query<RowDataPacket[]>(
        'SELECT titulo_procedimento, categoria, score, observacoes FROM adaptacao_avaliacoes WHERE estudante_id = ? ORDER BY created_at DESC',
        [studentRow.id]
      )

      const hasSpecial = Boolean(studentRow.possui_necessidades_especificas)
      const profile = String(studentRow.perfil_inclusivo || '').toLowerCase().trim()
      const isTypical = !profile || profile === 'desenvolvimento típico' || profile === 'regular'
      const hasPei = Boolean(studentRow.pei_id)
      const hasBarriers = (barreiras as RowDataPacket[]).length > 0
      const hasTechs = (tecnologias as RowDataPacket[]).length > 0
      const hasCid = Boolean(studentRow.cid_codigo && String(studentRow.cid_codigo).trim())
      const hasAdaptations = Boolean(studentRow.metodologia || studentRow.avaliacao || studentRow.acessibilidade_fisica)

      const hasSufficient = hasBarriers || hasTechs || hasCid || hasAdaptations || (!isTypical && hasSpecial) || hasPei
      if (!hasSufficient) {
        const error: any = new Error('esse aluno não possuí informações suficientes para que possamos realizar o pei')
        error.status = 400
        throw error
      }

      studentMeta = {
        id: studentRow.codigo_externo || studentRow.id,
        numericId: studentRow.id,
        name: studentRow.nome_completo,
        inclusiveProfile: studentRow.perfil_inclusivo,
        className: studentRow.turma_nome || '5º Ano A',
        cid: `${studentRow.cid_codigo || ''} ${studentRow.cid_descricao ? '- ' + studentRow.cid_descricao : ''}`.trim(),
        barriers: (barreiras as RowDataPacket[]).map(b => `${b.categoria}: ${b.descricao}`),
        assistiveTech: (tecnologias as RowDataPacket[]).map(t => t.nome_recurso),
        methodology: studentRow.metodologia || '',
        evaluation: studentRow.avaliacao || '',
        goals: (metas as RowDataPacket[]).map(m => `${m.descricao_meta} (${m.status_meta})`),
        scores: (scores as RowDataPacket[]).map(s => `${s.titulo_procedimento} (Score ${s.score}/5: ${s.observacoes || ''})`)
      }

      studentDetailsText = `
### FICHA COMPLETA DO ESTUDANTE CADASTRADO NO BANCO DE DADOS:
- **Nome Completo**: ${studentMeta.name}
- **Turma**: ${studentMeta.className}
- **Perfil Inclusivo / Diagnóstico**: ${studentMeta.inclusiveProfile} (CID: ${studentMeta.cid || 'Em acompanhamento'})
- **Observações Gerais / Hiperfoco**: ${studentRow.observacoes_gerais || 'Engajamento elevado com apoios visuais e práticos'}
- **Barreiras Mapeadas no PEI**: ${studentMeta.barriers.join(' | ') || 'Barreiras sensoriais e metodológicas'}
- **Tecnologias Assistivas Prescritas**: ${studentMeta.assistiveTech.join(', ') || 'Recursos multimodais da Central GED'}
- **Adaptação Metodológica Registrada**: ${studentMeta.methodology || 'Antecipação visual e divisão em micro-etapas'}
- **Adaptação Avaliativa Registrada**: ${studentMeta.evaluation || 'Tempo estendido e avaliação multimodal'}
- **Metas Atuais do PEI**: ${studentMeta.goals.join(' | ') || 'Desenvolvimento de autonomia e participação'}
- **Histórico de Eficácia (Score de Adaptações)**: ${studentMeta.scores.join(' | ') || 'Sem registros prévios'}
`
    }

    const cadernosExcerpts = searchCadernosPei(
      `${studentMeta.inclusiveProfile} ${planData.subject || ''} ${planData.bncc || ''} ${planData.title || ''} PEI adaptação`,
      4
    )

    const systemInstruction = `
${BNCC_AND_PEDAGOGICAL_RULES}

${studentDetailsText}

${cadernosExcerpts ? `### FUNDAMENTAÇÃO TÉCNICA DOS CADERNOS PEDAGÓGICOS PNEEI/MEC:\n${cadernosExcerpts}\n` : ''}

Sua missão agora é atuar como Especialista em Planejamento Pedagógico, BNCC e Educação Inclusiva (PEI) para **ADAPTAR COMPLETAMENTE** o planejamento e cada uma de suas atividades/momentos para o estudante acima, gerando um **Documento Completo com Planejamento, Procedimentos Didáticos e Adaptações Individualizadas**.
Caso o tipo de planejamento seja **PEI**, preencha/enriqueça também todos os 8 campos exclusivos do protocolo PEI vinculados diretamente ao estudante desde o início!
`

    const userPrompt = `
Dados atuais do Planejamento na Plataforma:
- Tipo: ${planData.type || planData.selectedType || 'Diário / Plano de Aula'}
- Título: ${planData.title || 'Planejamento Pedagógico Adaptado'}
- Disciplina: ${planData.subject || 'Ciências da Natureza'}
- Período/Datas: ${planData.period || '2026'}
- Códigos BNCC: ${planData.bncc || 'Ver conteúdo'}
- Campos Específicos Atuais: ${JSON.stringify(planData.customFields || {}, null, 2)}
- Momentos / Atividades Cadastradas: ${JSON.stringify(planData.moments || [], null, 2)}

Gere e retorne APENAS um objeto JSON válido com a seguinte estrutura:
{
  "student": {
    "name": "${studentMeta.name}",
    "inclusiveProfile": "${studentMeta.inclusiveProfile}",
    "className": "${studentMeta.className}",
    "cid": "${studentMeta.cid}",
    "barriers": ${JSON.stringify(studentMeta.barriers)},
    "assistiveTech": ${JSON.stringify(studentMeta.assistiveTech)}
  },
  "adaptationSummary": "Síntese técnica e acolhedora explicando como o planejamento foi adaptado para as características, barreiras e potencialidades deste estudante.",
  "bnccDecodingAndProcedures": "Texto estruturado seguindo as Regras 1, 2 e 3 (1. Decodificação da Habilidade BNCC, 2. Procedimentos e Ações Didáticas, 3. Adaptações Sugeridas PEI em Acesso/Material, Cognitiva/Complexidade e Engajamento/Comportamento).",
  "adaptedMoments": [
    {
      "id": "mom-1",
      "title": "Título do Momento / Etapa da Aula",
      "duration": "20 min",
      "type": "Acolhida | Introducao | Atividade Pratica | Exercicio / Fixacao | Fechamento",
      "description": "Procedimento geral da turma + mediação inclusiva integrada",
      "studentAdaptation": {
        "accessAndMaterial": "Adaptação específica de Acesso/Material para este aluno neste momento",
        "cognitiveAndComplexity": "Adaptação específica Cognitiva/Complexidade para este aluno neste momento",
        "engagementAndBehavior": "Adaptação específica de Engajamento/Comportamento para este aluno neste momento",
        "practicalProcedure": "Como o professor regente e/ou AEE deve conduzir passo a passo com o estudante"
      },
      "activities": [
        {
          "name": "Atividade original + [Adaptação PEI para o aluno]",
          "completed": false
        }
      ],
      "exercises": [
        {
          "name": "Exercício / Avaliação adaptada para o perfil do aluno",
          "type": "Adaptada PEI"
        }
      ],
      "agendaRequests": [
        {
          "type": "AEE/Apoio",
          "title": "Recurso assistivo ou apoio recomendado para este momento"
        }
      ]
    }
  ],
  "updatedCustomFields": {
    "equipeColaborativa": "Se for PEI ou aplicável, equipe responsável",
    "dadosHistoricoAluno": "Dados e histórico do estudante",
    "avaliacaoLinhaBase": "Linha de base e barreiras do estudante",
    "objetivosIndividuaisPorte": "Metas de curto, médio e longo prazo e porte das adaptações",
    "metodologiasAdaptadas": "Metodologias adaptadas específicas",
    "tecnologiaAssistiva": "Tecnologias assistivas prescritas",
    "criteriosAvaliacaoPei": "Critérios de avaliação específicos do PEI",
    "cronogramaRevisaoPei": "Cronograma de revisão",
    "objetivoAprendizagem": "Objetivo de aprendizagem com flexibilização DUA/PEI",
    "passoIntroducao": "Introdução com adaptação inclusiva",
    "passoDesenvolvimento": "Desenvolvimento com adaptação inclusiva",
    "passoConclusao": "Fechamento com adaptação inclusiva",
    "recursosDidaticos": "Recursos didáticos + tecnologias assistivas do estudante",
    "avaliacaoRapidaAula": "Avaliação formativa adaptada ao estudante"
  },
  "completeDocumentMarkdown": "Documento completo, rico e pronto para impressão/registro contendo: Cabeçalho do Planejamento, Identificação do Estudante e Perfil PEI, Decodificação BNCC (Regra 1), Procedimentos Didáticos (Regra 2), Matriz de Adaptações nos 3 Níveis (Regra 3) e Roteiro Detalhado de Cada Momento/Atividade com os Procedimentos Adaptados."
}
`

    const raw = await this.callGemini({
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      temperature: 0.3,
      responseMimeType: 'application/json'
    })

    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    return JSON.parse(cleaned)
  }
}
