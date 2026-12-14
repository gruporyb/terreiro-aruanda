import { describe, expect, it } from "vitest";
import { PVP_RULES } from "../src/game/pvp/pvpRules.js";
import { createGoogleVerifier } from "./auth/googleVerifier.js";
import { createGameHttpServer } from "./createServer.js";
import { createTestIssuer } from "./testing/googleTokens.js";

const hasWebSocket = typeof WebSocket !== "undefined"; // Node 22+

/** Cliente de teste sobre o WebSocket nativo. */
function connect(port) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const messages = [];
    const waiters = new Set();
    let closeEvent = null;

    socket.onmessage = (event) => {
      messages.push(JSON.parse(event.data));
      waiters.forEach((waiter) => waiter.check());
    };
    socket.onclose = (event) => {
      closeEvent = event;
      waiters.forEach((waiter) => waiter.check());
    };
    socket.onerror = reject;

    const client = {
      messages,
      send: (message) => socket.send(typeof message === "string" ? message : JSON.stringify(message)),
      close: () => socket.close(),
      /** Espera uma mensagem que satisfaça o predicado. */
      waitFor(predicate, timeoutMs = 3000) {
        return new Promise((resolveWait, rejectWait) => {
          const timer = setTimeout(() => {
            waiters.delete(waiter);
            rejectWait(new Error("tempo esgotado esperando mensagem"));
          }, timeoutMs);
          const waiter = {
            check() {
              const found = messages.find(predicate);
              if (!found) return;
              clearTimeout(timer);
              waiters.delete(waiter);
              resolveWait(found);
            },
          };
          waiters.add(waiter);
          waiter.check();
        });
      },
      waitClosed: (timeoutMs = 3000) =>
        new Promise((resolveWait, rejectWait) => {
          if (closeEvent) return resolveWait(closeEvent.code);
          const timer = setTimeout(() => rejectWait(new Error("não fechou a tempo")), timeoutMs);
          const waiter = {
            check: () => {
              if (!closeEvent) return;
              clearTimeout(timer);
              waiters.delete(waiter);
              resolveWait(closeEvent.code);
            },
          };
          waiters.add(waiter);
        }),
    };
    socket.onopen = () => resolve(client);
  });
}

const isUpdate = (predicate) => (message) => message.type === "match.update" && predicate(message);
const ofType = (type) => (message) => message.type === type;

/** Login de teste + entrada na fila. */
async function loginAndQueue(client, name) {
  client.send({ type: "auth.dev", name });
  await client.waitFor(ofType("auth.ok"));
  client.send({ type: "queue.join", name });
}

/** Sobe o servidor, conecta dois jogadores logados e os coloca em partida. */
async function withMatch(run, gameOptions = {}) {
  const server = createGameHttpServer({ devLogin: true, ...gameOptions });
  const port = await server.listen(0, "127.0.0.1");
  const clients = [];
  try {
    const [first, second] = [await connect(port), await connect(port)];
    clients.push(first, second);
    await loginAndQueue(first, "Ana");
    await first.waitFor(ofType("queue"));
    await loginAndQueue(second, "Beto");

    const [foundA, foundB] = await Promise.all([first.waitFor(ofType("match.found")), second.waitFor(ofType("match.found"))]);
    const byRole = { [foundA.role]: first, [foundB.role]: second };
    await run({ port, server, first, second, foundA, foundB, terreiro: byRole.terreiro, demanda: byRole.demanda });
  } finally {
    clients.forEach((client) => client.close());
    await server.close();
  }
}

/** Escolhe os Orixás e confirma as mãos até o duelo começar. */
async function startDuel({ terreiro, demanda }) {
  terreiro.send({ type: "orixa", orixaId: "iemanja" });
  demanda.send({ type: "orixa", orixaId: "xango" });
  await terreiro.waitFor(isUpdate((m) => m.view.phase === "mulligan"));
  terreiro.send({ type: "mulligan", cardIds: [] });
  demanda.send({ type: "mulligan", cardIds: [] });
  await demanda.waitFor(isUpdate((m) => m.view.phase === "playing"));
}

