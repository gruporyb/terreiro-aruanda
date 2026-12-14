# Terreiro de Aruanda: O Jogo de Cartas

Jogo de cartas digital (React 18 + PixiJS v8 + Vite) com mão em leque e
arrastar e soltar.

## Como jogar

- Arraste uma carta da mão até a **gira** (a área central) para chamá-la.
- Cada carta custa **Axé** (número no círculo escuro). Ela causa **Ataque** (dano na demanda), dá
  **Defesa** (proteção só neste giro) e pode ter um **Passe**:
  - **Cura**: restaura Harmonia.
  - **Guia**: compra cartas.
  - **Descarrego**: reduz permanentemente o ataque da demanda.
- **Encerrar giro**: a demanda ataca (a proteção absorve parte do dano), você
  recebe mais Axé (até 6) e compra até 5 cartas.
- **Vitória:** a demanda chega a 0. **Derrota:** a Harmonia do terreiro chega a 0.
- Soltar a carta fora da gira, ou sem Axé suficiente, devolve-a à mão.

## Comandos

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm test         # testes unitários (Vitest)
npm run lint     # ESLint
npm run build    # build de produção
```

## Estrutura

```
src/
├── config/constants.js          # tela, cartas, mesa, mão, movimento e regras
├── data/cardCatalog.js          # catálogo das 12 cartas
├── utils/                       # math (lerp, clamp) e random (seed, shuffle)
├── game/
│   ├── rules/gameLogic.js       # regras PURAS: createGame, playCard, endTurn...
│   ├── handLayout.js            # leque da mão (função pura)
│   ├── CardMotion.js            # hover, arraste, pulso e fade (sem Pixi)
│   ├── CardView.js              # carta visual e interativa
│   ├── Hand.js                  # cria/organiza/remove as cartas da mão
│   ├── DragController.js        # arrastar e soltar (mouse e toque)
│   ├── DropZone.js              # a gira (área de soltar)
│   ├── Hud.js                   # Harmonia, demanda, Axé, mensagens
│   ├── GameOverlay.js           # vitória/derrota e reinício
│   ├── TerreiroScene.js         # orquestra estado + views
│   └── ui/                      # Button, createLabel
├── hooks/usePixiApp.js          # ciclo de vida do Pixi (init/destroy)
└── components/GameCanvas.jsx    # ponte React e Pixi
```

## Decisões de arquitetura

- **Regras separadas da renderização:** `gameLogic.js` é puro e testado; a cena
  só traduz entrada do jogador em chamadas a ele e redesenha.
- **Estado imutável:** cada ação devolve um novo estado.
- **Movimento testável:** `CardMotion` recebe tempo e devolve a pose.
- **Drag desacoplado:** `DragController` fala com o jogo apenas por callbacks.
- **Balanceamento em um lugar só:** custos, vida, ataque e Axé em
  `constants.js` e `cardCatalog.js`.

## Ícones e telas pequenas

Ataque, defesa e passe aparecem como **ícones** (espada, escudo e um ícone por
passe), com o valor em tamanho grande. A legenda fica em "Como jogar".

- **Fonte única dos ícones:** `config/icons.js` guarda os caminhos SVG. O Pixi
  os desenha (`createIcon`) e a legenda HTML os reutiliza (`IconLegend`).
- **Layout responsivo:** `config/layout.js` escolhe o tamanho lógico do canvas
  pela proporção da tela: *paisagem* (altura 540, largura 720–1000) ou *retrato*
  (largura 480, altura 760–900). Cada formato tem sua disposição de HUD, mesa,
  botão e mão. Tudo é função pura e testada.
- **Escala por CSS:** o canvas ocupa a tela mantendo a proporção; em tablets
  tudo aparece maior. A resolução interna acompanha a ampliação para manter a
  nitidez.
- **Girar o aparelho:** o canvas é recriado com o outro layout e a partida
  continua (o estado vive na `session`, fora do Pixi).
- **Toque:** arrastar bloqueia a rolagem apenas sobre o canvas
  (`touch-action: none`); botões têm pelo menos 48 px de altura lógica.

## Elementos da demanda

Ao iniciar a partida, a demanda recebe um elemento sorteado: **Fogo, Ar, Terra
ou Água** (aparece ao lado do nome, com a lista de quem ela teme e resiste).

- Contra uma demanda de **Fogo**: entidade de **Água** causa **+30%** de dano;
  entidade de **Terra** causa **metade**. Os demais elementos causam dano normal.
- Em todos os casos o resultado é **arredondado para baixo** (ex.: Água com 5 de
  ataque causa 6; Terra com 5 causa 2; Terra com 1 causa 0).
- O elemento só altera o **dano**; defesa e passe não mudam.
- As cartas mostram um selo **+30%** (verde) ou **½** (vermelho) conforme a
  demanda atual.

Para as outras demandas, o mesmo ciclo vale: **Água vence Fogo, Fogo vence
Terra, Terra vence Ar, Ar vence Água**. Quem vence a demanda causa +30%; quem a
demanda vence causa metade. Entidades de **Mata** são neutras. Tudo isso fica em
`game/rules/elements.js`.

## Cartas

São 20 entidades (2 cópias de cada no baralho): 8 novas, incluindo Caboclo Cobra
Coral, Zé Pelintra, Pombagira Sete Saias, Vovó Cambinda, Caboclo Arranca-Toco,
Erê Doum, Seu Marujo e Cigana Carmencita. O catálogo fica em
`data/cardCatalog.js` e os prompts de arte em `scripts/artPrompts.mjs`.

## Sacramentos e Demanda suprema

Cada **vitória** (não conta o tutorial) rende **1 sacramento**. Com **5**,
libera-se a **Demanda suprema**, um nível acima do Difícil e com chances bem
baixas de vitória. Ela continua liberada depois. O progresso fica salvo no
navegador (`localStorage`). Lógica pura em `game/progress.js`.

## Dificuldades

| Nível | Harmonia | Vida da demanda | Ataque inicial | Cresce por giro | Vitórias de um jogador automático* |
|---|---|---|---|---|---|
| Fácil | 32 | 50 | 6 | +2 | ~94% |
| Normal | 30 | 52 | 7 | +2 | ~61% |
| Difícil | 28 | 56 | 7 | +2 | ~31% |
| Demanda suprema | 26 | 58 | 8 | +2 | ~3% |

\* Simulação de 1.500 partidas com um jogador que sempre joga a carta de maior
valor por Axé, já considerando o elemento; pessoas costumam jogar melhor. Os
números ficam em `data/difficulties.js`.

## Efeitos e sons

- **Fim de cada giro** (sequência de ~1 s, com a entrada travada): a demanda
  ataca (clarão e partículas), a proteção reage ("Bloqueou N"), o dano atinge
  a Harmonia (tremor da tela), e um novo giro começa ("Giro N" e faíscas no Axé).
- Também há efeitos ao **jogar uma carta** (cor do elemento, dano, +30%/½, cura)
  e **confete** na vitória. Código em `game/effects/` (partículas e agendamento
  são puros e testados).
- **Sons sintetizados** (Web Audio, sem arquivos): pegar carta, jogar, elemento
  forte/fraco, ataque, bloqueio, cura, compra, novo giro, vitória, derrota,
  liberação da Demanda suprema e cliques. Botão **Som** liga/desliga (salvo).
  Definições em `game/audio/soundDefs.js`.

## Anúncios

Colunas de anúncio **nas laterais** em telas largas (>= 1100 px) e uma faixa
**só no rodapé** em celulares e tablets. O canvas desconta esse espaço, então
nada cobre o jogo. Por padrão aparecem espaços reservados "Publicidade"; para
ativar o Google AdSense, preencha `client` e os `slots` em `config/ads.js`.
Para desligar tudo, `enabled: false`.

> Antes de publicar com anúncios personalizados, é preciso um aviso/consentimento
> de cookies (LGPD) e seguir as políticas do AdSense. Isso não está incluído.

## Tutorial guiado (10 passos)

Jogado no próprio tabuleiro, com mão fixa e demanda de Fogo: objetivo, Axé,
ícones, jogar uma carta, **elementos**, defesa, encerrar o giro e passe de
cura. Contornos pulsantes mostram o que olhar ou tocar; nos passos de ação só a
jogada esperada é aceita. Texto e ordem em `game/tutorial/tutorialSteps.js`.

## Jogar online (duelo entre duas pessoas)

O modo online exige **login com o Google**. No menu, **Jogar online** coloca você
numa **fila virtual**; ao surgir outro jogador, vocês duelam: **um é o Terreiro e
o outro a Demanda** (sorteado).

**Etapas de uma partida**

1. **Escolha do Orixá** (30 s): cada um escolhe, em segredo, um Orixá. As escolhas só
   são reveladas quando os dois confirmam (quem não escolher recebe um sorteado).
2. **Troca de cartas** (30 s): cada um pode trocar **até 3 cartas**. Já dá para ver o
   Orixá do adversário e planejar. Quem não confirmar mantém a mão.
3. **Duelo**: **30 segundos por turno** (ao zerar, o turno passa sozinho).

**Os dois começam iguais**: mesma vida (30), mesmo Axé (3 na 1ª rodada, +1 por rodada
até 6) e baralhos de mesma composição (cada um com o seu, embaralhado). Cartas jogadas
atacam o adversário; a **Defesa** vira proteção até o início do seu próximo turno;
**Cura** restaura sua vida, **Guia** compra cartas e **Descarrego** tira proteção do
adversário antes do dano. A **Demanda joga primeiro**; como os papéis são sorteados,
essa vantagem se distribui ao acaso.

**Orixás: fortificação e fraqueza.** Cada Orixá representa um elemento e define a
**sua proteção**: as entidades do elemento que ele vence causam **metade** do dano em
você (fortificação); as do elemento que o vence causam **+30%** (fraqueza). Vale nos
dois sentidos e arredonda para baixo. Mata é neutra. As cartas mostram o selo
**+30%** ou **½** contra o Orixá do adversário.

| Orixá | Elemento | Resiste a | Teme |
|---|---|---|---|
| Iemanjá | Água | Fogo | Ar |
| Xangô | Fogo | Terra | Água |
| Iansã | Ar | Água | Terra |
| Obaluaiê | Terra | Ar | Fogo |

(O ciclo é: Água vence Fogo, Fogo vence Terra, Terra vence Ar, Ar vence Água.
Para ter mais Orixás, acrescente itens em `data/orixas.js`.)

Vence quem zerar a vida do outro **ou** quem ficar se o oponente desistir ou cair.
Cada vitória online também rende um **sacramento**.

## Pontos e ranking

| | Fórmula |
|---|---|
| **Vitória** | 10 fixos + 1 por vida restante (+3 se a vida estiver cheia) + 2 por rodada + 1 × vitórias consecutivas |
| **Derrota** | perde 10 fixos + 3 por rodada + 2 × derrotas consecutivas |

Como a fórmula foi interpretada (valores em `game/pvp/scoring.js`):

- **Vida** é a que o vencedor tem ao final; **rodadas** é a rodada em que a partida terminou.
- **Sequência conta a partida atual**: a 1ª vitória de uma sequência já vale 1 × 1.
- Os pontos **nunca ficam abaixo de zero**.
- **Desistir antes da rodada 2 anula a partida** (ninguém ganha nem perde), para que
  ninguém fabrique pontos desistindo logo no começo.
- Exemplo: vitória na rodada 2 com 30 de vida e 1ª vitória = 10 + 30 + 3 + 4 + 1 = **48**.

O **Ranking** (no menu, aberto a todos) mostra os 50 primeiros por pontos (desempate:
mais vitórias, depois menos partidas) e a sua posição, mesmo fora do topo. Ele exibe
só apelidos e números, nunca identificadores.

## Login com Google

1. No [Google Cloud Console](https://console.cloud.google.com/), vá em *APIs e serviços >
   Credenciais > Criar credenciais > ID do cliente OAuth* e escolha **Aplicativo da Web**
   (configure a tela de consentimento se pedido).
2. Em **Origens JavaScript autorizadas**, inclua `http://localhost:5173` e o domínio do site.
3. Use o **mesmo ID do cliente** no site (`VITE_GOOGLE_CLIENT_ID`) e no servidor (`GOOGLE_CLIENT_ID`).

