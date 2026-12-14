import { PVP_RULES, ROLE, publicRules } from "../src/game/pvp/pvpRules.js";
import { isMatchScorable } from "../src/game/pvp/scoring.js";
import { Match } from "./match.js";
import { Matchmaker } from "./matchmaker.js";
import { CLIENT, SERVER, parseClientMessage } from "./protocol.js";
import { realScheduler } from "./scheduler.js";
import { MemoryUserStore } from "./store/userStore.js";

const RATE_WINDOW_MS = 1000;
const POLICY_VIOLATION = 1008;
const MAX_AUTH_FAILURES = 5;
const RANKING_LIMIT = 50;
const ROLES = Object.values(ROLE);

const AUTH_MESSAGES = Object.freeze({
  expired: "Seu login expirou. Entre novamente com o Google.",
  unavailable: "O login do Google não está configurado neste servidor.",
  dev_disabled: "O login de teste está desativado neste servidor.",
});
const AUTH_FALLBACK_MESSAGE = "Não foi possível confirmar o login do Google.";

/**
 * Orquestra conexões, login, fila, partidas e pontuação. Não conhece
 * WebSocket: cada conexão é um "transporte" com `send(texto)` e
 * `close(código, motivo)`, o que permite testar tudo em memória.
 */
export class GameServer {
  #rng;
  #scheduler;
  #rules;
  #maxMessagesPerSecond;
  #store;
  #verifyToken;
  #devLogin;
  #matchmaker;
  #matches = new Set();
  /** Ids de jogadores na fila ou em partida: impede jogar contra si mesmo em duas abas. */
  #activeUsers = new Set();
  #connections = 0;
  #nextId = 1;

  /**
   * @param {object} [options]
   * @param {object} [options.store] cadastro/estatísticas (padrão: em memória)
   * @param {(credential: string) => Promise<{ id: string, name: string }>} [options.verifyToken]
   *   verifica o token do Google; sem ele, o login do Google fica indisponível
   * @param {boolean} [options.devLogin] aceita login de teste (NUNCA em produção)
   */
  constructor({
    rng = Math.random,
    scheduler = realScheduler,
    rules = PVP_RULES,
    maxMessagesPerSecond = 30,
    store = new MemoryUserStore(),
    verifyToken = null,
    devLogin = false,
  } = {}) {
    this.#rng = rng;
    this.#scheduler = scheduler;
    this.#rules = rules;
    this.#maxMessagesPerSecond = maxMessagesPerSecond;
    this.#store = store;
    this.#verifyToken = verifyToken;
    this.#devLogin = devLogin;
    this.#matchmaker = new Matchmaker({ rng, onMatch: (pair) => this.#startMatch(pair) });
  }

  get stats() {
    return {
      connections: this.#connections,
      queued: this.#matchmaker.size,
      matches: this.#matches.size,
      players: this.#store.size,
    };
  }

  /**
   * Registra uma nova conexão.
   * @param {{ send: (text: string) => void, close: (code?: number, reason?: string) => void }} transport
   * @returns {{ receive: (raw: string) => void, close: () => void }} funções para o transporte chamar
   */
  connect(transport) {
    const player = {
      id: `c${this.#nextId++}`,
      name: "Jogador",
      user: null,
      match: null,
      closed: false,
      authPending: false,
      authFailures: 0,
      recentMessages: [],
      send: (type, payload = {}) => transport.send(JSON.stringify({ type, ...payload })),
      disconnect: (code, reason) => transport.close(code, reason),
    };
    this.#connections++;
    player.send(SERVER.HELLO, {
      rules: publicRules(this.#rules),
      auth: { google: Boolean(this.#verifyToken), dev: this.#devLogin },
    });

    return {
      receive: (raw) => {
        if (player.closed) return;
        if (this.#isRateLimited(player)) {
          player.disconnect(POLICY_VIOLATION, "Mensagens demais.");
          return;
        }
        this.#handle(player, raw);
      },
      close: () => this.#close(player),
    };
  }

  #close(player) {
    if (player.closed) return;
    player.closed = true;
    this.#connections--;
    this.#leaveQueue(player);
    player.match?.disconnect(player);
    player.match = null;
  }

  #isRateLimited(player) {
    const now = this.#scheduler.now();
    player.recentMessages = player.recentMessages.filter((at) => now - at < RATE_WINDOW_MS);
    player.recentMessages.push(now);
    return player.recentMessages.length > this.#maxMessagesPerSecond;
  }

  #error(player, code, message) {
    player.send(SERVER.ERROR, { code, message });
  }

  #handle(player, raw) {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) return this.#error(player, "invalid_message", parsed.error);
    const { message } = parsed;

