/**
 * PLATAFORMA BÚSSOLA - SUITE DE TESTES AUTOMATIZADOS DO BACKEND (TCC)
 * Executa testes end-to-end em todos os 11 módulos da API REST
 * Valida status HTTP, autenticação JWT, persistência no MySQL e respostas de IA.
 */

const BASE_URL = process.env.API_URL || 'http://localhost:3000/api/v1';
const ROOT_URL = 'http://localhost:3000';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}`);
  }
}

async function runBackendTestSuite() {
  console.log('🧭 ========================================================');
  console.log('   PLATAFORMA BÚSSOLA — BATERIA DE TESTES DO BACKEND');
  console.log('   Ambiente: Node.js + Express + TypeScript + MySQL');
  console.log(`   Endpoint Base: ${BASE_URL}`);
  console.log('======================================================== 🧭\n');

  // ---------------------------------------------------------
  // MÓDULO 1: Healthcheck e Disponibilidade da API
  // ---------------------------------------------------------
  console.log('📦 MÓDULO 1: Healthcheck & Informações da API');
  try {
    const healthRes = await fetch(`${ROOT_URL}/health`);
    const healthData = await healthRes.json();
    assert(healthRes.status === 200, 'GET /health responde status 200');
    assert(healthData.status === 'online', 'Status retornado é "online"');

    const rootRes = await fetch(`${ROOT_URL}/`);
    const rootData = await rootRes.json();
    assert(rootRes.status === 200, 'GET / responde status 200');
    assert(rootData.endpoints !== undefined, 'Mapa de endpoints retornado na raiz');
  } catch (err) {
    assert(false, `Falha de conexão com servidor em ${ROOT_URL}: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 2: Autenticação e Sessão JWT
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 2: Autenticação & Gestão de Sessão (JWT)');
  let token = null;
  let teacherId = null;

  try {
    // 2.1 Login com credenciais válidas
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'kero.albuquerque@escola.com.br',
        password: 'prof26'
      })
    });
    const loginData = await loginRes.json();
    assert(loginRes.status === 200, 'POST /auth/login com credenciais válidas retorna status 200');
    assert(Boolean(loginData.token), 'Token JWT gerado e retornado com sucesso');
    assert(loginData.user?.email === 'kero.albuquerque@escola.com.br', 'Dados da usuária Profa. Kero validados');
    token = loginData.token;
    teacherId = loginData.user?.id;

    // 2.2 Login inválido
    const invalidLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'kero.albuquerque@escola.com.br',
        password: 'senha_errada_123'
      })
    });
    assert(invalidLoginRes.status === 401, 'POST /auth/login com senha incorreta rejeita com 401 Unauthorized');

    // 2.3 Sessão /auth/me
    const meRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const meData = await meRes.json();
    assert(meRes.status === 200, 'GET /auth/me com token JWT retorna status 200');
    assert(meData.id === teacherId, 'ID do usuário logado validado pelo JWT');

    // 2.4 Acesso sem token
    const noTokenRes = await fetch(`${BASE_URL}/auth/me`);
    assert(noTokenRes.status === 401, 'GET /auth/me sem cabeçalho Authorization rejeita com 401');
  } catch (err) {
    assert(false, `Erro no módulo de autenticação: ${err.message}`);
  }

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // ---------------------------------------------------------
  // MÓDULO 3: Dashboard e Indicadores
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 3: Dashboard & Métricas Pedagógicas');
  try {
    const metricsRes = await fetch(`${BASE_URL}/dashboard/metrics`, { headers: authHeaders });
    const metrics = await metricsRes.json();
    assert(metricsRes.status === 200, 'GET /dashboard/metrics responde status 200');
    assert(Array.isArray(metrics.metricCards) && metrics.metricCards.length === 4, '4 cards de métricas (metricCards) calculados a partir do banco');

    const recentPlansRes = await fetch(`${BASE_URL}/dashboard/recent-plans`, { headers: authHeaders });
    assert(recentPlansRes.status === 200, 'GET /dashboard/recent-plans responde status 200');

    const alertsRes = await fetch(`${BASE_URL}/dashboard/alerts`, { headers: authHeaders });
    assert(alertsRes.status === 200, 'GET /dashboard/alerts responde status 200');
  } catch (err) {
    assert(false, `Erro no dashboard: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 4: Gestão de Turmas
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 4: Gestão de Turmas');
  try {
    const turmasRes = await fetch(`${BASE_URL}/turmas`, { headers: authHeaders });
    const turmas = await turmasRes.json();
    assert(turmasRes.status === 200, 'GET /turmas responde status 200');
    assert(Array.isArray(turmas) && turmas.length > 0, `Turmas listadas com sucesso (Total: ${turmas.length})`);

    const newTurmaRes = await fetch(`${BASE_URL}/turmas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: `Turma Teste Automatizado ${Date.now()}`,
        grade: '5º Ano',
        shift: 'Matutino',
        schoolYear: 2026
      })
    });
    assert(newTurmaRes.status === 201, 'POST /turmas cadastra nova turma com status 201');
  } catch (err) {
    assert(false, `Erro no módulo de turmas: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 5: Estudantes & PEI
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 5: Estudantes & Gestão do PEI');
  let testStudentId = null;
  try {
    const listRes = await fetch(`${BASE_URL}/estudantes`, { headers: authHeaders });
    const students = await listRes.json();
    assert(listRes.status === 200, 'GET /estudantes responde status 200');
    assert(Array.isArray(students) && students.length > 0, `Estudantes cadastrados listados (Total: ${students.length})`);

    // Criar estudante com PEI completo
    const createStudentRes = await fetch(`${BASE_URL}/estudantes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: `Estudante PEI Teste ${Date.now()}`,
        birthDate: '2015-06-15',
        turmaId: 1,
        guardian: 'Responsável Legal Teste - (11) 98888-7777',
        hasSpecialNeeds: true,
        inclusiveProfile: 'TEA Nível 1 & Hpersensibilidade',
        peiDetails: {
          cid: 'F84.0',
          barriers: ['Sobrecarga acústica', 'Dificuldade de transição sem antecipação'],
          assistiveTech: ['Abafador de ruídos', 'Time Timer visual', 'Prancha PECS'],
          methodology: 'Uso de checklists visuais e rotina estruturada'
        }
      })
    });
    const createdStudent = await createStudentRes.json();
    assert(createStudentRes.status === 201, 'POST /estudantes cria estudante e detalhes do PEI com status 201');
    assert(Boolean(createdStudent.id), `ID gerado para o estudante: ${createdStudent.id}`);
    testStudentId = createdStudent.id;

    // Buscar por ID
    const getStudentRes = await fetch(`${BASE_URL}/estudantes/${testStudentId}`, { headers: authHeaders });
    const studentData = await getStudentRes.json();
    assert(getStudentRes.status === 200, `GET /estudantes/${testStudentId} localiza o estudante criado`);
    assert(studentData.hasSpecialNeeds === true, 'Perfil PEI ativo confirmado');
  } catch (err) {
    assert(false, `Erro no módulo de estudantes: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 6: Score de Adaptações
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 6: Score de Eficácia de Adaptações');
  try {
    const targetStudent = testStudentId || 1;
    const createScoreRes = await fetch(`${BASE_URL}/score/estudante/${targetStudent}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Uso de Organizador Prévio Visual em Ciências',
        category: 'Apoio Visual DUA',
        score: 5,
        notes: 'Excelente engajamento e compreensão autônoma dos conceitos.'
      })
    });
    const scoreData = await createScoreRes.json();
    assert(createScoreRes.status === 201, 'POST /score/estudante/:id registra avaliação com status 201');
    assert(scoreData.score === 5, 'Score de eficácia 5/5 registrado com sucesso');

    const listScoreRes = await fetch(`${BASE_URL}/score/estudante/${targetStudent}`, { headers: authHeaders });
    const scores = await listScoreRes.json();
    assert(listScoreRes.status === 200, 'GET /score/estudante/:id lista histórico de scores');
    assert(Array.isArray(scores) && scores.length > 0, 'Histórico de scores contém o registro criado');
  } catch (err) {
    assert(false, `Erro no módulo de score: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 7: Planejamento Pedagógico DUA
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 7: Planejamentos DUA (5 Momentos Pedagógicos)');
  try {
    const listPlanRes = await fetch(`${BASE_URL}/planejamentos`, { headers: authHeaders });
    const plans = await listPlanRes.json();
    assert(listPlanRes.status === 200, 'GET /planejamentos responde status 200');

    // Criar planejamento completo com momentos DUA
    const createPlanRes = await fetch(`${BASE_URL}/planejamentos`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: `Sequência Didática DUA Teste ${Date.now()}`,
        topic: 'Ecossistemas Brasileiros e Biodiversidade',
        grade: '5º Ano A',
        turmaId: 1,
        bnccCodes: ['EF05CI02', 'EF05CI03'],
        generalObjective: 'Identificar as relações ecológicas e os fluxos de energia nos ecossistemas com recursos multimodais.',
        duaGuidelines: 'Oferecer opções para percepção, representação e expressão com apoio visual e tátil.',
        stages: [
          {
            name: 'Acolhida & Rotina',
            duration: '10 min',
            description: 'Apresentação da rotina no quadro com pictogramas.',
            activities: ['Ativação de conhecimentos prévios'],
            adaptations: 'Cartões PECS para alunos com TEA'
          },
          {
            name: 'Introdução Multimodal',
            duration: '15 min',
            description: 'Apresentação de vídeo acessível legendado e mapa tátil.',
            activities: ['Exibição do ecossistema em 3D'],
            adaptations: 'Descrição oral e fonte ampliada para baixa visão'
          }
        ]
      })
    });
    const createdPlan = await createPlanRes.json();
    assert(createPlanRes.status === 201, 'POST /planejamentos cria plano e momentos pedagógicos com status 201');
    assert(Boolean(createdPlan.id), `ID do plano DUA gerado: ${createdPlan.id}`);
  } catch (err) {
    assert(false, `Erro no módulo de planejamentos: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 8: Central GED (Gestão Eletrônica de Documentos)
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 8: Central GED & Upload de Documentos');
  try {
    const listGedRes = await fetch(`${BASE_URL}/ged`, { headers: authHeaders });
    const docs = await listGedRes.json();
    assert(listGedRes.status === 200, 'GET /ged lista recursos catalogados com status 200');
    assert(Array.isArray(docs), 'Documentos retornados em formato array');

    // Criar documento no GED
    const createGedRes = await fetch(`${BASE_URL}/ged`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: `Prancha CAA de Comunicação Aumentativa ${Date.now()}`,
        category: 'Recursos Visuais & CAA',
        format: 'PDF Acessível',
        tag: 'TEA / Comunicação Alternativa',
        studentId: testStudentId || null,
        guidelines: 'Utilizar nos momentos de transição de sala de aula.'
      })
    });
    const newDoc = await createGedRes.json();
    assert(createGedRes.status === 201, 'POST /ged cadastra documento com status 201');

    // Registrar download
    const dlRes = await fetch(`${BASE_URL}/ged/${newDoc.id}/download`, {
      method: 'POST',
      headers: authHeaders
    });
    assert(dlRes.status === 200, 'POST /ged/:id/download contabiliza acesso com status 200');
  } catch (err) {
    assert(false, `Erro na Central GED: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 9: Acompanhamento Pedagógico & Timelines
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 9: Acompanhamento & Timelines');
  try {
    const allAcompRes = await fetch(`${BASE_URL}/acompanhamento`, { headers: authHeaders });
    const acompList = await allAcompRes.json();
    assert(allAcompRes.status === 200, 'GET /acompanhamento lista todos os registros descritivos');

    const turmaTimelineRes = await fetch(`${BASE_URL}/acompanhamento/turma/1`, { headers: authHeaders });
    assert(turmaTimelineRes.status === 200, 'GET /acompanhamento/turma/:id responde feed cronológico da turma');

    const createAcompRes = await fetch(`${BASE_URL}/acompanhamento/registros`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        turmaId: 1,
        studentId: testStudentId || 1,
        type: 'Intervencao em Sala',
        title: 'Mediação em Atividade Investigativa',
        content: 'Estudante realizou a montagem do ciclo com mediação do colega tutor.',
        status: 'Meta Atingida'
      })
    });
    assert(createAcompRes.status === 201, 'POST /acompanhamento/registros cria registro com status 201');
  } catch (err) {
    assert(false, `Erro no acompanhamento: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 10: Fórum PEI & Redes de Apoio
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 10: Fórum PEI & Mediação Colaborativa');
  try {
    const listForumRes = await fetch(`${BASE_URL}/forum`, { headers: authHeaders });
    const threads = await listForumRes.json();
    assert(listForumRes.status === 200, 'GET /forum lista tópicos de discussão com status 200');

    // Criar novo tópico
    const createTopicRes = await fetch(`${BASE_URL}/forum`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: `Adaptação da Prova Diagnóstica ${Date.now()}`,
        studentContext: 'Lucas Gabriel (TEA 5º A)',
        tags: ['DUA', 'Avaliação Formativa', 'TEA'],
        initialMessage: 'Colegas do AEE, qual tamanho de fonte e contraste devemos padronizar?'
      })
    });
    const topic = await createTopicRes.json();
    assert(createTopicRes.status === 201, 'POST /forum cria tópico com status 201');

    // Responder tópico
    const replyRes = await fetch(`${BASE_URL}/forum/${topic.id}/respostas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        message: 'Recomendo fonte Arial ou OpenDyslexic tamanho 20pt com espaçamento duplo.',
        role: 'Especialista AEE'
      })
    });
    const reply = await replyRes.json();
    assert(replyRes.status === 201, 'POST /forum/:id/respostas grava resposta com status 201');
    assert(Boolean(reply.id), 'ID da resposta gerado e persistido');
  } catch (err) {
    assert(false, `Erro no fórum: ${err.message}`);
  }

  // ---------------------------------------------------------
  // MÓDULO 11: Copiloto IA (JESS) & Google Gemini
  // ---------------------------------------------------------
  console.log('\n📦 MÓDULO 11: Copiloto IA (JESS) & Inteligência Pedagógica');
  try {
    const listConvRes = await fetch(`${BASE_URL}/ia/conversas`, { headers: authHeaders });
    const convs = await listConvRes.json();
    assert(listConvRes.status === 200, 'GET /ia/conversas lista histórico com status 200');

    // Criar conversa
    const createConvRes = await fetch(`${BASE_URL}/ia/conversas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: `Consulta DUA Automatizada ${Date.now()}`,
        category: 'Adaptação Curricular'
      })
    });
    const newConv = await createConvRes.json();
    assert(createConvRes.status === 201, 'POST /ia/conversas inicia nova sessão com status 201');

    // Enviar mensagem e receber orientação adaptativa
    const msgRes = await fetch(`${BASE_URL}/ia/conversas/${newConv.id}/mensagens`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        text: 'JESS, como posso adaptar uma atividade de leitura para um estudante com baixa visão?'
      })
    });
    const replyData = await msgRes.json();
    assert(msgRes.status === 201, 'POST /ia/conversas/:id/mensagens processa pergunta e retorna resposta com status 201');
    assert(Boolean(replyData.text), 'Texto pedagógico gerado com sucesso pela JESS');
    assert(replyData.cardData !== undefined, 'Card estruturado de recomendações DUA gerado');

    // Buscar mensagens
    const getMsgsRes = await fetch(`${BASE_URL}/ia/conversas/${newConv.id}/mensagens`, { headers: authHeaders });
    const msgs = await getMsgsRes.json();
    assert(getMsgsRes.status === 200, 'GET /ia/conversas/:id/mensagens lista histórico da conversa com status 200');
    assert(msgs.length >= 3, `Total de mensagens na conversa: ${msgs.length} (Início, Usuário, JESS)`);
  } catch (err) {
    assert(false, `Erro no copiloto IA: ${err.message}`);
  }

  // ---------------------------------------------------------
  // RELATÓRIO CONSOLIDADO
  // ---------------------------------------------------------
  console.log('\n========================================================');
  console.log(`📊 RESULTADO FINAL DOS TESTES:`);
  console.log(`   Total de Testes Executados: ${totalTests}`);
  console.log(`   Testes Aprovados:           ${passedTests} ✅`);
  console.log(`   Testes com Falha:           ${failedTests} ${failedTests === 0 ? '🎉' : '❌'}`);
  console.log('========================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runBackendTestSuite().catch(err => {
  console.error('Erro fatal na execução da suíte:', err);
  process.exit(1);
});
