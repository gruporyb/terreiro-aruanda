import { describe, expect, it } from "vitest";
import { effectiveDamage } from "../src/game/rules/elements.js";
import { PVP_RULES } from "../src/game/pvp/pvpRules.js";
import { createSeededRandom } from "../src/utils/random.js";
import { AuthError } from "./auth/googleVerifier.js";
import { GameServer } from "./gameServer.js";
import { MemoryUserStore } from "./store/userStore.js";
import { createFakeScheduler, createFakeTransport } from "./testing/fakes.js";

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Servidor com relógio falso, armazenamento em memória e login de teste liberado. */
function createHarness(options = {}) {
  const scheduler = createFakeScheduler();
  const store = new MemoryUserStore();
  const server = new GameServer({ rng: createSeededRandom(5), scheduler, store, devLogin: true, ...options });
  const connect = (name) => {
    const transport = createFakeTransport();
    const connection = server.connect(transport);
    return { name, transport, connection, send: (message) => connection.receive(JSON.stringify(message)) };
  };
  return { scheduler, store, server, connect };
}

const login = (player) => player.send({ type: "auth.dev", name: player.name });

/** Dois jogadores logados e pareados (fase de escolha de Orixá). */
function startMatch(options = {}) {
  const harness = createHarness(options);
  const players = ["Ana", "Beto"].map((name) => harness.connect(name));
  players.forEach(login);
  players.forEach((p) => p.send({ type: "queue.join", name: p.name }));
  const byRole = Object.fromEntries(players.map((p) => [p.transport.last("match.found").role, p]));
  return { ...harness, players, terreiro: byRole.terreiro, demanda: byRole.demanda };
}

const viewOf = (player) => player.transport.last("match.update").view;
const pickOrixas = (match, terreiro = "xango", demanda = "xango") => {
  match.terreiro.send({ type: "orixa", orixaId: terreiro });
  match.demanda.send({ type: "orixa", orixaId: demanda });
};
const confirmMulligan = (match) => {
  match.terreiro.send({ type: "mulligan", cardIds: [] });
  match.demanda.send({ type: "mulligan", cardIds: [] });
};
const startDuel = (match, orixas = ["xango", "xango"]) => {
  pickOrixas(match, ...orixas);
  confirmMulligan(match);
};
/** Passa o turno dos dois até a rodada 2 (a Demanda abre). */
const reachRound2 = (match) => {
  match.demanda.send({ type: "endTurn" });
  match.terreiro.send({ type: "endTurn" });
};

describe("conexão e login", () => {
  it("envia as regras e os tipos de login aceitos ao conectar", () => {
    const { connect } = createHarness({ devLogin: false });
    const player = connect("x");
    const hello = player.transport.last("hello");
    expect(hello.rules).toMatchObject({ turnMs: PVP_RULES.turnMs, orixaMs: PVP_RULES.orixaMs, mulliganMax: 3 });
    expect(hello.auth).toEqual({ google: false, dev: false });
  });

  it("não entra na fila sem login", () => {
    const player = createHarness().connect("Ana");
    player.send({ type: "queue.join", name: "Ana" });
    expect(player.transport.last("error").code).toBe("auth_required");
  });

  it("login de teste: cria o cadastro e devolve o perfil", () => {
    const { connect, store } = createHarness();
    const player = connect("Ana");
    login(player);
    expect(player.transport.last("auth.ok").user).toMatchObject({ name: "Ana", points: 0, wins: 0, losses: 0, rank: null });
    expect(store.size).toBe(1);
  });

  it("login de teste vem desativado por padrão", () => {
    const player = createHarness({ devLogin: false }).connect("Ana");
    login(player);
    expect(player.transport.last("auth.error").code).toBe("dev_disabled");
    player.send({ type: "queue.join" });
    expect(player.transport.last("error").code).toBe("auth_required");
  });

  it("login do Google: token verificado vira perfil; o servidor guarda só o identificador e o apelido", async () => {
    const verifyToken = async (credential) => ({ id: "google:777", name: credential === "x".repeat(40) ? "Maria" : "?" });
    const { connect, store } = createHarness({ devLogin: false, verifyToken });
    const player = connect("qualquer");
    player.send({ type: "auth", credential: "x".repeat(40) });
    await flush();
    expect(player.transport.last("auth.ok").user.name).toBe("Maria");
    expect(store.get("google:777")).toMatchObject({ name: "Maria" });
    expect(Object.keys(store.get("google:777")).includes("email")).toBe(false);
  });

  it("login do Google recusado: mensagem clara para token expirado e genérica para os demais", async () => {
    const outcomes = [new AuthError("expired", "x"), new AuthError("bad_signature", "x"), new Error("falha qualquer")];
    const verifyToken = async () => { throw outcomes.shift(); };
    const { connect } = createHarness({ devLogin: false, verifyToken });
    const player = connect("a");
    for (let i = 0; i < 3; i++) { player.send({ type: "auth", credential: "y".repeat(40) }); await flush(); }
    const errors = player.transport.ofType("auth.error");
    expect(errors.map((e) => e.code)).toEqual(["expired", "bad_signature", "failed"]);
    expect(errors[0].message.includes("expirou")).toBe(true);
    expect(errors[1].message).toBe(errors[2].message); // não revela o motivo técnico
    player.send({ type: "queue.join" });
    expect(player.transport.last("error").code).toBe("auth_required");
  });

  it("sem verificador configurado, o login do Google fica indisponível", () => {
    const player = createHarness({ devLogin: false }).connect("a");
    player.send({ type: "auth", credential: "z".repeat(40) });
    expect(player.transport.last("auth.error").code).toBe("unavailable");
  });

  it("falhas de login em excesso derrubam a conexão", () => {
    const player = createHarness({ devLogin: false }).connect("a");
    for (let i = 0; i < 5; i++) login(player);
    expect(player.transport.closedWith).toBe(1008);
  });

  it("depois de logado, outra tentativa de login na mesma conexão é ignorada", () => {
    const { connect } = createHarness();
    const player = connect("Ana");
    login(player);
    player.send({ type: "auth.dev", name: "Outro" });
    expect(player.transport.ofType("auth.ok")).toHaveLength(1);
  });
});