describe("online de ponta a ponta (sockets reais)", () => {
  it("fila: dois jogadores logados são pareados, com papéis distintos e informações escondidas", async () => {
    if (!hasWebSocket) return;
    await withMatch(async ({ first, second, foundA, foundB }) => {
      expect(foundA.matchId).toBe(foundB.matchId);
      expect([foundA.role, foundB.role].sort()).toEqual(["demanda", "terreiro"]);
      expect(foundA.opponent.name).toBe("Beto");
      expect(foundB.opponent.name).toBe("Ana");

      const updateA = await first.waitFor(ofType("match.update"));
      const updateB = await second.waitFor(ofType("match.update"));
      expect(updateA.view.phase).toBe("orixa");
      expect(updateA.view.you.hand).toHaveLength(5);
      expect(updateA.view.you.life).toBe(updateB.view.you.life);
      expect(Object.hasOwn(updateA.view.opponent, "hand")).toBe(false);
      expect(JSON.stringify(updateA.view.opponent).includes('"cost"')).toBe(false);
    });
  });

  it("Orixá secreto até os dois escolherem; depois troca de cartas, jogada e passagem de turno", async () => {
    if (!hasWebSocket) return;
    await withMatch(async ({ terreiro, demanda }) => {
      terreiro.send({ type: "orixa", orixaId: "iemanja" });
      const waiting = await demanda.waitFor(isUpdate((m) => m.view.opponent.orixaChosen));
      expect(waiting.view.opponent.orixa).toBe(null); // ainda secreto
      expect(JSON.stringify(waiting).includes("iemanja")).toBe(false);

      demanda.send({ type: "orixa", orixaId: "xango" });
      const revealed = await terreiro.waitFor(isUpdate((m) => m.view.phase === "mulligan"));
      expect(revealed.view.opponent).toMatchObject({ orixa: "xango", element: "Fogo" });
      expect(revealed.view.you).toMatchObject({ orixa: "iemanja", element: "Água" });

      const hand = revealed.view.you.hand;
      terreiro.send({ type: "mulligan", cardIds: hand.slice(0, 3).map((c) => c.id) });
      const swapped = await terreiro.waitFor(isUpdate((m) => m.view.you.mulliganDone));
      expect(swapped.view.you.hand).toHaveLength(5);

      terreiro.send({ type: "mulligan", cardIds: [] });
      await terreiro.waitFor(ofType("error")); // já confirmou
      demanda.send({ type: "mulligan", cardIds: [] });

      const started = await demanda.waitFor(isUpdate((m) => m.view.phase === "playing"));
      expect(started.view.active).toBe("demanda");
      expect(started.view.timer.kind).toBe("turn");

      terreiro.send({ type: "play", cardId: started.view.you.hand[0].id });
      await terreiro.waitFor((m) => m.type === "error" && m.message === "Não é a sua vez.");

      const card = started.view.you.hand[0];
      demanda.send({ type: "play", cardId: card.id });
      const seen = await terreiro.waitFor(isUpdate((m) => m.events.some((e) => e.type === "cardPlayed")));
      expect(seen.events[0].card.id).toBe(card.id);

      demanda.send({ type: "endTurn" });
      const turn = await terreiro.waitFor(isUpdate((m) => m.view.active === "terreiro"));
      expect(turn.view.you.axe).toBe(PVP_RULES.startingAxe);
    });
  });

  it("os tempos acabam sozinhos: Orixá, troca de cartas e turno (relógio real, tempos curtos)", async () => {
    if (!hasWebSocket) return;
    const rules = { ...PVP_RULES, orixaMs: 100, mulliganMs: 100, turnMs: 150 };
    await withMatch(async ({ terreiro }) => {
      const started = await terreiro.waitFor(isUpdate((m) => m.view.phase === "playing"), 2000);
      expect(started.view.active).toBe("demanda");
      expect(started.view.you.orixa === null).toBe(false); // recebeu um Orixá sorteado

      const passed = await terreiro.waitFor(isUpdate((m) => m.view.active === "terreiro"), 2000);
      expect(passed.events[0]).toEqual({ type: "turnEnd", role: "demanda", reason: "timeout" });
    }, { rules });
  });

  it("desistir logo no começo anula a partida: nenhum ponto muda", async () => {
    if (!hasWebSocket) return;
    await withMatch(async ({ terreiro, demanda }) => {
      await demanda.waitFor(ofType("match.update"));
      terreiro.close();
      const result = await demanda.waitFor(ofType("match.result"));
      expect(result.outcome).toBe("void");
    });
  });

  it("desistir depois de algumas rodadas vale pontos e entra no ranking", async () => {
    if (!hasWebSocket) return;
    const rules = { ...PVP_RULES, orixaMs: 40, mulliganMs: 40, turnMs: 60 };
    await withMatch(async ({ first, terreiro, demanda }) => {
      const winnerName = demanda === first ? "Ana" : "Beto"; // os papéis são sorteados
      await demanda.waitFor(isUpdate((m) => m.view.round >= 2), 3000);
      terreiro.close();

      const result = await demanda.waitFor(ofType("match.result"));
      expect(result.outcome).toBe("win");
      expect(result.points).toBeGreaterThanOrEqual(48); // 10 + 30 + 3 + 2×rodadas + 1
      expect(result.rank).toBe(1);

      demanda.send({ type: "ranking.get" });
      const ranking = await demanda.waitFor(ofType("ranking"));
      expect(ranking.total).toBe(2);
      expect(ranking.entries[0]).toMatchObject({ rank: 1, name: winnerName, isMe: true, wins: 1 });
      expect(ranking.entries[1]).toMatchObject({ rank: 2, points: 0, losses: 1, isMe: false });
      expect(ranking.me.points).toBe(result.points);
    }, { rules });
  });

  it("login do Google de verdade (assinatura RS256): token válido entra; adulterado é recusado", async () => {
    if (!hasWebSocket) return;
    const issuer = createTestIssuer();
    const verifyToken = createGoogleVerifier({
      clientId: issuer.clientId,
      fetchKeys: async () => ({ keys: issuer.jwks.keys, ttlMs: 3_600_000 }),
    });
    const server = createGameHttpServer({ verifyToken });
    const port = await server.listen(0, "127.0.0.1");
    try {
      const client = await connect(port);
      const hello = await client.waitFor(ofType("hello"));
      expect(hello.auth).toEqual({ google: true, dev: false });

      client.send({ type: "queue.join" });
      expect((await client.waitFor(ofType("error"))).code).toBe("auth_required");

      // Adultera o PRIMEIRO caractere da assinatura (o último só carrega bits de preenchimento: trocá-lo pode não mudar nada).
      const [head, body, signature] = issuer.sign({ given_name: "Intruso" }).split(".");
      const forged = [head, body, (signature[0] === "A" ? "B" : "A") + signature.slice(1)].join(".");
      client.send({ type: "auth", credential: forged });
      expect((await client.waitFor(ofType("auth.error"))).code).toBe("bad_signature");

      client.send({ type: "auth", credential: issuer.sign({ sub: "42", given_name: "Maria" }) });
      const ok = await client.waitFor(ofType("auth.ok"));
      expect(ok.user).toMatchObject({ name: "Maria", points: 0, rank: null });

      client.send({ type: "queue.join" });
      expect((await client.waitFor(ofType("queue"))).status).toBe("waiting");
      client.close();
    } finally {
      await server.close();
    }
  });

  it("mensagens inválidas dão erro; mensagens demais derrubam a conexão", async () => {
    if (!hasWebSocket) return;
    const server = createGameHttpServer({ maxMessagesPerSecond: 8 });
    const port = await server.listen(0, "127.0.0.1");
    try {
      const client = await connect(port);
      await client.waitFor(ofType("hello"));
      client.send("isto não é json");
      expect((await client.waitFor(ofType("error"))).code).toBe("invalid_message");

      for (let i = 0; i < 20; i++) client.send({ type: "queue.leave" });
      expect(await client.waitClosed()).toBe(1008);
    } finally {
      await server.close();
    }
  });

  it("responde ao /health", async () => {
    if (!hasWebSocket) return;
    const server = createGameHttpServer();
    const port = await server.listen(0, "127.0.0.1");
    try {
      const body = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
      expect(body).toEqual({ status: "ok", connections: 0, queued: 0, matches: 0, players: 0 });
    } finally {
      await server.close();
    }
  });
});