    switch (message.type) {
      case CLIENT.AUTH:
        return this.#authenticateWithGoogle(player, message.credential);
      case CLIENT.AUTH_DEV:
        return this.#authenticateForTests(player, message.name);
      case CLIENT.RANKING:
        return this.#sendRanking(player);
      case CLIENT.QUEUE_JOIN:
        return this.#joinQueue(player, message.name);
      case CLIENT.QUEUE_LEAVE:
        this.#leaveQueue(player);
        return player.send(SERVER.QUEUE, { status: "left" });
      default:
        if (!player.match) return this.#error(player, "not_in_match", "Você não está em uma partida.");
        return player.match.receive(player, message);
    }
  }

  // ------------------------------------------------------------ login

  async #authenticateWithGoogle(player, credential) {
    if (!this.#verifyToken) return this.#rejectAuth(player, "unavailable");
    if (player.authPending || player.user) return;

    player.authPending = true;
    try {
      const identity = await this.#verifyToken(credential);
      if (!player.closed) this.#completeAuth(player, identity);
    } catch (error) {
      if (!player.closed) this.#rejectAuth(player, error.code ?? "failed");
    } finally {
      player.authPending = false;
    }
  }

  /** Login de teste, para desenvolver sem o Google. Só funciona se o servidor permitir. */
  #authenticateForTests(player, name) {
    if (!this.#devLogin) return this.#rejectAuth(player, "dev_disabled");
    if (player.user) return;
    this.#completeAuth(player, { id: `dev:${name.toLowerCase()}`, name });
  }

  #completeAuth(player, identity) {
    const record = this.#store.getOrCreate(identity.id, identity.name);
    player.user = { id: record.id };
    player.name = record.name;
    player.send(SERVER.AUTH_OK, { user: this.#profile(record.id) });
  }

  #rejectAuth(player, code) {
    player.authFailures++;
    player.send(SERVER.AUTH_ERROR, { code, message: AUTH_MESSAGES[code] ?? AUTH_FALLBACK_MESSAGE });
    if (player.authFailures >= MAX_AUTH_FAILURES) player.disconnect(POLICY_VIOLATION, "Falhas de login demais.");
  }

  #profile(userId) {
    const { name, points, wins, losses, winStreak, lossStreak } = this.#store.get(userId);
    return { name, points, wins, losses, winStreak, lossStreak, rank: this.#store.rankOf(userId) };
  }

  #sendRanking(player) {
    const ranking = this.#store.ranking({ limit: RANKING_LIMIT, userId: player.user?.id ?? null });
    player.send(SERVER.RANKING, ranking);
  }

  // ------------------------------------------------------------ fila e partidas

  #joinQueue(player, name) {
    if (!player.user) return this.#error(player, "auth_required", "Entre com o Google para jogar online.");
    if (player.match) return this.#error(player, "already_in_match", "Você já está em uma partida.");
    if (this.#activeUsers.has(player.user.id)) {
      return this.#error(player, "already_active", "Esta conta já está na fila ou em uma partida (em outra aba?).");
    }

    if (name) {
      this.#store.setName(player.user.id, name);
      player.name = name;
    }
    this.#activeUsers.add(player.user.id);
    this.#matchmaker.join(player);
    // Se o par se formou, `match` já foi definido e o jogador recebe `match.found` no lugar.
    if (!player.match) player.send(SERVER.QUEUE, { status: "waiting", waiting: this.#matchmaker.size });
  }

  #leaveQueue(player) {
    if (this.#matchmaker.leave(player)) this.#activeUsers.delete(player.user.id);
  }

  #startMatch(pair) {
    const match = new Match({
      id: `m${this.#nextId++}`,
      players: pair,
      rng: this.#rng,
      scheduler: this.#scheduler,
      rules: this.#rules,
      onEnd: (ended, summary) => this.#endMatch(ended, pair, summary),
    });
    this.#matches.add(match);
    pair.terreiro.match = match;
    pair.demanda.match = match;
    match.start();
  }

  #endMatch(match, pair, summary) {
    this.#matches.delete(match);
    // Libera os jogadores para entrar na fila de novo.
    for (const player of Object.values(pair)) {
      if (player.match === match) player.match = null;
      this.#activeUsers.delete(player.user.id);
    }
    this.#reportResults(pair, summary);
  }

  /** Aplica os pontos aos dois jogadores e avisa cada um do seu resultado. */
  #reportResults(pair, summary) {
    if (!isMatchScorable(summary)) {
      for (const player of Object.values(pair)) {
        player.send(SERVER.MATCH_RESULT, { outcome: "void", message: "Partida anulada: não vale pontos." });
      }
      return;
    }

    const results = ROLES.map((role) => {
      const player = pair[role];
      const result = this.#store.recordMatch(player.user.id, {
        won: summary.winner === role,
        life: summary.lives[role],
        maxLife: summary.maxLife,
        rounds: summary.round,
      });
      return { player, result };
    });
    // A posição só é calculada depois de aplicar os dois resultados.
    for (const { player, result } of results) {
      player.send(SERVER.MATCH_RESULT, { ...result, rank: this.#store.rankOf(player.user.id) });
    }
  }
}