describe("fila", () => {
  it("o primeiro jogador espera; sair da fila é possível; não entra duas vezes", () => {
    const { connect, server } = createHarness();
    const player = connect("Ana");
    login(player);

    player.send({ type: "queue.join", name: "Ana" });
    expect(player.transport.last("queue")).toMatchObject({ status: "waiting", waiting: 1 });
    expect(server.stats.queued).toBe(1);

    player.send({ type: "queue.join", name: "Ana" });
    expect(player.transport.last("error").code).toBe("already_active");

    player.send({ type: "queue.leave" });
    expect(player.transport.last("queue").status).toBe("left");
    expect(server.stats.queued).toBe(0);
  });

  it("fechar a conexão tira o jogador da fila e libera a conta", () => {
    const { connect, server } = createHarness();
    const first = connect("Ana");
    login(first);
    first.send({ type: "queue.join" });
    first.connection.close();
    expect(server.stats).toMatchObject({ queued: 0, connections: 0 });

    const again = connect("Ana");
    login(again);
    again.send({ type: "queue.join" });
    expect(again.transport.last("queue").status).toBe("waiting");
  });

  it("a mesma conta não joga contra si mesma em duas abas", () => {
    const { connect, server } = createHarness();
    const tabA = connect("Ana");
    const tabB = connect("Ana"); // mesma conta
    login(tabA);
    login(tabB);
    tabA.send({ type: "queue.join" });
    tabB.send({ type: "queue.join" });
    expect(tabB.transport.last("error").code).toBe("already_active");
    expect(server.stats.matches).toBe(0);
  });

  it("o apelido informado ao entrar na fila é salvo; sem apelido, mantém o salvo", () => {
    const { connect, store } = createHarness();
    const player = connect("Ana");
    login(player);
    player.send({ type: "queue.join", name: "Aninha" });
    expect(store.get("dev:ana").name).toBe("Aninha");
    player.send({ type: "queue.leave" });
    player.send({ type: "queue.join" });
    expect(store.get("dev:ana").name).toBe("Aninha");
  });
});

