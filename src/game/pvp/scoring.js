/**
 * Pontuação das partidas online. Funções puras, compartilhadas por servidor e
 * testes; o servidor é quem aplica o resultado.
 *
 *  Vitória: 10 fixos + 1 por vida restante (+3 se a vida estiver cheia)
 *           + 2 por rodada + 1 × vitórias consecutivas.
 *  Derrota: perde 10 fixos + 3 por rodada + 2 × derrotas consecutivas.
 *
 * "Consecutivas" conta a partida atual (a 1ª vitória de uma sequência já vale ×1).
 */
export const SCORING = Object.freeze({
  win: Object.freeze({ base: 10, perLife: 1, fullLifeBonus: 3, perRound: 2, perStreak: 1 }),
  loss: Object.freeze({ base: 10, perRound: 3, perStreak: 2 }),
  /** Abandono antes desta rodada anula a partida (evita "fabricar" pontos desistindo logo no início). */
  minRoundForAbandon: 2,
});

const part = (id, label, points) => ({ id, label, points });

function winParts({ life, maxLife, rounds, streak }, { win }) {
  const parts = [
    part("base", "Vitória", win.base),
    part("life", `Vida restante (${life})`, life * win.perLife),
  ];
  if (life === maxLife && life > 0) parts.push(part("fullLife", "Vida cheia", win.fullLifeBonus));
  parts.push(
    part("rounds", `Rodadas (${rounds})`, rounds * win.perRound),
    part("streak", `Sequência de vitórias (${streak})`, streak * win.perStreak),
  );
  return parts;
}

function lossParts({ rounds, streak }, { loss }) {
  return [
    part("base", "Derrota", -loss.base),
    part("rounds", `Rodadas (${rounds})`, -rounds * loss.perRound),
    part("streak", `Sequência de derrotas (${streak})`, -streak * loss.perStreak),
  ];
}

/**
 * Pontos de UMA partida, com o detalhamento de cada parcela.
 * @param {{ won: boolean, life: number, maxLife: number, rounds: number, streak: number }} match
 *   `life` = vida do jogador ao final; `streak` = vitórias (ou derrotas) seguidas, contando esta
 * @returns {{ delta: number, parts: { id: string, label: string, points: number }[] }}
 */
export function calculateMatchPoints(match, scoring = SCORING) {
  const parts = match.won ? winParts(match, scoring) : lossParts(match, scoring);
  return { parts, delta: parts.reduce((sum, { points }) => sum + points, 0) };
}

/** A partida vale pontos? Partidas abandonadas cedo demais são anuladas. */
export function isMatchScorable({ reason, startedPlaying, round }, scoring = SCORING) {
  if (reason !== "abandon") return true;
  return startedPlaying && round >= scoring.minRoundForAbandon;
}

export const createUserRecord = (id, name, now = Date.now()) => ({
  id,
  name,
  points: 0,
  wins: 0,
  losses: 0,
  winStreak: 0,
  lossStreak: 0,
  matches: 0,
  createdAt: now,
  updatedAt: now,
});

/**
 * Aplica o resultado de uma partida às estatísticas do jogador.
 * O total de pontos nunca fica abaixo de zero.
 * @returns {{ user: object, result: object }} novo registro e o resumo do resultado
 */
export function applyMatchToUser(user, { won, life, maxLife, rounds }, now = Date.now(), scoring = SCORING) {
  const streak = (won ? user.winStreak : user.lossStreak) + 1;
  const { delta: formulaDelta, parts } = calculateMatchPoints({ won, life, maxLife, rounds, streak }, scoring);
  const points = Math.max(0, user.points + formulaDelta);

  return {
    user: {
      ...user,
      points,
      wins: user.wins + (won ? 1 : 0),
      losses: user.losses + (won ? 0 : 1),
      winStreak: won ? streak : 0,
      lossStreak: won ? 0 : streak,
      matches: user.matches + 1,
      updatedAt: now,
    },
    result: {
      outcome: won ? "win" : "loss",
      delta: points - user.points,
      formulaDelta,
      parts,
      streak: { type: won ? "win" : "loss", count: streak },
    },
  };
}
