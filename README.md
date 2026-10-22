# BÚSSOLA — Backend (`PlannerIA_TCC-back`)

API RESTful desenvolvida em **Node.js com TypeScript** para suportar a plataforma **BÚSSOLA**, integrando o frontend com o banco de dados relacional **MySQL 8.0+ (`bussola_db`)** e o copiloto pedagógico inteligente **JESS (Google Gemini)**.

---

## 📂 Estrutura

O código-fonte da API está localizado em [`apitcc/backend/`](./apitcc/backend):

```text
PlannerIA_TCC-back/
└── apitcc/
    └── backend/
        ├── scripts/      # Scripts utilitários de banco e suíte de testes da API
        ├── src/
        │   ├── config/       # Conexão MySQL e validação de variáveis de ambiente
        │   ├── middlewares/  # Autenticação JWT, auditoria LGPD e tratamento de erros
        │   ├── modules/      # Módulos de domínio (auth, dashboard, turmas, estudantes, score, planejamentos, ged, acompanhamento, forum, ia)
        │   ├── routes/       # Agregador de rotas (/api/v1)
        │   ├── app.ts        # Configuração do Express
        │   └── server.ts     # Ponto de entrada da aplicação
        ├── uploads/      # Diretórios de armazenamento local (ged, listas, temp)
        ├── .env.example  # Exemplo de variáveis de ambiente
        └── package.json
```

---

## ⚙️ Como Executar

### 1. Pré-requisitos
- **Node.js** 20+ instalado
- **MySQL Server** 8.0+ rodando localmente com o banco `bussola_db` criado

### 2. Configurar Variáveis de Ambiente
Acesse a pasta `apitcc/backend/` e crie o arquivo `.env` a partir do `.env.example`:

```bash
cd apitcc/backend
cp .env.example .env
```

Preencha suas credenciais no `.env`:
```ini
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha
DB_NAME=bussola_db
JWT_SECRET=bussola_secret_key_tcc_2026_super_segura
JWT_EXPIRES_IN=7d
GEMINI_API_KEY=sua_chave_gemini_opcional
UPLOAD_DIR=./uploads
MAX_FILE_SIZE_MB=15
```

### 3. Instalar Dependências e Executar
```bash
npm install
npm run dev
```

### 4. Build e Produção
```bash
npm run build
npm start
```

---

## 📡 Módulos e Endpoints Principais (`/api/v1`)

| Módulo | Prefixo de Rota | Responsabilidade |
| :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | Login com e-mail/senha, registro docente e sessão JWT |
| **Dashboard** | `/api/v1/dashboard` | KPIs de inclusão, planos recentes e alertas de adaptação |
| **Turmas** | `/api/v1/turmas` | Listagem, nova turma e importação de chamada (`.docx`/`.pdf`) |
| **Estudantes** | `/api/v1/estudantes` | Prontuário discente e cadastro com protocolo PEI |
| **Score** | `/api/v1/score` | Avaliação de notas (5/3/1) e eficácia de procedimentos/tecnologias |
| **Planejar** | `/api/v1/planejamentos` | Estúdio DUA, exercícios adaptados e pedidos AEE |
| **GED** | `/api/v1/ged` | Gestão Eletrônica de Documentos com upload multipart |
| **Timeline** | `/api/v1/acompanhamento` | Feed cronológico de intervenções de turmas e estudantes |
| **Fórum PEI** | `/api/v1/forum` | Tópicos e mensagens de mediação multiprofissional |
| **Copiloto JESS** | `/api/v1/ia` | Conversas interativas com a IA e geração de cartões pedagógicos DUA |