describe("pareamento", () => {
  it("o segundo jogador forma a partida: papéis distintos e nomes trocados", () => {
    const { players, terreiro, demanda, server } = startMatch();
    expect(terreiro.transport.last("match.found").matchId).toBe(demanda.transport.last("match.found").matchId);
    expect(terreiro.transport.last("match.found").opponent.name).toBe(demanda.name);
    expect(demanda.transport.last("match.found").opponent.name).toBe(terreiro.name);
    expect(terreiro === demanda).toBe(false);
    expect(server.stats).toMatchObject({ queued: 0, matches: 1, connections: 2 });
    expect(players.filter((p) => p.transport.last("queue") !== null)).toHaveLength(1);
  });

  it("começa na escolha de Orixá: os dois iguais, cada um vê só a própria mão", () => {
    const { terreiro, demanda } = startMatch();
    const [a, b] = [viewOf(terreiro), viewOf(demanda)];
    expect(a.phase).toBe("orixa");
    expect(a.you.life).toBe(b.you.life);
    expect(a.you.hand).toHaveLength(5);
    expect(a.opponent.handCount).toBe(5);
    expect(Object.hasOwn(a.opponent, "hand")).toBe(false);
    expect(a.timer).toMatchObject({ kind: "orixa", remainingMs: PVP_RULES.orixaMs });
  });
});

describe("escolha do Orixá", () => {
  it("a escolha é secreta até os dois confirmarem; então os dois são revelados", () => {
    const match = startMatch();
    match.terreiro.send({ type: "orixa", orixaId: "iemanja" });

    const seenByDemanda = JSON.stringify(match.demanda.transport.last("match.update"));
    expect(seenByDemanda.includes("iemanja")).toBe(false); // o Orixá do outro não vaza
    expect(viewOf(match.demanda).opponent.orixaChosen).toBe(true);
    expect(viewOf(match.terreiro).phase).toBe("orixa");

    match.demanda.send({ type: "orixa", orixaId: "xango" });
    for (const player of [match.terreiro, match.demanda]) {
      const update = player.transport.last("match.update");
      expect(update.view.phase).toBe("mulligan");
      expect(update.events[update.events.length - 1]).toEqual({ type: "orixaReveal", orixas: { terreiro: "iemanja", demanda: "xango" } });
    }
    expect(viewOf(match.terreiro).opponent).toMatchObject({ orixa: "xango", element: "Fogo" });
    expect(viewOf(match.terreiro).timer).toMatchObject({ kind: "mulligan", remainingMs: PVP_RULES.mulliganMs });
  });

  it("Orixá inválido, repetido ou troca de cartas antes da hora dão erro só a quem errou", () => {
    const match = startMatch();
    match.terreiro.send({ type: "orixa", orixaId: "zeus" });
    expect(match.terreiro.transport.last("error").message).toBe("Orixá inválido.");
    match.terreiro.send({ type: "mulligan", cardIds: [] });
    expect(match.terreiro.transport.last("error").message).toBe("Escolha o seu Orixá antes de trocar as cartas.");

    match.terreiro.send({ type: "orixa", orixaId: "iansa" });
    match.terreiro.send({ type: "orixa", orixaId: "xango" });
    expect(match.terreiro.transport.last("error").message).toBe("Você já escolheu o seu Orixá.");
    expect(match.demanda.transport.last("error")).toBe(null);
  });

  it("o relógio de 30 s da escolha sorteia o Orixá de quem não escolheu", () => {
    const match = startMatch();
    match.terreiro.send({ type: "orixa", orixaId: "obaluaie" });
    match.scheduler.advance(PVP_RULES.orixaMs);

    const view = viewOf(match.terreiro);
    expect(view.phase).toBe("mulligan");
    expect(view.you.orixa).toBe("obaluaie");
    expect(["iemanja", "xango", "iansa", "obaluaie"].includes(view.opponent.orixa)).toBe(true);
  });
});

