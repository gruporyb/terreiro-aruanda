import { describe, expect, it } from "vitest";
import { createGameHttpServer } from "../../server/createServer.js";
import { OnlineSession } from "./OnlineSession.js";
import { ONLINE_STATUS } from "./onlineState.js";

const hasWebSocket = typeof WebSocket !== "undefined"; // Node 22+

/** Espera o estado da sessão satisfazer o predicado. */
function until(session, predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    if (predicate(session.state)) return resolve(session.state);
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`tempo esgotado (estado: ${session.state.status})`));
    }, timeoutMs);
    const unsubscribe = session.subscribe((state) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      unsubscribe();
      resolve(state);
    });
  });
}

async function withServer(run, options = {}) {
  const server = createGameHttpServer({ devLogin: true, ...options });
  const port = await server.listen(0, "127.0.0.1");
  const sessions = [];
  const open = async () => {
    const session = new OnlineSession({ url: `ws://127.0.0.1:${port}/ws` });
    sessions.push(session);
    session.connect();
    await until(session, (s) => s.status === ONLINE_STATUS.CONNECTED);
    return session;
  };
  /** Abre a sessão, faz o login de teste e entra na fila. */
  const enter = async (name) => {
    const session = await open();
    session.authenticateWith({ kind: "dev", name });
    await until(session, (s) => s.user);
    session.joinQueue(name);
    return session;
  };
  try {
    await run({ open, enter, port });
  } finally {
    sessions.forEach((session) => session.close());
    await server.close();
  }
}

describe("OnlineSession contra o servidor real", () => {
  it("conecta, faz login, entra na fila, é pareada e recebe a visão da partida", async () => {
    if (!hasWebSocket) return;
    await withServer(async ({ enter }) => {
      const a = await enter("Ana");
      expect(a.state.user).toMatchObject({ name: "Ana", points: 0 });
      expect(a.state.capabilities).toEqual({ google: false, dev: true });
      await until(a, (s) => s.status === ONLINE_STATUS.QUEUED);

      const b = await enter("Beto");
      const [stateA, stateB] = await Promise.all([
        until(a, (s) => s.status === ONLINE_STATUS.MATCHED && s.view),
        until(b, (s) => s.status === ONLINE_STATUS.MATCHED && s.view),
      ]);
      expect([stateA.role, stateB.role].sort()).toEqual(["demanda", "terreiro"]);
      expect(stateA.opponentName).toBe("Beto");
      expect(stateA.view.phase).toBe("orixa");
      expect(a.viewReceivedAt).toBeGreaterThan(0);
    });
  });

  it("sem login não se entra na fila; login recusado vira erro de autenticação", async () => {
    if (!hasWebSocket) return;
    await withServer(async ({ open }) => {
      const session = await open();
      session.joinQueue("Ana");
      const state = await until(session, (s) => s.error);
      expect(state.error.code).toBe("auth_required");

      session.authenticate("token-que-nao-vale-nada-123");
      const failed = await until(session, (s) => s.authError);
      expect(failed.authError.code).toBe("unavailable"); // este servidor não tem o Google configurado
      expect(failed.user).toBe(null);
    });
  });

  it("joga uma partida curta: Orixá, troca, jogada, turno e desistência (anulada no início)", async () => {
    if (!hasWebSocket) return;
    await withServer(async ({ enter }) => {
      const a = await enter("Ana");
      await until(a, (s) => s.status === ONLINE_STATUS.QUEUED);
      const b = await enter("Beto");
      await Promise.all([a, b].map((s) => until(s, (st) => st.status === ONLINE_STATUS.MATCHED && st.view)));

      const demanda = a.state.role === "demanda" ? a : b;
      const terreiro = demanda === a ? b : a;

      // Orixá secreto até os dois escolherem
      terreiro.chooseOrixa("iemanja");
      await until(demanda, (s) => s.view.opponent.orixaChosen);
      expect(demanda.state.view.opponent.orixa).toBe(null);
      demanda.chooseOrixa("xango");
      await Promise.all([a, b].map((s) => until(s, (st) => st.view.phase === "mulligan")));
      expect(terreiro.state.view.opponent).toMatchObject({ orixa: "xango", element: "Fogo" });

      // troca (até 3) e confirmação
      terreiro.mulligan(terreiro.state.view.you.hand.slice(0, 2).map((c) => c.id));
      demanda.mulligan([]);
      await Promise.all([a, b].map((s) => until(s, (st) => st.view.phase === "playing")));

      // a Demanda joga; o Terreiro acompanha pelos eventos
      const events = [];
      terreiro.subscribe((_state, list) => events.push(...list));
      const card = demanda.state.view.you.hand[0];
      demanda.play(card.id);
      await until(terreiro, () => events.some((e) => e.type === "cardPlayed"));
      expect(events.find((e) => e.type === "cardPlayed").card.id).toBe(card.id);

      demanda.endTurn();
      await until(terreiro, (s) => s.view.active === "terreiro");

      // desistência na rodada 1: partida anulada
      terreiro.close();
      const ended = await until(demanda, (s) => s.status === ONLINE_STATUS.ENDED && s.matchResult);
      expect(ended.view.winner).toBe("you");
      expect(ended.matchResult.outcome).toBe("void");

      // jogar de novo: volta a "fila" sem restos da partida anterior, mas continua logado
      demanda.joinQueue();
      expect(demanda.state).toMatchObject({ view: null, matchResult: null, user: { name: demanda === a ? "Ana" : "Beto" } });
      await until(demanda, (s) => s.status === ONLINE_STATUS.QUEUED);
    });
  });

  it("pede o ranking (vazio no começo), mesmo sem estar em partida", async () => {
    if (!hasWebSocket) return;
    await withServer(async ({ open }) => {
      const session = await open();
      session.requestRanking();
      const state = await until(session, (s) => s.ranking);
      expect(state.ranking).toEqual({ entries: [], me: null, total: 0 });
    });
  });

  it("falha de conexão vira estado 'closed' com mensagem", async () => {
    if (!hasWebSocket) return;
    const session = new OnlineSession({ url: "ws://127.0.0.1:1/ws" }); // porta sem servidor
    session.connect();
    const state = await until(session, (s) => s.status === ONLINE_STATUS.CLOSED);
    expect(state.error.code).toBe("disconnected");
    session.close();
  });

  it("enviar sem conexão aberta não faz nada (nem dá erro)", () => {
    const session = new OnlineSession({ url: "ws://x/ws", createSocket: () => ({ readyState: 0, close() {} }) });
    session.connect();
    session.play("x");
    session.endTurn();
    session.chooseOrixa("xango");
    session.requestRanking();
    expect(session.state.status).toBe(ONLINE_STATUS.CONNECTING);
  });
});
