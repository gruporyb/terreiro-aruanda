import { describe, expect, it } from "vitest";
import { buildRanking } from "./ranking.js";

const user = (id, overrides = {}) => ({ id, name: id, points: 0, wins: 0, losses: 0, winStreak: 0, lossStreak: 0, matches: 1, ...overrides });

describe("buildRanking", () => {
  it("ordena por pontos; só entra quem já jogou", () => {
    const { entries, total } = buildRanking([
      user("baixo", { points: 10 }),
      user("alto", { points: 90 }),
      user("novo", { points: 0, matches: 0 }),
      user("meio", { points: 50 }),
    ]);
    expect(entries.map((e) => e.name)).toEqual(["alto", "meio", "baixo"]);
    expect(entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(total).toBe(3);
  });

  it("empate: mais vitórias, depois menos partidas, depois nome", () => {
    const { entries } = buildRanking([
      user("c", { points: 50, wins: 2, matches: 5 }),
      user("b", { points: 50, wins: 3, matches: 9 }),
      user("a", { points: 50, wins: 3, matches: 4 }),
      user("d", { points: 50, wins: 2, matches: 5 }),
    ]);
    expect(entries.map((e) => e.name)).toEqual(["a", "b", "c", "d"]);
  });

  it("respeita o limite e informa a posição de quem pediu, mesmo fora do topo", () => {
    const users = Array.from({ length: 10 }, (_, i) => user(`u${i}`, { points: 100 - i }));
    const { entries, me, total } = buildRanking(users, { limit: 3, userId: "u7" });
    expect(entries).toHaveLength(3);
    expect(entries.some((e) => e.isMe)).toBe(false);
    expect(me).toMatchObject({ rank: 8, points: 93, isMe: true });
    expect(total).toBe(10);
  });

  it("marca a própria linha quando está no topo", () => {
    const { entries, me } = buildRanking([user("a", { points: 9 }), user("b", { points: 5 })], { userId: "b" });
    expect(entries.find((e) => e.isMe).name).toBe("b");
    expect(me.rank).toBe(2);
  });

  it("não expõe identificadores nem dados internos", () => {
    const { entries } = buildRanking([user("segredo-123", { name: "Ana", points: 5 })]);
    expect(Object.keys(entries[0]).sort()).toEqual(["isMe", "lossStreak", "losses", "name", "points", "rank", "winStreak", "wins"]);
    expect(JSON.stringify(entries).includes("segredo-123")).toBe(false);
  });

  it("sem jogadores, resultado vazio", () => {
    expect(buildRanking([])).toEqual({ entries: [], me: null, total: 0 });
  });
});
