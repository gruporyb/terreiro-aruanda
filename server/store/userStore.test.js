import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MemoryUserStore, openFileUserStore } from "./userStore.js";

const match = (won, extra = {}) => ({ won, life: 22, maxLife: 30, rounds: 5, ...extra });
const tempFile = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "terreiro-")), "dados", "jogadores.json");

describe("MemoryUserStore", () => {
  it("cria o cadastro no primeiro acesso e não troca o apelido de quem já existe", () => {
    const store = new MemoryUserStore();
    expect(store.getOrCreate("google:1", "Maria")).toMatchObject({ name: "Maria", points: 0, matches: 0 });
    expect(store.getOrCreate("google:1", "Outro").name).toBe("Maria");
    expect(store.size).toBe(1);
  });

  it("devolve cópias: alterar o resultado não muda o cadastro", () => {
    const store = new MemoryUserStore();
    store.getOrCreate("u", "Ana").name = "Hackeado";
    expect(store.get("u").name).toBe("Ana");
  });

  it("registra partidas: pontos, sequência e posição no ranking", () => {
    const store = new MemoryUserStore();
    store.getOrCreate("a", "Ana");
    store.getOrCreate("b", "Beto");

    const first = store.recordMatch("a", match(true));
    expect(first).toMatchObject({ outcome: "win", delta: 43, points: 43, streak: { type: "win", count: 1 } });
    store.recordMatch("b", match(false, { life: 0 }));

    expect(store.rankOf("a")).toBe(1);
    expect(store.rankOf("b")).toBe(2);
    expect(store.get("b").points).toBe(0); // piso em zero
    expect(store.rankOf("ninguem")).toBe(null);
  });

  it("recusa registrar partida de jogador desconhecido", () => {
    expect(() => new MemoryUserStore().recordMatch("x", match(true))).toThrow();
  });

  it("setName muda só quando necessário e avisa a mudança", () => {
    let changes = 0;
    const store = new MemoryUserStore({ onChange: () => changes++ });
    store.getOrCreate("u", "Ana"); // 1
    store.setName("u", "Ana"); // igual: nada
    store.setName("u", "Ana Clara"); // 2
    expect(changes).toBe(2);
    expect(store.get("u").name).toBe("Ana Clara");
  });

  it("o ranking do armazenamento não expõe ids", () => {
    const store = new MemoryUserStore();
    store.getOrCreate("google:segredo", "Ana");
    store.recordMatch("google:segredo", match(true));
    expect(JSON.stringify(store.ranking()).includes("segredo")).toBe(false);
  });
});

describe("openFileUserStore", () => {
  it("grava e recarrega os dados (sem sobrar arquivo temporário)", async () => {
    const file = await tempFile();
    const first = await openFileUserStore(file, { debounceMs: 5 });
    first.store.getOrCreate("google:1", "Maria");
    first.store.recordMatch("google:1", match(true));
    await first.close();

    expect(await readdir(path.dirname(file))).toEqual(["jogadores.json"]);
    const saved = JSON.parse(await readFile(file, "utf8"));
    expect(saved.version).toBe(1);

    const second = await openFileUserStore(file);
    expect(second.store.get("google:1")).toMatchObject({ name: "Maria", points: 43, wins: 1, winStreak: 1 });
  });

  it("agrupa várias mudanças em uma gravação e a flush grava na hora", async () => {
    const file = await tempFile();
    const { store, flush } = await openFileUserStore(file, { debounceMs: 60_000 });
    store.getOrCreate("u", "Ana");
    store.setName("u", "Ana Clara");
    await flush();
    expect(JSON.parse(await readFile(file, "utf8")).users[0].name).toBe("Ana Clara");
  });

  it("arquivo inexistente começa vazio; arquivo corrompido recusa iniciar (não apaga o ranking)", async () => {
    const empty = await openFileUserStore(await tempFile());
    expect(empty.store.size).toBe(0);

    const corrupted = await tempFile();
    await openFileUserStore(corrupted).then(async ({ store, close }) => { store.getOrCreate("u", "A"); await close(); });
    await writeFile(corrupted, "{isto não é json");
    let failed = false;
    try { await openFileUserStore(corrupted); } catch (error) { failed = error.message.includes("Não foi possível ler"); }
    expect(failed).toBe(true);
    expect(await readFile(corrupted, "utf8")).toBe("{isto não é json"); // intacto
  });
});