describe("troca e turnos", () => {
  it("troca de cartas de um jogador; depois da confirmação dos dois o duelo começa", () => {
    const match = startMatch();
    pickOrixas(match);
    const ids = viewOf(match.terreiro).you.hand.slice(0, 3).map((c) => c.id);
    match.terreiro.send({ type: "mulligan", cardIds: ids });
    expect(viewOf(match.terreiro).you.mulliganDone).toBe(true);
    expect(viewOf(match.demanda).opponent.mulliganDone).toBe(true);
    expect(viewOf(match.terreiro).phase).toBe("mulligan");

    match.demanda.send({ type: "mulligan", cardIds: [] });
    const view = viewOf(match.terreiro);
    expect(view.phase).toBe("playing");
    expect(view.active).toBe("demanda");
    expect(view.timer).toMatchObject({ kind: "turn", remainingMs: PVP_RULES.turnMs });
  });

  it("recusa trocar mais de 3 cartas e avisa só quem errou", () => {
    const match = startMatch();
    pickOrixas(match);
    const ids = viewOf(match.terreiro).you.hand.slice(0, 4).map((c) => c.id);
    const before = match.demanda.transport.messages.length;
    match.terreiro.send({ type: "mulligan", cardIds: ids });
    expect(match.terreiro.transport.last("error").code).toBe("invalid_action");
    expect(match.demanda.transport.messages.length).toBe(before);
  });

  it("o relógio de 30 s passa o turno sozinho", () => {
    const match = startMatch();
    startDuel(match);
    match.scheduler.advance(PVP_RULES.turnMs - 1);
    expect(viewOf(match.terreiro).active).toBe("demanda");
    match.scheduler.advance(1);

    const update = match.terreiro.transport.last("match.update");
    expect(update.view.active).toBe("terreiro");
    expect(update.events[0]).toEqual({ type: "turnEnd", role: "demanda", reason: "timeout" });
    expect(update.view.timer.remainingMs).toBe(PVP_RULES.turnMs);
  });

  it("o tempo da troca de cartas também acaba (mantém as mãos)", () => {
    const match = startMatch();
    pickOrixas(match);
    match.scheduler.advance(PVP_RULES.mulliganMs);
    expect(viewOf(match.terreiro).phase).toBe("playing");
  });

  it("o relógio corre enquanto se joga: jogar não dá tempo extra", () => {
    const match = startMatch();
    startDuel(match);
    match.scheduler.advance(10_000);
    match.demanda.send({ type: "play", cardId: viewOf(match.demanda).you.hand[0].id });
    expect(viewOf(match.demanda).timer.remainingMs).toBe(PVP_RULES.turnMs - 10_000);
  });

  it("jogar uma carta avisa os dois; fora da vez só dá erro a quem tentou", () => {
    const match = startMatch();
    startDuel(match);
    const card = viewOf(match.demanda).you.hand[0];

    match.terreiro.send({ type: "play", cardId: viewOf(match.terreiro).you.hand[0].id });
    expect(match.terreiro.transport.last("error").message).toBe("Não é a sua vez.");

    match.demanda.send({ type: "play", cardId: card.id });
    for (const player of [match.terreiro, match.demanda]) {
      const update = player.transport.last("match.update");
      expect(update.events[0]).toMatchObject({ type: "cardPlayed", role: "demanda" });
      expect(update.events[0].card.id).toBe(card.id);
    }
  });

  it("encerrar o turno passa a vez", () => {
    const match = startMatch();
    startDuel(match);
    match.demanda.send({ type: "endTurn" });
    expect(viewOf(match.terreiro).active).toBe("terreiro");
  });
});

describe("fim da partida e pontos", () => {
  it("desistir depois da rodada 1 vale pontos: o vencedor ganha pela fórmula; o desistente perde (piso em 0)", () => {
    const match = startMatch();
    startDuel(match);
    reachRound2(match);
    expect(viewOf(match.demanda).round).toBe(2);
    match.terreiro.connection.close();

    const win = match.demanda.transport.last("match.result");
    // vencedor com vida cheia (30): 10 + 30 + 3 + 2×2 rodadas + 1×1 vitória = 48
    expect(win).toMatchObject({ outcome: "win", delta: 48, points: 48, rank: 1, streak: { type: "win", count: 1 } });
    expect(win.parts.map((p) => p.id)).toEqual(["base", "life", "fullLife", "rounds", "streak"]);
    expect(match.demanda.transport.last("match.update").view.winner).toBe("you");

    const loserId = `dev:${match.terreiro.name.toLowerCase()}`;
    expect(match.store.get(loserId)).toMatchObject({ points: 0, losses: 1, lossStreak: 1, matches: 1 });
    expect(match.server.stats.matches).toBe(0);
  });

  it("desistir logo no começo (antes da rodada 2) ou antes do duelo anula a partida", () => {
    const early = startMatch();
    startDuel(early);
    early.terreiro.connection.close(); // rodada 1
    expect(early.demanda.transport.last("match.result").outcome).toBe("void");
    expect(early.store.get(`dev:${early.demanda.name.toLowerCase()}`).matches).toBe(0);

    const beforeDuel = startMatch();
    beforeDuel.demanda.connection.close(); // ainda na escolha de Orixá
    expect(beforeDuel.terreiro.transport.last("match.result").outcome).toBe("void");
  });

  it("vitória por vida: os dois recebem o resultado; vida cheia rende o bônus", () => {
    const match = startMatch({ rules: { ...PVP_RULES, maxLife: 1 } });
    startDuel(match, ["xango", "xango"]); // o Terreiro é Fogo
    const card = viewOf(match.demanda).you.hand.find((c) => c.cost <= 3 && effectiveDamage(c.power, c.element, "Fogo") >= 1);
    match.demanda.send({ type: "play", cardId: card.id });

    expect(viewOf(match.demanda).phase).toBe("ended");
    const win = match.demanda.transport.last("match.result");
    // 10 fixos + 1 de vida + 3 de vida cheia + 1 rodada × 2 + 1 vitória = 17
    expect(win).toMatchObject({ outcome: "win", delta: 17, points: 17 });
    const loss = match.terreiro.transport.last("match.result");
    expect(loss).toMatchObject({ outcome: "loss", delta: 0, formulaDelta: -15, points: 0 }); // -(10 + 3×1 + 2×1), piso em 0
    expect(win.rank).toBe(1);
    expect(loss.rank).toBe(2);
  });

  it("depois do fim, as duas contas ficam livres para jogar de novo", () => {
    const match = startMatch();
    startDuel(match);
    reachRound2(match);
    match.terreiro.connection.close();
    match.demanda.send({ type: "queue.join" });
    expect(match.demanda.transport.last("queue").status).toBe("waiting");

    const relogio = match.scheduler;
    const count = match.demanda.transport.messages.length;
    relogio.advance(120_000);
    expect(match.demanda.transport.messages.length).toBe(count);
  });

  it("não se entra na fila durante uma partida", () => {
    const match = startMatch();
    match.terreiro.send({ type: "queue.join", name: "x" });
    expect(match.terreiro.transport.last("error").code).toBe("already_in_match");
  });
});