Como funciona: o navegador recebe um token (JWT) do Google e o envia ao servidor, que
**verifica a assinatura (RS256) com as chaves públicas do Google**, o emissor, o seu ID
de cliente e a validade. Só então a conta vale. O servidor guarda apenas um
identificador, o **apelido** (começa com o seu primeiro nome; pode ser trocado no menu)
e os números do jogo, **nunca o e-mail**. O login fica só na aba do navegador e expira
com o token. Informe isso na política de privacidade do site (LGPD).

> Se o site definir o cabeçalho `Cross-Origin-Opener-Policy`, use `same-origin-allow-popups`,
> senão o pop-up do Google não consegue devolver o resultado.

**Sem Google, para desenvolver:** inicie o servidor com `ALLOW_DEV_LOGIN=1`; o menu
mostra "Entrar como convidado (teste local)" (só em `npm run dev`). O servidor
**recusa iniciar** com `NODE_ENV=production` e `ALLOW_DEV_LOGIN` juntos.

## Rodar localmente e publicar

```bash
npm install
ALLOW_DEV_LOGIN=1 npm run server   # servidor online em ws://localhost:8080/ws
npm run dev                        # o Vite repassa /ws para o servidor
```

| Variável | Onde | Para quê |
|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | build do site | ID do cliente OAuth (público) |
| `VITE_ONLINE_URL` | build do site | endereço do servidor, ex.: `wss://jogo.exemplo.com/ws` |
| `GOOGLE_CLIENT_ID` | servidor | o mesmo ID; sem ele o login do Google fica desativado |
| `ALLOWED_ORIGINS` | servidor | origens permitidas, separadas por vírgula. Vazio aceita qualquer uma |
| `DATA_FILE` | servidor | onde ficam jogadores e pontos (padrão `./data/jogadores.json`) |
| `PORT`, `HOST` | servidor | porta e interface (padrão 8080) |
| `ALLOW_DEV_LOGIN` | servidor | login de teste: **só em desenvolvimento** |

