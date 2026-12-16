# 🌹 La Rose · Escala Online

Sistema de gestão de escalas de trabalho para a **La Rose Hortifruti** — duas lojas, painel público para colaboradores e painel administrativo completo para o gestor.

🔗 **Produção:** [larose-escala.web.app](https://larose-escala.web.app)

---

## 📸 Telas do sistema

### Seleção de loja
![Seleção de loja](docs/login.png)

### Painel do colaborador
![Painel colaborador](docs/colaborador.png)

### Filtro por funcionário
![Filtro colaborador](docs/filtro-colaborador.png)

### Painel administrativo
![Painel administrativo](docs/admin.png)

---

## 🔄 Fluxo do sistema

![Fluxo do app](docs/fluxo-app.svg)

---

## ✨ Funcionalidades

### Painel do colaborador — público
- **Filtro por setor** (Operador · Reposição · Cozinha…) — o colaborador escolhe o setor dele e vê só aquela escala; a escolha fica lembrada no aparelho (se ele permitir)
- Seleção de loja a cada acesso (Entre Lagos · Itapoã Parque)
- Calendário mensal com nome e horário de cada turno
- Filtro por colaborador — resumo individual com total de turnos, folgas e dias livres
- **Mobile:** toque para expandir o dia e ver todos os horários
- Feriados nacionais e do DF com destaque vermelho
- Ausências com badges coloridos: 🏥 Atestado · ✈️ Férias · 📋 Licença · ⚠️ Falta · ⭐ Folga extra
- Exportar PDF com legenda completa e cores preservadas
- Responsivo: desktop, tablet e mobile (portrait + landscape)

### Painel administrativo — autenticado
- **Mobile-first com cara de app** — barra inferior (Escala · Equipe · Turnos · Meses · Mais), painéis que sobem de baixo, alvos de toque ≥ 44 px, instalável na tela inicial (PWA)
- **Montar escala no celular em 2 toques** — Passo 1: escolher quem / turno / folga / ausência · Passo 2: tocar no dia (um aviso fixo no topo guia o passo 2)
- **Feedback claro** — avisos verdes e vermelhos, estado "✓ Salvo 14:32 · já visível" ou "✕ Não salvou", confirmação antes de publicar, limpar mês, remover funcionário e sair
- **Guia "Como usar"** abre na primeira entrada no celular e fica em *Mais → Como usar este painel*
- **Setores** — cada funcionário tem um setor (criado na hora, sem mexer em código); o editor filtra por setor
- **Regra 5×2** (a partir de 16/12/2026) — alertas de 2 folgas por semana (rotativas) e máx. 5 dias trabalhados
- "Esqueci minha senha" na tela de login
- Login com e-mail e senha (Firebase Authentication)
- Gerenciamento independente por loja
- **Drag & drop** no desktop — arrastar funcionário ou turno para o dia
- **Tap de dois toques** no mobile — selecionar item e depois o dia
- Copiar dia para outro dia (substituir ou mesclar conteúdo)
- Copiar escala do mês anterior
- Padrão semanal — preencher semana inteira de uma vez
- Gerenciar turnos: criar, renomear e deletar com horários personalizados
- Gerenciar equipe: adicionar e remover funcionários com paleta de 12 cores
- Feriados detectados via BrasilAPI + feriados municipais do DF
- Alertas CLT automáticos: folga semanal, descanso mínimo 11h, domingos consecutivos
- Horas extras calculadas por funcionário no mês
- Rascunho salvo automaticamente — publicação manual
- Histórico de alterações com log antes/depois
- Arquivo de escalas anteriores com exportação PDF e CSV
- Troca de turno entre funcionários com registro
- Exportar PDF com cabeçalho, legenda e cores

---

## 🛠 Stack

| Camada | Tecnologia |
|---|---|
| Frontend | HTML5 · CSS3 · JavaScript ES Modules — sem frameworks |
| Autenticação | Firebase Authentication |
| Banco de dados | Cloud Firestore |
| Hospedagem | Firebase Hosting |
| Fontes | Plus Jakarta Sans (Google Fonts) |
| Feriados | [BrasilAPI](https://brasilapi.com.br) `feriados/v1/{ano}` |
| PWA | `manifest.json` + ícones SVG |

> **Pure vanilla** — sem Node.js runtime, sem bundler, sem build step. Deploy direto da pasta `public/`. Toda a lógica é JavaScript ES Modules nativo no browser.

---

## 📁 Estrutura de arquivos

```
ESCALA-ONLINE/
├── .firebase/                       # Cache do Firebase CLI — ignorado pelo Git
├── docs/                            # Screenshots e diagramas para o README
│   ├── login.png
│   ├── colaborador.png
│   ├── filtro-colaborador.png
│   ├── admin.png
│   ├── fluxo-app.svg
│   └── firestore-schema.svg
├── public/
│   ├── assets/
│   │   ├── icons/
│   │   └── images/
│   ├── css/
│   │   ├── main.css                 # Design system: tokens, reset, componentes
│   │   ├── index.css                # Estilos do painel público
│   │   ├── admin.css                # Estilos do painel administrativo (desktop)
│   │   ├── admin-mobile.css         # Camada mobile-first do admin + componentes novos
│   │   └── lgpd.css                 # Banner de cookies
│   ├── js/
│   │   ├── firebase-config.js       # ⚠️ NÃO commitar — credenciais + config das lojas
│   │   ├── firebase-config.example.js  # Template para novos ambientes
│   │   ├── setores.js               # Setores padrão (Operador, Reposição, Cozinha) + helper
│   │   ├── lgpd.js                  # Banner de cookies / consentimento (LGPD)
│   │   ├── app.js                   # Lógica do painel público
│   │   ├── admin.js                 # Lógica do painel administrativo
│   │   └── admin-ui.js              # Camada mobile do admin (barra inferior, painéis, ajuda, PWA)
│   ├── 404.html
│   ├── admin.html                   # Painel administrativo
│   ├── index.html                   # Painel do colaborador
│   ├── privacidade.html             # Política de Privacidade, Termos de Uso e Cookies
│   ├── sw.js                        # Service worker (rede primeiro; instalável)
│   ├── manifest.json                # PWA do painel público
│   └── manifest-admin.json          # PWA do admin
├── .gitignore
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
└── README.md
```

---

## 🔥 Esquema do Firestore

![Esquema Firestore](docs/firestore-schema.svg)

```
escalas_loja1/              # Escalas da Loja 1 — Entre Lagos
  {YYYY-MM}/                # ex: 2026-09
    days: {
      1: {
        shifts:   [{key: "amanda", time: "08:00–16:20"}]
        folgam:   ["italo"]
        ausencias:[{key: "gardenia", tipo: "atestado"}]
        type:     "holiday"   ← apenas em feriados
        label:    "Independência do Brasil"
      }
    }
    published: boolean
    updatedAt: string
    year: number
    month: number

escalas_loja2/              # Escalas da Loja 2 — Itapoã Parque
  (mesma estrutura)

historico_loja1/            # Log de alterações — Loja 1
historico_loja2/            # Log de alterações — Loja 2
  {auto-id}/
    ts: timestamp
    type: string
    before: object
    after: object

configuracoes/
  config_loja1              # Funcionários da Loja 1
  config_loja2              # Funcionários da Loja 2
    funcionarios: [{key, label, setor, bg, text, border}]

  turnos_loja1              # Turnos da Loja 1
  turnos_loja2              # Turnos da Loja 2
    turnos: [{label, value}]   ← value ex: "08:00–16:20"
```

---

## ⚙️ Como rodar localmente

### Pré-requisitos
- Navegador moderno (Chrome, Firefox, Safari, Edge)
- [Node.js](https://nodejs.org/) — para o Firebase CLI
- [Firebase CLI](https://firebase.google.com/docs/cli)

### Passo a passo

```bash
# 1. Clonar
git clone https://github.com/seu-usuario/escala-online.git
cd escala-online

# 2. Credenciais
cp public/js/firebase-config.example.js public/js/firebase-config.js
# Edite firebase-config.js com os dados do Firebase Console

# 3. Firebase CLI
npm install -g firebase-tools
firebase login

# 4. Rodar localmente
firebase serve --only hosting
# → http://localhost:5000
```

> ES Modules exigem servidor HTTP real — abrir via `file://` não funciona por CORS.

---

## 🚀 Deploy

```bash
firebase deploy
# Ou só o hosting:
firebase deploy --only hosting
```

| Painel | URL |
|---|---|
| Colaboradores | `https://larose-escala.web.app` |
| Administrativo | `https://larose-escala.web.app/admin.html` |

---

## 🔐 Firebase — configuração inicial

**1. Autenticação**
```
Firebase Console → Authentication → Sign-in method → E-mail/senha → Ativar
Authentication → Users → Add user → criar o gestor
```

**2. Firestore rules**
```bash
firebase deploy --only firestore:rules
```

As regras em `firestore.rules` garantem:
- Escalas **publicadas** têm leitura pública
- Toda **escrita** exige autenticação
- `configuracoes` tem leitura pública e escrita autenticada

**3. Restringir API Key** — [Google Cloud Console](https://console.cloud.google.com) → APIs e Serviços → Credenciais:
```
https://larose-escala.web.app/*
https://larose-escala.firebaseapp.com/*
```

---

## 👥 Lojas e funcionários padrão

| Loja | Cor | Funcionários |
|---|---|---|
| Loja 1 · Entre Lagos | Verde `#16a34a` | Michele Moreira, Rosanea, Rosilene, Ítalo |
| Loja 2 · Itapoã Parque | Azul `#2563eb` | Amanda, Maria Paula, Gardênia, Ygor |

> Funcionários são gerenciados pelo botão **Equipe** no admin — dados salvos no Firestore por loja, sobrepõem a configuração estática do `firebase-config.js`.

---

## 📋 Regras CLT monitoradas

| Regra | Valor atual |
|---|---|
| Descanso mínimo entre jornadas | 11 horas |
| Máximo de domingos consecutivos | 2 |
| **Escala 5×2 (a partir de 16/12/2026)** | **2 folgas por semana, em quaisquer dias; máx. 5 dias trabalhados** |
| Escala 6×1 (semanas anteriores) | 1 folga por semana |
| Base por turno para h. extra | 8h20 (500 min) antes de 16/12/2026 · 8h (480 min) depois |

- A semana que **começa antes** de 16/12 (ex.: 14–20/12) segue a regra antiga; a primeira semana cobrada em 5×2 é 21–27/12.
- Semanas incompletas nas pontas do mês (menos de 7 dias) seguem a regra antiga de "pelo menos 1 folga".
- Configurável no objeto `CLT` de `firebase-config.js`: `inicio5x2`, `folgasPorSemana5x2`, `baseTurnoMin5x2`.
- Os alertas são apoio à gestão e **não substituem** a análise da contabilidade ou do responsável legal.

---

## ⏱ Horários, turnos e avisos em tempo real

- **Horário manual** (popup ao escolher a pessoa e modal do dia): aceita `8:00-16:20`, `0800 1620`, `8h às 16h20`, texto colado. O sistema mostra a duração na hora e grava sempre como `HH:MM–HH:MM` (mesmo formato de antes — nenhum dado antigo muda).
- **Turnos**: botão **⚙ Gerenciar** (criar, renomear, editar horário, duplicar, excluir com confirmação). Excluir um turno não altera dias já montados (a escala guarda o horário, não uma referência ao turno).
- **Avisos** (não travam nada): horário não reconhecido, jornada > 10h, turnos sobrepostos no mesmo dia, descanso < 11h entre dias, regra 5x2. Aparecem em aviso na hora, ⚠ no calendário e no contador de alertas. Código em `js/horario.js` (leitura/validação) e `avisosTurno` / `runCltChecks` em `js/admin.js`.

## 🖨 Impressão / PDF

`css/print.css` (carregado só na impressão): **A4 paisagem, 1 folha**, em admin e painel público. A fonte se ajusta ao maior número de itens por dia (`data-pmax`) e há um último recurso para meses de 6 semanas muito cheios (`data-rows`).

## 📲 PWA e atualização segura

- `sw.js`: rede primeiro (cache só como reserva offline) e **versionado** — `VERSION` no topo. **A cada deploy, mude `VERSION`** (ex.: `2026-12-20.1`).
- Versão nova: aparece o aviso **"Nova versão disponível → Atualizar agora"** (`js/pwa.js`); a página nunca recarrega sozinha no meio de uma edição.
- `firebase.json`: HTML, JSON, JS e CSS com `Cache-Control: no-cache`. Ícones PNG 192/512/maskable + apple-touch-icon.

## 🏬 Loja desligada (Itapoã Parque) e links por setor

- `js/firebase-config.js`: a Loja 2 tem `ativa:false` — some do painel público e do admin, **sem apagar nenhum dado** do Firestore. Para reativar, troque para `ativa:true`.
- Com uma loja só, o painel público abre direto nela e o admin não mostra abas de loja.
- Painel público: na primeira visita o colaborador escolhe o **setor** e vê só a escala dele (lembrado neste aparelho se permitir cookies de preferência).
- Link por setor: `index.html?loja=loja1&setor=Cozinha` abre já no setor certo. Em **Compartilhar link da escala** há um link (e botão de WhatsApp) para cada setor.

## 👀 Visões do funcionário (Semana · Mês · Lista)

Painel público: abas **Semana** (padrão no celular: pessoas × dias, com folgas da semana), **Mês** (calendário) e **Lista** (dia a dia). Tocar em um dia abre uma folha com **todos** os detalhes (nome completo, horário, duração, folgas, ausências). Há aviso de "mais de uma visão" (uma vez) e aviso para virar o celular para a vertical quando está deitado. A visão fica lembrada se o colaborador permitir cookies de preferência. A impressão continua usando o calendário do mês em 1 folha.

## 📱 Admin no celular: editor por semana

Na tela **Escala** (celular/tablet) a montagem é por **semana**: cada linha uma pessoa, cada coluna um dia. **Toque na célula (+) → escolha turno, folga ou ausência** (ou digite outro horário) — 2 toques por dia, salva sozinho. Toque no dia (SEG, TER…) para feriado/copiar. A aba **Mês inteiro** mantém o fluxo antigo (calendário + bandeja). Na primeira entrada aparece um guia curto de 3 passos; o guia completo fica em Mais → Como usar. No PC nada mudou.

## 🧩 Setores

Cada funcionário tem um campo `setor` (texto). Os padrões são **Operador, Reposição e Cozinha** (`public/js/setores.js`); novos setores nascem em **Equipe → Setor → ➕ Novo setor…**. Quem não tem setor aparece como **Geral**.

- Painel público: o filtro **Meu setor** aparece quando há mais de um setor na escala.
- Admin: filtro **Setor** acima do calendário; a lista de funcionários é agrupada por setor.

---

## 👤 Dar acesso de gestor a outra pessoa

O admin usa o Firebase Authentication — não há cadastro dentro do app. Para autorizar alguém:

1. Firebase Console → **Authentication → Users → Add user** (e-mail + senha provisória).
2. Envie o link `…/admin.html`. A pessoa pode trocar a senha em **Esqueci minha senha**.
3. Para remover o acesso: desative ou exclua o usuário no mesmo painel.

> Hoje **todo usuário autenticado pode editar as duas lojas** (ver `firestore.rules`). Se cada gestor precisar de uma loja só, use *custom claims* e restrinja por `request.auth.token`.

---

## 🔒 LGPD

- Banner de cookies na primeira visita (público e admin): **Aceitar**, **Só o essencial** ou **Gerenciar**. A escolha fica em `localStorage` (`lr_lgpd`) e pode ser mudada em **Cookies** (rodapé).
- Sem cookies de publicidade ou rastreamento. "Preferências" = lembrar loja e setor no aparelho.
- `public/privacidade.html` traz Política de Privacidade, Termos de Uso e Cookies.
- ⚠️ Antes de publicar, preencha em `privacidade.html` os trechos marcados em amarelo (**razão social/CNPJ** e **e-mail do responsável**). O texto é um modelo e deve ser revisado por um advogado.
- O painel público mostra o **tipo** da ausência (ex.: "Atestado"). Isso pode revelar dado de saúde de um colega — avalie exibir só "Ausente" publicamente.

---

## 📄 Licença

Projeto privado — La Rose Hortifruti. Todos os direitos reservados.