describe("ranking", () => {
  it("lista quem já jogou, marca a própria linha e não expõe identificadores", () => {
    const match = startMatch();
    startDuel(match);
    reachRound2(match);
    match.terreiro.connection.close();

    match.demanda.send({ type: "ranking.get" });
    const ranking = match.demanda.transport.last("ranking");
    expect(ranking.total).toBe(2);
    expect(ranking.entries[0]).toMatchObject({ rank: 1, name: match.demanda.name, points: 48, wins: 1, isMe: true });
    expect(ranking.me.rank).toBe(1);
    expect(JSON.stringify(ranking).includes("dev:")).toBe(false);
  });

  it("quem não fez login também vê o ranking (sem a própria linha)", () => {
    const harness = createHarness();
    const visitor = harness.connect("visitante");
    visitor.send({ type: "ranking.get" });
    expect(visitor.transport.last("ranking")).toMatchObject({ entries: [], me: null, total: 0 });
  });

  it("o perfil do login mostra a posição atual", () => {
    const match = startMatch();
    startDuel(match);
    reachRound2(match);
    match.terreiro.connection.close();

    const again = match.connect(match.demanda.name);
    login(again);
    expect(again.transport.last("auth.ok").user).toMatchObject({ points: 48, wins: 1, winStreak: 1, rank: 1 });
  });
});

describe("robustez", () => {
  it("mensagens inválidas dão erro sem derrubar a conexão", () => {
    const player = createHarness().connect("x");
    player.connection.receive("lixo");
    player.connection.receive(JSON.stringify({ type: "hackear" }));
    expect(player.transport.ofType("error").map((e) => e.code)).toEqual(["invalid_message", "invalid_message"]);
    expect(player.transport.closedWith).toBe(null);
  });

  it("ações de partida sem estar em uma partida são recusadas", () => {
    const player = createHarness().connect("x");
    player.send({ type: "play", cardId: "x" });
    player.send({ type: "orixa", orixaId: "xango" });
    expect(player.transport.ofType("error").map((e) => e.code)).toEqual(["not_in_match", "not_in_match"]);
  });

  it("fecha a conexão que manda mensagens demais; o limite renova com o tempo", () => {
    const { connect, scheduler } = createHarness({ maxMessagesPerSecond: 5 });
    const calm = connect("a");
    for (let i = 0; i < 5; i++) calm.send({ type: "queue.leave" });
    scheduler.advance(1500);
    for (let i = 0; i < 5; i++) calm.send({ type: "queue.leave" });
    expect(calm.transport.closedWith).toBe(null);

    const spammer = connect("b");
    for (let i = 0; i < 6; i++) spammer.send({ type: "queue.leave" });
    expect(spammer.transport.closedWith).toBe(1008);
  });
});