Use `wss://` em produção (proxy reverso repassando o WebSocket). O arquivo de dados é
gravado de forma atômica, e o servidor **recusa iniciar** se ele estiver corrompido (em
vez de apagá-lo): faça backup dele. `GET /health` informa conexões, fila, partidas e jogadores.

## Arquitetura do online

```
server/
├── index.js / createServer.js   # HTTP + WebSocket (biblioteca ws), variáveis de ambiente
├── gameServer.js                # conexões, login, fila, partidas e pontos (testável em memória)
├── auth/googleVerifier.js       # verificação do token do Google (RS256, node:crypto)
├── store/userStore.js           # jogadores e estatísticas (memória + arquivo JSON)
├── matchmaker.js                # fila virtual e sorteio dos papéis
├── match.js                     # partida autoritativa + relógios (Orixá, troca, turno)
├── protocol.js                  # mensagens e validação (compartilhado com o cliente)
└── wsTransport.js               # adaptador ws (origem, tamanho máximo, heartbeat)
src/game/pvp/                    # regras PURAS: duel.js, scoring.js, ranking.js, orixaInfo.js
src/auth/                        # login do Google no navegador (token, armazenamento)
src/online/                      # OnlineSession (WebSocket), estado puro e narração
src/game/online/                 # cena do duelo: HUD, Orixá, troca de cartas, cartas do adversário
src/screens/                     # menu, ranking e fluxo online
```

