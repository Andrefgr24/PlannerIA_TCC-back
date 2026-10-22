# Backend da Plataforma BÚSSOLA

API RESTful desenvolvida em **Node.js com TypeScript** para suportar a plataforma **BÚSSOLA (PlannerIA_TCC)**, integrando todas as telas do front-end com o banco de dados relacional **MySQL 8.0+ (`bussola_db`)** e o copiloto pedagógico inteligente **JESS (Google Gemini)**.

---

## 🚀 Como Executar

### 1. Pré-requisitos
- Node.js 20+ instalado
- MySQL Server 8.0+ rodando localmente com o schema `bussola_db` criado a partir de [`../../database/schema.sql`](../../database/schema.sql) e [`../../database/seeds.sql`](../../database/seeds.sql).

### 2. Configurar Variáveis de Ambiente
Verifique o arquivo `.env` na raiz desta pasta:
```ini
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha
DB_NAME=bussola_db
JWT_SECRET=bussola_secret_key_tcc_2026_super_segura
GEMINI_API_KEY=sua_chave_gemini_opcional
```

### 3. Rodar em Modo de Desenvolvimento
```powershell
npm run dev
```

### 4. Build e Produção
```powershell
npm run build
npm start
```

---

## 📡 Módulos e Endpoints Principais (`/api/v1`)

| Módulo | Prefixo de Rota | Responsabilidade |
| :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | Login com e-mail/senha, registro docente com áreas de atuação e sessão JWT |
| **Dashboard** | `/api/v1/dashboard` | KPIs de inclusão, planos recentes e alertas de adaptação |
| **Turmas** | `/api/v1/turmas` | Listagem com dados agregados, nova turma e importação de chamada (.docx/.pdf) |
| **Estudantes** | `/api/v1/estudantes` | Prontuário discente e cadastro atômico com protocolo PEI |
| **Score** | `/api/v1/score` | Avaliação de notas (5/3/1) e eficácia de procedimentos/tecnologias testadas |
| **Planejar** | `/api/v1/planejamentos` | Estúdio DUA com 5 momentos, exercícios adaptados e pedidos AEE |
| **GED** | `/api/v1/ged` | Gestão Eletrônica de Documentos com upload multipart e filtro discente |
| **Timeline** | `/api/v1/acompanhamento` | Feed cronológico de intervenções de turmas e estudantes |
| **Fórum PEI** | `/api/v1/forum` | Tópicos e mensagens de mediação multiprofissional |
| **Copiloto JESS** | `/api/v1/ia` | Conversas interativas com a IA e geração de cartões pedagógicos DUA |

---

## 🔒 Conformidade LGPD
Operações que envolvem prontuários e laudos discentes sensíveis são interceptadas e registradas automaticamente na tabela `auditoria_logs`.
