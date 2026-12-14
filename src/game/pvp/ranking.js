const DEFAULT_LIMIT = 50;

/** Mais pontos, depois mais vitórias, depois menos partidas; nome e id só para desempatar de forma estável. */
const byRank = (a, b) =>
  b.points - a.points ||
  b.wins - a.wins ||
  a.matches - b.matches ||
  a.name.localeCompare(b.name) ||
  a.id.localeCompare(b.id);

const toEntry = (user, rank, userId) => ({
  rank,
  name: user.name,
  points: user.points,
  wins: user.wins,
  losses: user.losses,
  winStreak: user.winStreak,
  lossStreak: user.lossStreak,
  isMe: user.id === userId,
});

/**
 * Classificação pública. Só entra quem já jogou. Nunca expõe o `id` dos jogadores:
 * `isMe` marca a linha de quem pediu.
 * @returns {{ entries: object[], me: object | null, total: number }}
 */
export function buildRanking(users, { limit = DEFAULT_LIMIT, userId = null } = {}) {
  const ranked = users
    .filter((user) => user.matches > 0)
    .sort(byRank)
    .map((user, index) => toEntry(user, index + 1, userId));

  return {
    entries: ranked.slice(0, limit),
    me: ranked.find((entry) => entry.isMe) ?? null,
    total: ranked.length,
  };
}