- **O servidor decide tudo.** O cliente só envia intenções (`orixa`, `mulligan`, `play`,
  `endTurn`); o Orixá e a mão do adversário **nunca** são enviados antes da hora.
- Toda mensagem é validada (tipo, formato e tamanho), há limite de mensagens por segundo,
  *heartbeat* para derrubar conexões fantasma e **uma partida por conta** por vez (a mesma
  conta não joga contra si mesma em duas abas).
- O relógio é injetável, então os testes avançam o tempo sem esperar.

**Limitações conhecidas**

- Sem reconexão: cair no meio da partida conta como desistência.
- Fila, partidas e pontos ficam em **um** processo (arquivo JSON); para vários servidores
  seria preciso um banco de dados.
- Nada impede duas pessoas de combinarem partidas (ou criarem várias contas) para subir
  no ranking. A anulação de desistências precoces só reduz o problema.
- Quem ficar sozinho na fila espera: não há oponente automático.

**Testes** (`npm test`): regras do duelo, pontuação, ranking, armazenamento (com arquivo
real), verificação do token (assinaturas forjadas, expiradas, algoritmo `none`...),
protocolo, fila, partidas com relógio falso, **servidor real com sockets reais** e
cliente real contra servidor real. Os testes de socket usam o `WebSocket` nativo do
Node 22+ (em versões anteriores são ignorados).
