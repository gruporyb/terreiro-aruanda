import { SCORING } from "../game/pvp/scoring.js";

/** Explica a pontuação do online, lendo os valores da própria regra (nunca fica desatualizada). */
export default function ScoringGuide() {
  const { win, loss, minRoundForAbandon } = SCORING;
  return (
    <div className="scoring-guide">
      <p>
        <strong>Vitória:</strong> {win.base} pontos fixos, +{win.perLife} por vida restante (+{win.fullLifeBonus} se a vida
        estiver cheia), +{win.perRound} por rodada e +{win.perStreak} × vitórias consecutivas.
      </p>
      <p>
        <strong>Derrota:</strong> perde {loss.base} pontos fixos, {loss.perRound} por rodada e {loss.perStreak} × derrotas
        consecutivas. Seus pontos nunca ficam abaixo de zero.
      </p>
      <p>
        Desistir antes da rodada {minRoundForAbandon} anula a partida (ninguém ganha nem perde pontos).
      </p>
    </div>
  );
}
