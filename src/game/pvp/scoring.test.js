import { describe, expect, it } from "vitest";
import { SCORING, applyMatchToUser, calculateMatchPoints, createUserRecord, isMatchScorable } from "./scoring.js";

const win = (overrides = {}) => calculateMatchPoints({ won: true, life: 22, maxLife: 30, rounds: 5, streak: 1, ...overrides });
const loss = (overrides = {}) => calculateMatchPoints({ won: false, life: 0, maxLife: 30, rounds: 6, streak: 1, ...overrides });
const total = (parts) => parts.reduce((sum, p) => sum + p.points, 0);

describe("fórmula de vitória: 10 fixos + 1 por vida (+3 se cheia) + 2 por rodada + 1 × sequência", () => {
  it("exemplo: 22 de vida, 5 rodadas, 1ª vitória = 10 + 22 + 10 + 1 = 43", () => {
    expect(win().delta).toBe(43);
  });

  it("vida cheia soma mais 3: 30 de vida, 4 rodadas, 3ª vitória seguida = 10 + 30 + 3 + 8 + 3 = 54", () => {
    const { delta, parts } = win({ life: 30, rounds: 4, streak: 3 });
    expect(delta).toBe(54);
    expect(parts.some((p) => p.id === "fullLife" && p.points === 3)).toBe(true);
  });

  it("sem vida cheia não há o bônus", () => {
    expect(win({ life: 29 }).parts.some((p) => p.id === "fullLife")).toBe(false);
  });

  it("cada parcela é detalhada e a soma bate com o total", () => {
    const { delta, parts } = win({ life: 30, rounds: 4, streak: 3 });
    expect(parts.map((p) => p.id)).toEqual(["base", "life", "fullLife", "rounds", "streak"]);
    expect(total(parts)).toBe(delta);
  });

  it("a sequência aumenta o prêmio de 1 em 1", () => {
    expect(win({ streak: 5 }).delta - win({ streak: 1 }).delta).toBe(4);
  });
});

describe("fórmula de derrota: perde 10 fixos + 3 por rodada + 2 × sequência", () => {
  it("exemplo: 6 rodadas, 1ª derrota = -(10 + 18 + 2) = -30", () => {
    expect(loss().delta).toBe(-30);
  });

  it("derrotas seguidas pesam mais: 4 rodadas, 3ª derrota = -(10 + 12 + 6) = -28", () => {
    expect(loss({ rounds: 4, streak: 3 }).delta).toBe(-28);
  });

  it("partidas mais longas custam mais para quem perde", () => {
    expect(loss({ rounds: 10 }).delta).toBeLessThan(loss({ rounds: 3 }).delta);
  });

  it("todas as parcelas são negativas", () => {
    expect(loss().parts.every((p) => p.points < 0)).toBe(true);
  });
});

describe("isMatchScorable", () => {
  it("vitória por vida sempre vale", () => {
    expect(isMatchScorable({ reason: "life", startedPlaying: true, round: 1 })).toBe(true);
  });

  it("abandono vale só depois do início e da rodada mínima", () => {
    expect(isMatchScorable({ reason: "abandon", startedPlaying: false, round: 1 })).toBe(false);
    expect(isMatchScorable({ reason: "abandon", startedPlaying: true, round: SCORING.minRoundForAbandon - 1 })).toBe(false);
    expect(isMatchScorable({ reason: "abandon", startedPlaying: true, round: SCORING.minRoundForAbandon })).toBe(true);
  });
});

describe("applyMatchToUser", () => {
  const base = () => createUserRecord("u1", "Ana", 1000);
  const match = (won, extra = {}) => ({ won, life: 22, maxLife: 30, rounds: 5, ...extra });

  it("vitória soma pontos e abre uma sequência", () => {
    const { user, result } = applyMatchToUser(base(), match(true), 2000);
    expect(user).toMatchObject({ points: 43, wins: 1, losses: 0, winStreak: 1, lossStreak: 0, matches: 1, updatedAt: 2000 });
    expect(result).toMatchObject({ outcome: "win", delta: 43, streak: { type: "win", count: 1 } });
  });

  it("vitórias seguidas acumulam sequência (e o bônus cresce)", () => {
    let user = base();
    const deltas = [];
    for (let i = 0; i < 3; i++) {
      const applied = applyMatchToUser(user, match(true));
      user = applied.user;
      deltas.push(applied.result.delta);
    }
    expect(user.winStreak).toBe(3);
    expect(deltas).toEqual([43, 44, 45]);
  });

  it("uma derrota zera a sequência de vitórias e começa a de derrotas", () => {
    let user = applyMatchToUser(applyMatchToUser(base(), match(true)).user, match(true)).user;
    expect(user.winStreak).toBe(2);
    user = applyMatchToUser(user, match(false, { life: 0, rounds: 4 })).user;
    expect(user).toMatchObject({ winStreak: 0, lossStreak: 1, losses: 1 });
    expect(applyMatchToUser(user, match(true)).user.lossStreak).toBe(0);
  });

  it("derrota tira pontos", () => {
    const rich = { ...base(), points: 100 };
    const { user, result } = applyMatchToUser(rich, match(false, { life: 0, rounds: 6 }));
    expect(result.delta).toBe(-30);
    expect(user.points).toBe(70);
  });

  it("o total nunca fica negativo; o resultado informa o que realmente mudou", () => {
    const poor = { ...base(), points: 12 };
    const { user, result } = applyMatchToUser(poor, match(false, { life: 0, rounds: 6 }));
    expect(user.points).toBe(0);
    expect(result.delta).toBe(-12); // aplicado
    expect(result.formulaDelta).toBe(-30); // o que a fórmula pedia
  });
});
