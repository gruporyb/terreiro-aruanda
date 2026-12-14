import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyMatchToUser, createUserRecord } from "../../src/game/pvp/scoring.js";
import { buildRanking } from "../../src/game/pvp/ranking.js";

/**
 * Cadastro dos jogadores e suas estatísticas. Guarda só o necessário: um
 * identificador (o `sub` do Google, nunca o e-mail), o apelido e os números.
 * Tudo é síncrono em memória; `onChange` avisa quando algo mudou (para gravar).
 */
export class MemoryUserStore {
  #users;
  #onChange;
  #now;

  constructor({ users = [], onChange = () => {}, now = () => Date.now() } = {}) {
    this.#users = new Map(users.map((user) => [user.id, user]));
    this.#onChange = onChange;
    this.#now = now;
  }

  get size() {
    return this.#users.size;
  }

  get(id) {
    const user = this.#users.get(id);
    return user ? { ...user } : null;
  }

  /** Devolve o jogador, criando o cadastro no primeiro acesso (sem trocar o apelido de quem já existe). */
  getOrCreate(id, name) {
    let user = this.#users.get(id);
    if (!user) {
      user = createUserRecord(id, name, this.#now());
      this.#users.set(id, user);
      this.#onChange();
    }
    return { ...user };
  }

  setName(id, name) {
    const user = this.#users.get(id);
    if (!user || user.name === name) return;
    this.#users.set(id, { ...user, name, updatedAt: this.#now() });
    this.#onChange();
  }

  /** Registra o resultado de uma partida e devolve o resumo (pontos, sequência, detalhamento). */
  recordMatch(id, match) {
    const user = this.#users.get(id);
    if (!user) throw new Error(`Jogador desconhecido: ${id}`);

    const { user: updated, result } = applyMatchToUser(user, match, this.#now());
    this.#users.set(id, updated);
    this.#onChange();
    return { ...result, points: updated.points };
  }

  ranking(options) {
    return buildRanking([...this.#users.values()], options);
  }

  /** Posição atual no ranking (null se ainda não jogou). */
  rankOf(id) {
    return this.ranking({ userId: id, limit: 0 }).me?.rank ?? null;
  }

  snapshot() {
    return [...this.#users.values()].map((user) => ({ ...user }));
  }
}

const FILE_VERSION = 1;

/**
 * Armazenamento em arquivo JSON (um único processo). A gravação é adiada
 * alguns instantes e feita de forma atômica (arquivo temporário + rename),
 * então uma queda no meio não corrompe os dados.
 *
 * Um arquivo ilegível NÃO é descartado em silêncio: o servidor se recusa a
 * iniciar, para ninguém perder o ranking por engano.
 *
 * @returns {Promise<{ store: MemoryUserStore, flush: () => Promise<void>, close: () => Promise<void> }>}
 */
export async function openFileUserStore(filePath, { debounceMs = 300 } = {}) {
  let users = [];
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8"));
    if (!Array.isArray(parsed.users)) throw new Error("campo 'users' ausente");
    users = parsed.users;
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw new Error(`Não foi possível ler ${filePath}: ${error.message}. Corrija ou remova o arquivo.`);
    }
  }

  let timer = null;
  let isDirty = false;
  let pendingWrite = Promise.resolve();

  const writeToDisk = async () => {
    const temporary = `${filePath}.tmp`;
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(temporary, JSON.stringify({ version: FILE_VERSION, users: store.snapshot() }), "utf8");
    await rename(temporary, filePath);
  };

  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (isDirty) {
      isDirty = false;
      pendingWrite = pendingWrite.then(writeToDisk);
    }
    return pendingWrite;
  };

  const store = new MemoryUserStore({
    users,
    onChange: () => {
      isDirty = true;
      if (timer === null) {
        timer = setTimeout(() => flush().catch((error) => console.error("Falha ao gravar o ranking:", error)), debounceMs);
        timer.unref();
      }
    },
  });

  return { store, flush, close: flush };
}
